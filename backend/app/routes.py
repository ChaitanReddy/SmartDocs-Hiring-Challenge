from __future__ import annotations

import uuid
from collections import defaultdict
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile, status
from fastapi.responses import FileResponse

from .config import Settings, get_settings
from .database import InvoiceRepository, SQLiteInvoiceRepository
from .models import (
    AuditEntry,
    DashboardStats,
    DuplicateType,
    InvoiceRecord,
    InvoiceSummary,
    InvoiceUpdateRequest,
    IssueSeverity,
    ProcessingOutcome,
    ProcessingStatus,
    ResolveDuplicateRequest,
    ResolveIssueRequest,
    ValidationCheckStatus,
    VerifyInvoiceRequest,
)
from .services.ai_extractor import (
    AIExtractionError,
    NonInvoiceDocumentError,
    check_gemini_health,
    extract_invoice_with_ai,
)
from .services.document_extractor import extract_document_text, render_pdf_page_png
from .services.duplicate_detector import detect_duplicates
from .services.upload_handler import validate_and_save_upload
from .services.validation_engine import (
    determine_processing_outcome,
    determine_status,
    validate_invoice,
)

router = APIRouter(prefix="/api")

_repo_instance: Optional[InvoiceRepository] = None


def get_repo(settings: Settings = Depends(get_settings)) -> InvoiceRepository:
    global _repo_instance
    if _repo_instance is None:
        _repo_instance = SQLiteInvoiceRepository(settings.database_url)
        _repo_instance.init_db()
    return _repo_instance


def _to_summary(rec: InvoiceRecord) -> InvoiceSummary:
    unresolved = sum(1 for i in rec.validation_issues if not i.resolved)
    failed = sum(
        1
        for i in rec.validation_issues
        if not i.resolved and i.check_status == ValidationCheckStatus.FAILED
    )
    return InvoiceSummary(
        id=rec.id,
        filename=rec.filename,
        invoice_number=rec.extracted_data.invoice_number.value,
        vendor_name=rec.extracted_data.vendor_name.value,
        invoice_date=rec.extracted_data.invoice_date.value,
        due_date=rec.extracted_data.due_date.value,
        currency=rec.extracted_data.currency.value,
        total_amount=rec.extracted_data.total_amount.value,
        status=rec.status,
        processing_outcome=rec.processing_outcome,
        overall_confidence=rec.overall_confidence,
        duplicate_status=rec.duplicate_status,
        duplicate_resolved=rec.duplicate_resolved,
        unresolved_issues_count=unresolved,
        failed_checks_count=failed,
        extraction_error=rec.extraction_error,
        created_at=rec.created_at,
        updated_at=rec.updated_at,
    )


@router.get("/health")
def health_check(settings: Settings = Depends(get_settings)):
    gemini_status = check_gemini_health(settings)
    return {
        "status": "ok",
        "ai_configured": gemini_status["configured"],
        "ai_reachable": gemini_status["reachable"],
        "ai_status_label": gemini_status["status_label"],
        "ai_error_detail": gemini_status["error_detail"],
        "llm_model": settings.gemini_model,
        "max_upload_size_mb": settings.max_upload_size_mb,
    }


@router.get("/dashboard", response_model=DashboardStats)
def get_dashboard_stats(repo: InvoiceRepository = Depends(get_repo)):
    records = repo.list_all()
    valid_records = [
        r
        for r in records
        if r.processing_outcome
        not in (
            ProcessingOutcome.NOT_AN_INVOICE,
            ProcessingOutcome.EXTRACTION_FAILED,
            ProcessingOutcome.UNSUPPORTED_DOCUMENT,
        )
    ]

    total = len(records)
    needs_attention = sum(1 for r in records if r.status == ProcessingStatus.NEEDS_ATTENTION)
    ready_for_review = sum(1 for r in records if r.status == ProcessingStatus.READY_FOR_REVIEW)
    verified = sum(1 for r in records if r.status == ProcessingStatus.VERIFIED)
    extraction_errors = sum(1 for r in records if r.status == ProcessingStatus.EXTRACTION_ERROR)

    exact_duplicates = sum(1 for r in valid_records if r.duplicate_status == DuplicateType.EXACT)
    potential_only_duplicates = sum(
        1 for r in valid_records if r.duplicate_status == DuplicateType.POTENTIAL
    )
    potential_duplicates = exact_duplicates + potential_only_duplicates

    total_value = 0.0
    total_value_excl_dups = 0.0
    for r in valid_records:
        val = r.extracted_data.total_amount.value
        if isinstance(val, (int, float)):
            total_value += float(val)
            if r.duplicate_status == DuplicateType.NONE:
                total_value_excl_dups += float(val)

    status_distribution = [
        {"name": "Ready for Review", "value": ready_for_review},
        {"name": "Needs Attention", "value": needs_attention},
        {"name": "Verified", "value": verified},
        {"name": "Extraction / Doc Error", "value": extraction_errors},
    ]

    date_counts: dict[str, int] = defaultdict(int)
    for r in records:
        day = r.created_at.strftime("%Y-%m-%d")
        date_counts[day] += 1
    activity_by_date = [
        {"date": d, "count": date_counts[d]} for d in sorted(date_counts.keys())
    ]

    recent = [_to_summary(r) for r in records[:8]]
    attention = [
        _to_summary(r)
        for r in records
        if r.status == ProcessingStatus.NEEDS_ATTENTION
    ][:6]

    return DashboardStats(
        total_invoices=total,
        awaiting_review=needs_attention + ready_for_review,
        needs_attention=needs_attention,
        ready_for_review=ready_for_review,
        verified_invoices=verified,
        potential_duplicates=potential_duplicates,
        exact_duplicates=exact_duplicates,
        potential_only_duplicates=potential_only_duplicates,
        extraction_errors=extraction_errors,
        total_value_processed=round(total_value, 2),
        total_value_excluding_duplicates=round(total_value_excl_dups, 2),
        status_distribution=status_distribution,
        activity_by_date=activity_by_date,
        recent_invoices=recent,
        attention_invoices=attention,
    )


@router.post("/invoices/upload", response_model=InvoiceRecord, status_code=status.HTTP_201_CREATED)
async def upload_invoice(
    file: UploadFile = File(...),
    settings: Settings = Depends(get_settings),
    repo: InvoiceRepository = Depends(get_repo),
):
    stored_filename, original_name, file_size, mime_type = await validate_and_save_upload(
        file, settings.upload_path, settings.max_upload_bytes
    )
    file_path = settings.upload_path / stored_filename
    now = datetime.now(timezone.utc)
    invoice_id = uuid.uuid4().hex[:12]

    audit: List[AuditEntry] = [
        AuditEntry(
            timestamp=now,
            actor="local_reviewer",
            action="uploaded",
            details=f"Uploaded '{original_name}' ({file_size} bytes).",
        )
    ]

    # Step 2 & 3: Extract text (PDF text or OCR)
    try:
        raw_text, method, page_count, ocr_conf = extract_document_text(file_path)
        audit.append(
            AuditEntry(
                timestamp=datetime.now(timezone.utc),
                actor="system",
                action="text_extracted",
                details=f"Extracted text via {method} across {page_count} page(s).",
            )
        )
    except ValueError as exc:
        audit.append(
            AuditEntry(
                timestamp=datetime.now(timezone.utc),
                actor="system",
                action="extraction_failed",
                details=str(exc),
            )
        )
        record = InvoiceRecord(
            id=invoice_id,
            filename=original_name,
            stored_filename=stored_filename,
            file_size=file_size,
            mime_type=mime_type,
            page_count=1,
            extraction_method="failed",
            overall_confidence=None,
            processing_outcome=ProcessingOutcome.EXTRACTION_FAILED,
            status=ProcessingStatus.EXTRACTION_ERROR,
            extraction_error=str(exc),
            audit_log=audit,
            created_at=now,
            updated_at=now,
        )
        repo.save(record)
        return record

    # Step 4 & 5: AI extraction
    try:
        extracted = await extract_invoice_with_ai(raw_text, settings)
        audit.append(
            AuditEntry(
                timestamp=datetime.now(timezone.utc),
                actor="system",
                action="ai_extraction_completed",
                details=f"Structured extraction completed using {settings.gemini_model}.",
            )
        )
    except NonInvoiceDocumentError as exc:
        audit.append(
            AuditEntry(
                timestamp=datetime.now(timezone.utc),
                actor="system",
                action="non_invoice_rejected",
                details=str(exc),
            )
        )
        record = InvoiceRecord(
            id=invoice_id,
            filename=original_name,
            stored_filename=stored_filename,
            file_size=file_size,
            mime_type=mime_type,
            page_count=page_count,
            extraction_method=method,
            ocr_confidence=ocr_conf,
            raw_text=raw_text,
            overall_confidence=None,
            processing_outcome=ProcessingOutcome.NOT_AN_INVOICE,
            document_type_reason=str(exc),
            status=ProcessingStatus.EXTRACTION_ERROR,
            extraction_error=str(exc),
            audit_log=audit,
            created_at=now,
            updated_at=now,
        )
        repo.save(record)
        return record
    except AIExtractionError as exc:
        audit.append(
            AuditEntry(
                timestamp=datetime.now(timezone.utc),
                actor="system",
                action="ai_extraction_failed",
                details=str(exc),
            )
        )
        record = InvoiceRecord(
            id=invoice_id,
            filename=original_name,
            stored_filename=stored_filename,
            file_size=file_size,
            mime_type=mime_type,
            page_count=page_count,
            extraction_method=method,
            ocr_confidence=ocr_conf,
            raw_text=raw_text,
            overall_confidence=None,
            processing_outcome=ProcessingOutcome.EXTRACTION_FAILED,
            status=ProcessingStatus.EXTRACTION_ERROR,
            extraction_error=str(exc),
            audit_log=audit,
            created_at=now,
            updated_at=now,
        )
        repo.save(record)
        return record

    # Step 6: Deterministic validation
    issues, overall_conf = validate_invoice(extracted, ocr_confidence=ocr_conf)
    outcome = determine_processing_outcome(extracted)
    audit.append(
        AuditEntry(
            timestamp=datetime.now(timezone.utc),
            actor="system",
            action="validation_completed",
            details=f"Validation completed with {len(issues)} finding(s).",
        )
    )

    record = InvoiceRecord(
        id=invoice_id,
        filename=original_name,
        stored_filename=stored_filename,
        file_size=file_size,
        mime_type=mime_type,
        page_count=page_count,
        extraction_method=method,
        ocr_confidence=ocr_conf,
        raw_text=raw_text,
        processing_outcome=outcome,
        original_extraction=extracted.model_copy(deep=True),
        extracted_data=extracted,
        validation_issues=issues,
        overall_confidence=overall_conf,
        audit_log=audit,
        created_at=now,
        updated_at=now,
    )

    # Step 7: Duplicate detection (never downgrades an already-verified original invoice)
    existing = repo.list_all()
    dup_matches, dup_status = detect_duplicates(record, existing)
    record.duplicate_matches = dup_matches
    record.duplicate_status = dup_status
    if dup_matches:
        record.audit_log.append(
            AuditEntry(
                timestamp=datetime.now(timezone.utc),
                actor="system",
                action="duplicate_identified",
                details=f"Flagged as {dup_status.value} duplicate against {len(dup_matches)} existing invoice(s).",
            )
        )
    record.status = determine_status(issues, dup_matches, duplicate_resolved=False)

    repo.save(record)
    return record


@router.post("/invoices/{invoice_id}/retry", response_model=InvoiceRecord)
async def retry_extraction(
    invoice_id: str,
    settings: Settings = Depends(get_settings),
    repo: InvoiceRepository = Depends(get_repo),
):
    record = repo.get_by_id(invoice_id)
    if not record:
        raise HTTPException(status_code=404, detail="Invoice not found.")

    file_path = settings.upload_path / record.stored_filename
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Stored invoice file not found.")

    now = datetime.now(timezone.utc)
    if not record.raw_text:
        try:
            raw_text, method, page_count, ocr_conf = extract_document_text(file_path)
            record.raw_text = raw_text
            record.extraction_method = method
            record.page_count = page_count
            record.ocr_confidence = ocr_conf
        except ValueError as exc:
            record.extraction_error = str(exc)
            record.processing_outcome = ProcessingOutcome.EXTRACTION_FAILED
            record.status = ProcessingStatus.EXTRACTION_ERROR
            record.updated_at = now
            repo.save(record)
            return record

    try:
        extracted = await extract_invoice_with_ai(record.raw_text, settings)
    except NonInvoiceDocumentError as exc:
        record.extraction_error = str(exc)
        record.document_type_reason = str(exc)
        record.processing_outcome = ProcessingOutcome.NOT_AN_INVOICE
        record.status = ProcessingStatus.EXTRACTION_ERROR
        record.updated_at = now
        record.audit_log.append(
            AuditEntry(timestamp=now, actor="system", action="non_invoice_rejected", details=str(exc))
        )
        repo.save(record)
        return record
    except AIExtractionError as exc:
        record.extraction_error = str(exc)
        record.processing_outcome = ProcessingOutcome.EXTRACTION_FAILED
        record.status = ProcessingStatus.EXTRACTION_ERROR
        record.updated_at = now
        record.audit_log.append(
            AuditEntry(timestamp=now, actor="system", action="retry_failed", details=str(exc))
        )
        repo.save(record)
        return record

    issues, overall_conf = validate_invoice(extracted, ocr_confidence=record.ocr_confidence)
    record.original_extraction = extracted.model_copy(deep=True)
    record.extracted_data = extracted
    record.validation_issues = issues
    record.overall_confidence = overall_conf
    record.processing_outcome = determine_processing_outcome(extracted)
    record.extraction_error = None
    record.document_type_reason = None

    dup_matches, dup_status = detect_duplicates(record, repo.list_all())
    record.duplicate_matches = dup_matches
    record.duplicate_status = dup_status
    record.duplicate_resolved = False
    record.status = determine_status(issues, dup_matches, duplicate_resolved=False)
    record.updated_at = now
    record.audit_log.append(
        AuditEntry(timestamp=now, actor="system", action="retry_succeeded", details="AI extraction succeeded on retry.")
    )
    repo.save(record)
    return record


@router.get("/invoices")
def list_invoices(
    search: Optional[str] = Query(default=None),
    status_filter: Optional[ProcessingStatus] = Query(default=None, alias="status"),
    duplicate_filter: Optional[DuplicateType] = Query(default=None, alias="duplicate"),
    date_from: Optional[str] = Query(default=None),
    date_to: Optional[str] = Query(default=None),
    sort_by: str = Query(default="created_at"),
    sort_order: str = Query(default="desc"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    repo: InvoiceRepository = Depends(get_repo),
):
    records = repo.list_all()

    if search:
        q = search.lower().strip()
        records = [
            r
            for r in records
            if q in (r.extracted_data.vendor_name.value or "").lower()
            or q in (r.extracted_data.invoice_number.value or "").lower()
            or q in r.filename.lower()
        ]

    if status_filter:
        records = [r for r in records if r.status == status_filter]

    if duplicate_filter:
        records = [r for r in records if r.duplicate_status == duplicate_filter]

    if date_from:
        records = [
            r
            for r in records
            if (r.extracted_data.invoice_date.value or "") >= date_from
        ]

    if date_to:
        records = [
            r
            for r in records
            if (r.extracted_data.invoice_date.value or "") <= date_to
        ]

    reverse = sort_order.lower() == "desc"
    if sort_by == "amount":
        records.sort(
            key=lambda r: float(r.extracted_data.total_amount.value or 0.0),
            reverse=reverse,
        )
    elif sort_by == "invoice_date":
        records.sort(
            key=lambda r: str(r.extracted_data.invoice_date.value or ""),
            reverse=reverse,
        )
    else:
        records.sort(key=lambda r: r.created_at, reverse=reverse)

    total = len(records)
    start = (page - 1) * page_size
    end = start + page_size
    items = [_to_summary(r) for r in records[start:end]]

    return {
        "items": items,
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@router.get("/invoices/{invoice_id}", response_model=InvoiceRecord)
def get_invoice(invoice_id: str, repo: InvoiceRepository = Depends(get_repo)):
    record = repo.get_by_id(invoice_id)
    if not record:
        raise HTTPException(status_code=404, detail="Invoice not found.")
    return record


@router.get("/invoices/{invoice_id}/file")
def get_invoice_file(
    invoice_id: str,
    settings: Settings = Depends(get_settings),
    repo: InvoiceRepository = Depends(get_repo),
):
    record = repo.get_by_id(invoice_id)
    if not record:
        raise HTTPException(status_code=404, detail="Invoice not found.")
    file_path = (settings.upload_path / record.stored_filename).resolve()
    if not str(file_path).startswith(str(settings.upload_path.resolve())) or not file_path.exists():
        raise HTTPException(status_code=404, detail="Document file not found.")
    return FileResponse(path=str(file_path), media_type=record.mime_type, filename=record.filename)


@router.get("/invoices/{invoice_id}/page/{page_number}")
def get_invoice_page_image(
    invoice_id: str,
    page_number: int,
    settings: Settings = Depends(get_settings),
    repo: InvoiceRepository = Depends(get_repo),
):
    record = repo.get_by_id(invoice_id)
    if not record:
        raise HTTPException(status_code=404, detail="Invoice not found.")
    file_path = (settings.upload_path / record.stored_filename).resolve()
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Document file not found.")
    if file_path.suffix.lower() != ".pdf":
        return FileResponse(path=str(file_path), media_type=record.mime_type)
    try:
        png_bytes = render_pdf_page_png(file_path, page_number)
        return Response(content=png_bytes, media_type="image/png")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.put("/invoices/{invoice_id}", response_model=InvoiceRecord)
def update_invoice(
    invoice_id: str,
    payload: InvoiceUpdateRequest,
    repo: InvoiceRepository = Depends(get_repo),
):
    record = repo.get_by_id(invoice_id)
    if not record:
        raise HTTPException(status_code=404, detail="Invoice not found.")

    now = datetime.now(timezone.utc)
    old_data = record.extracted_data
    new_data = payload.extracted_data

    # Record per-field edits in audit log
    changed_fields = []
    scalar_fields = [
        "vendor_name", "vendor_address", "vendor_contact",
        "invoice_number", "invoice_date", "due_date", "po_number", "currency",
        "subtotal", "tax_amount", "discount", "total_amount", "amount_due",
        "payment_terms", "bank_details", "other_references",
    ]
    for fname in scalar_fields:
        old_val = getattr(old_data, fname).value
        new_val = getattr(new_data, fname).value
        if old_val != new_val:
            changed_fields.append(f"{fname}: '{old_val}' -> '{new_val}'")

    record.extracted_data = new_data
    issues, overall_conf = validate_invoice(
        record.extracted_data, ocr_confidence=record.ocr_confidence
    )
    record.validation_issues = issues
    record.overall_confidence = overall_conf
    record.processing_outcome = determine_processing_outcome(record.extracted_data)

    dup_matches, dup_status = detect_duplicates(record, repo.list_all())
    record.duplicate_matches = dup_matches
    record.duplicate_status = dup_status
    if not dup_matches:
        record.duplicate_resolved = False

    record.status = determine_status(
        issues, dup_matches, duplicate_resolved=record.duplicate_resolved, current_status=None
    )
    record.verified_at = None
    record.updated_at = now
    detail_msg = (
        f"Edited fields: {', '.join(changed_fields)}."
        if changed_fields
        else "Saved extracted fields and re-ran validation."
    )
    record.audit_log.append(
        AuditEntry(
            timestamp=now,
            actor="local_reviewer",
            action="fields_updated",
            details=detail_msg,
        )
    )
    repo.save(record)
    return record


@router.post("/invoices/{invoice_id}/issues/{issue_id}/resolve", response_model=InvoiceRecord)
def resolve_issue(
    invoice_id: str,
    issue_id: str,
    payload: ResolveIssueRequest,
    repo: InvoiceRepository = Depends(get_repo),
):
    record = repo.get_by_id(invoice_id)
    if not record:
        raise HTTPException(status_code=404, detail="Invoice not found.")

    now = datetime.now(timezone.utc)
    found = False
    for issue in record.validation_issues:
        if issue.id == issue_id:
            # Safeguard: Missing required fields cannot be dismissed without supplying a value
            if payload.resolved and issue.code.startswith("missing_"):
                raise HTTPException(
                    status_code=400,
                    detail="Missing required fields cannot be dismissed. Please enter the missing value and click Save & Revalidate.",
                )
            issue.resolved = payload.resolved
            issue.resolved_at = now if payload.resolved else None
            issue.resolution_note = payload.note
            found = True
            break

    if not found:
        raise HTTPException(status_code=404, detail="Validation issue not found.")

    record.status = determine_status(
        record.validation_issues,
        record.duplicate_matches,
        duplicate_resolved=record.duplicate_resolved,
        current_status=record.status,
    )
    record.updated_at = now
    record.audit_log.append(
        AuditEntry(
            timestamp=now,
            actor="local_reviewer",
            action="issue_resolved" if payload.resolved else "issue_reopened",
            details=f"Issue '{issue_id}' marked as {'resolved' if payload.resolved else 'unresolved'}. Note: {payload.note or 'None'}",
        )
    )
    repo.save(record)
    return record


@router.post("/invoices/{invoice_id}/duplicates/resolve", response_model=InvoiceRecord)
def resolve_duplicate(
    invoice_id: str,
    payload: ResolveDuplicateRequest,
    repo: InvoiceRepository = Depends(get_repo),
):
    record = repo.get_by_id(invoice_id)
    if not record:
        raise HTTPException(status_code=404, detail="Invoice not found.")
    if not record.duplicate_matches:
        raise HTTPException(status_code=400, detail="No duplicate matches to resolve.")

    now = datetime.now(timezone.utc)
    record.duplicate_resolved = payload.resolved
    record.duplicate_resolution_note = payload.note.strip() if payload.resolved else None
    record.duplicate_resolved_at = now if payload.resolved else None
    record.status = determine_status(
        record.validation_issues,
        record.duplicate_matches,
        duplicate_resolved=record.duplicate_resolved,
        current_status=record.status,
    )
    record.updated_at = now
    record.audit_log.append(
        AuditEntry(
            timestamp=now,
            actor="local_reviewer",
            action="duplicate_resolved" if payload.resolved else "duplicate_reopened",
            details=f"Duplicate status ({record.duplicate_status.value}) {'resolved' if payload.resolved else 'reopened'}. Explanation: {payload.note}",
        )
    )
    repo.save(record)
    return record


@router.post("/invoices/{invoice_id}/verify", response_model=InvoiceRecord)
def verify_invoice(
    invoice_id: str,
    payload: VerifyInvoiceRequest,
    repo: InvoiceRepository = Depends(get_repo),
):
    record = repo.get_by_id(invoice_id)
    if not record:
        raise HTTPException(status_code=404, detail="Invoice not found.")

    if record.status == ProcessingStatus.EXTRACTION_ERROR or record.processing_outcome in (
        ProcessingOutcome.NOT_AN_INVOICE,
        ProcessingOutcome.EXTRACTION_FAILED,
        ProcessingOutcome.UNSUPPORTED_DOCUMENT,
    ):
        raise HTTPException(
            status_code=400,
            detail="Cannot verify a document with an extraction error or non-invoice classification.",
        )

    # Safeguard 1: Unresolved critical (HIGH / FAILED) validation issues block verification
    unresolved_high = [
        i for i in record.validation_issues if not i.resolved and i.severity == IssueSeverity.HIGH
    ]
    if unresolved_high:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot verify: {len(unresolved_high)} critical validation issue(s) remain unresolved ({unresolved_high[0].message}).",
        )

    # Safeguard 2: Unresolved exact or potential duplicate blocks verification
    if record.duplicate_matches and not record.duplicate_resolved:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot verify: This invoice is flagged as an unresolved {record.duplicate_status.value} duplicate. Resolve the duplicate relationship with an explanation first.",
        )

    # Safeguard 3: Any unresolved medium warning requires a verification note
    unresolved_medium = [
        i for i in record.validation_issues if not i.resolved and i.severity == IssueSeverity.MEDIUM
    ]
    if unresolved_medium and not (payload.note and payload.note.strip()):
        raise HTTPException(
            status_code=400,
            detail="Please provide a verification note explaining why the warning(s) are accepted.",
        )

    now = datetime.now(timezone.utc)
    record.status = ProcessingStatus.VERIFIED
    record.verified_at = now
    record.verified_by_note = payload.note
    record.updated_at = now
    record.audit_log.append(
        AuditEntry(
            timestamp=now,
            actor="local_reviewer",
            action="verified",
            details=f"Local reviewer confirmed verification within SmartDocs. Note: {payload.note or 'None'}",
        )
    )
    repo.save(record)
    return record


@router.delete("/invoices/{invoice_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_invoice(
    invoice_id: str,
    settings: Settings = Depends(get_settings),
    repo: InvoiceRepository = Depends(get_repo),
):
    record = repo.get_by_id(invoice_id)
    if not record:
        raise HTTPException(status_code=404, detail="Invoice not found.")

    file_path = (settings.upload_path / record.stored_filename).resolve()
    if file_path.exists() and str(file_path).startswith(str(settings.upload_path.resolve())):
        file_path.unlink(missing_ok=True)

    repo.delete(invoice_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
