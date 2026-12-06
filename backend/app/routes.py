from __future__ import annotations

import uuid
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile, status
from fastapi.responses import FileResponse

from .config import Settings, get_settings
from .database import InvoiceRepository, SQLiteInvoiceRepository
from .models import (
    AuditEntry,
    DashboardStats,
    DuplicateType,
    ExtractedInvoiceData,
    InvoiceRecord,
    InvoiceSummary,
    InvoiceUpdateRequest,
    ProcessingStatus,
    ResolveIssueRequest,
    VerifyInvoiceRequest,
)
from .services.ai_extractor import AIExtractionError, extract_invoice_with_ai
from .services.document_extractor import extract_document_text, render_pdf_page_png
from .services.duplicate_detector import detect_duplicates
from .services.upload_handler import validate_and_save_upload
from .services.validation_engine import determine_status, validate_invoice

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
        overall_confidence=rec.overall_confidence,
        duplicate_status=rec.duplicate_status,
        unresolved_issues_count=unresolved,
        extraction_error=rec.extraction_error,
        created_at=rec.created_at,
        updated_at=rec.updated_at,
    )


@router.get("/health")
def health_check(settings: Settings = Depends(get_settings)):
    return {
        "status": "ok",
        "ai_configured": bool(settings.gemini_api_key),
        "llm_model": settings.gemini_model,
        "max_upload_size_mb": settings.max_upload_size_mb,
    }


@router.get("/dashboard", response_model=DashboardStats)
def get_dashboard_stats(repo: InvoiceRepository = Depends(get_repo)):
    records = repo.list_all()
    total = len(records)
    needs_attention = sum(1 for r in records if r.status == ProcessingStatus.NEEDS_ATTENTION)
    ready_for_review = sum(1 for r in records if r.status == ProcessingStatus.READY_FOR_REVIEW)
    verified = sum(1 for r in records if r.status == ProcessingStatus.VERIFIED)
    extraction_errors = sum(1 for r in records if r.status == ProcessingStatus.EXTRACTION_ERROR)
    potential_duplicates = sum(1 for r in records if r.duplicate_status != DuplicateType.NONE)

    total_value = 0.0
    for r in records:
        val = r.extracted_data.total_amount.value
        if isinstance(val, (int, float)):
            total_value += float(val)

    status_distribution = [
        {"name": "Ready for Review", "value": ready_for_review},
        {"name": "Needs Attention", "value": needs_attention},
        {"name": "Verified", "value": verified},
        {"name": "Extraction Error", "value": extraction_errors},
    ]

    date_counts: dict[str, int] = defaultdict(int)
    for r in records:
        day = r.created_at.strftime("%Y-%m-%d")
        date_counts[day] += 1
    activity_by_date = [
        {"date": d, "count": date_counts[d]} for d in sorted(date_counts.keys())
    ]

    recent = [_to_summary(r) for r in records[:8]]

    return DashboardStats(
        total_invoices=total,
        awaiting_review=needs_attention + ready_for_review,
        needs_attention=needs_attention,
        ready_for_review=ready_for_review,
        verified_invoices=verified,
        potential_duplicates=potential_duplicates,
        extraction_errors=extraction_errors,
        total_value_processed=round(total_value, 2),
        status_distribution=status_distribution,
        activity_by_date=activity_by_date,
        recent_invoices=recent,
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

    # Step 2 & 3: Extract text (PDF text or OCR)
    try:
        raw_text, method, page_count, ocr_conf = extract_document_text(file_path)
    except ValueError as exc:
        # Corrupted or unreadable document
        record = InvoiceRecord(
            id=invoice_id,
            filename=original_name,
            stored_filename=stored_filename,
            file_size=file_size,
            mime_type=mime_type,
            page_count=1,
            extraction_method="failed",
            status=ProcessingStatus.EXTRACTION_ERROR,
            extraction_error=str(exc),
            audit_log=[AuditEntry(timestamp=now, action="upload_failed", details=str(exc))],
            created_at=now,
            updated_at=now,
        )
        repo.save(record)
        return record

    # Step 4 & 5: AI extraction
    try:
        extracted = await extract_invoice_with_ai(raw_text, settings)
    except AIExtractionError as exc:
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
            status=ProcessingStatus.EXTRACTION_ERROR,
            extraction_error=str(exc),
            audit_log=[AuditEntry(timestamp=now, action="ai_extraction_failed", details=str(exc))],
            created_at=now,
            updated_at=now,
        )
        repo.save(record)
        return record

    # Step 6: Deterministic validation
    issues, overall_conf = validate_invoice(extracted, ocr_confidence=ocr_conf)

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
        original_extraction=extracted.model_copy(deep=True),
        extracted_data=extracted,
        validation_issues=issues,
        overall_confidence=overall_conf,
        audit_log=[
            AuditEntry(
                timestamp=now,
                action="uploaded_and_extracted",
                details=f"Extracted via {method} ({page_count} page(s)).",
            )
        ],
        created_at=now,
        updated_at=now,
    )

    # Step 7: Duplicate detection
    existing = repo.list_all()
    dup_matches, dup_status = detect_duplicates(record, existing)
    record.duplicate_matches = dup_matches
    record.duplicate_status = dup_status
    record.status = determine_status(issues, dup_matches)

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
            record.status = ProcessingStatus.EXTRACTION_ERROR
            record.updated_at = now
            repo.save(record)
            return record

    try:
        extracted = await extract_invoice_with_ai(record.raw_text, settings)
    except AIExtractionError as exc:
        record.extraction_error = str(exc)
        record.status = ProcessingStatus.EXTRACTION_ERROR
        record.updated_at = now
        record.audit_log.append(
            AuditEntry(timestamp=now, action="retry_failed", details=str(exc))
        )
        repo.save(record)
        return record

    issues, overall_conf = validate_invoice(extracted, ocr_confidence=record.ocr_confidence)
    record.original_extraction = extracted.model_copy(deep=True)
    record.extracted_data = extracted
    record.validation_issues = issues
    record.overall_confidence = overall_conf
    record.extraction_error = None

    dup_matches, dup_status = detect_duplicates(record, repo.list_all())
    record.duplicate_matches = dup_matches
    record.duplicate_status = dup_status
    record.status = determine_status(issues, dup_matches)
    record.updated_at = now
    record.audit_log.append(
        AuditEntry(timestamp=now, action="retry_succeeded", details="AI extraction succeeded on retry.")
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
    record.extracted_data = payload.extracted_data
    issues, overall_conf = validate_invoice(
        record.extracted_data, ocr_confidence=record.ocr_confidence
    )
    record.validation_issues = issues
    record.overall_confidence = overall_conf

    dup_matches, dup_status = detect_duplicates(record, repo.list_all())
    record.duplicate_matches = dup_matches
    record.duplicate_status = dup_status

    # Editing resets Verified back to Ready for Review / Needs Attention so clerk re-confirms
    record.status = determine_status(issues, dup_matches, current_status=None)
    record.verified_at = None
    record.updated_at = now
    record.audit_log.append(
        AuditEntry(
            timestamp=now,
            action="fields_updated",
            details="Clerk updated extracted fields; validation and duplicate checks re-run.",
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
            issue.resolved = payload.resolved
            issue.resolved_at = now if payload.resolved else None
            found = True
            break

    if not found:
        raise HTTPException(status_code=404, detail="Validation issue not found.")

    record.status = determine_status(
        record.validation_issues, record.duplicate_matches, current_status=record.status
    )
    record.updated_at = now
    record.audit_log.append(
        AuditEntry(
            timestamp=now,
            action="issue_resolved" if payload.resolved else "issue_reopened",
            details=f"Issue '{issue_id}' marked as {'resolved' if payload.resolved else 'unresolved'}.",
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

    if record.status == ProcessingStatus.EXTRACTION_ERROR:
        raise HTTPException(
            status_code=400,
            detail="Cannot verify an invoice with an extraction error.",
        )

    now = datetime.now(timezone.utc)
    record.status = ProcessingStatus.VERIFIED
    record.verified_at = now
    record.verified_by_note = payload.note
    record.updated_at = now
    record.audit_log.append(
        AuditEntry(
            timestamp=now,
            action="verified",
            details=f"Clerk confirmed verification within SmartDocs. Note: {payload.note or 'None'}",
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
