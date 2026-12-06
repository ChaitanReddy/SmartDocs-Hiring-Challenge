from datetime import datetime, timezone
from fastapi.testclient import TestClient

from app.database import SQLiteInvoiceRepository
from app.main import app
from app.models import (
    DuplicateType,
    ExtractedField,
    ExtractedInvoiceData,
    InvoiceRecord,
    LineItem,
    ProcessingOutcome,
    ProcessingStatus,
)
from app.routes import get_repo
from app.services.duplicate_detector import detect_duplicates
from app.services.validation_engine import determine_status, validate_invoice


def _make_field(val, conf=0.95):
    return ExtractedField(
        value=val,
        confidence=conf if val is not None else None,
        source_evidence=str(val) if val is not None else None,
        missing=val is None,
        requires_verification=val is None,
    )


def _base_invoice(
    invoice_id="inv1",
    vendor="CivicRoad Maintenance Ltd",
    inv_num="INV-2026-1001",
    inv_date="2026-11-15",
    due_date="2026-12-15",
    subtotal=1500.0,
    tax=150.0,
    total=1650.0,
) -> InvoiceRecord:
    now = datetime.now(timezone.utc)
    data = ExtractedInvoiceData(
        vendor_name=_make_field(vendor),
        invoice_number=_make_field(inv_num),
        invoice_date=_make_field(inv_date),
        due_date=_make_field(due_date),
        currency=_make_field("USD"),
        subtotal=_make_field(subtotal),
        tax_amount=_make_field(tax),
        discount=_make_field(0.0),
        total_amount=_make_field(total),
        amount_due=_make_field(total),
        line_items=[
            LineItem(
                id="li1",
                description="Asphalt Patching Mix",
                quantity=10.0,
                unit_price=120.0,
                line_total=1200.0,
            ),
            LineItem(
                id="li2",
                description="Traffic Cone Rental",
                quantity=20.0,
                unit_price=15.0,
                line_total=300.0,
            ),
        ],
    )
    return InvoiceRecord(
        id=invoice_id,
        filename="test.pdf",
        stored_filename="test.pdf",
        file_size=1024,
        mime_type="application/pdf",
        extracted_data=data,
        created_at=now,
        updated_at=now,
    )


def test_valid_invoice_passes_validation():
    rec = _base_invoice()
    issues, conf = validate_invoice(rec.extracted_data)
    assert len(issues) == 0
    assert conf is not None and conf > 0.9
    assert determine_status(issues, []) == ProcessingStatus.READY_FOR_REVIEW


def test_missing_required_fields_flagged_and_no_100_confidence():
    rec = _base_invoice(inv_num=None, due_date=None)
    # Simulate a buggy 1.0 confidence on missing field; validator must clear it
    rec.extracted_data.invoice_number.confidence = 1.0
    issues, conf = validate_invoice(rec.extracted_data)
    codes = {i.code for i in issues}
    assert "missing_invoice_number" in codes
    assert rec.extracted_data.invoice_number.confidence is None
    assert conf is not None and conf < 1.0
    assert determine_status(issues, []) == ProcessingStatus.NEEDS_ATTENTION


def test_financial_mismatch_flagged():
    rec = _base_invoice(subtotal=850.0, tax=85.0, total=1050.0)
    issues, _ = validate_invoice(rec.extracted_data)
    codes = {i.code for i in issues}
    assert "total_mismatch" in codes
    assert "line_items_subtotal_mismatch" in codes
    assert determine_status(issues, []) == ProcessingStatus.NEEDS_ATTENTION


def test_due_date_before_invoice_date_flagged():
    rec = _base_invoice(inv_date="2026-11-20", due_date="2026-11-01")
    issues, _ = validate_invoice(rec.extracted_data)
    codes = {i.code for i in issues}
    assert "due_before_invoice_date" in codes


def test_exact_duplicate_detected_with_corp_suffix_normalization():
    existing = _base_invoice(
        invoice_id="inv1", vendor="CivicRoad Maintenance Ltd", inv_num="INV-2026-1001"
    )
    candidate = _base_invoice(
        invoice_id="inv2", vendor="civicroad maintenance limited", inv_num="inv 2026 1001"
    )
    matches, dup_type = detect_duplicates(candidate, [existing])
    assert dup_type == DuplicateType.EXACT
    assert len(matches) == 1
    assert matches[0].matched_invoice_id == "inv1"
    assert "Vendor Name" in matches[0].matching_fields


def test_potential_duplicate_detected_when_invoice_number_differs():
    existing = _base_invoice(
        invoice_id="inv1", vendor="CivicRoad Maintenance Ltd", inv_num="INV-2026-1001"
    )
    candidate = _base_invoice(
        invoice_id="inv2", vendor="CivicRoad Maintenance Ltd", inv_num="INV-9999"
    )
    matches, dup_type = detect_duplicates(candidate, [existing])
    assert dup_type == DuplicateType.POTENTIAL
    assert len(matches) == 1


def test_hyphenated_month_name_dates_parse_cleanly():
    rec = _base_invoice(inv_date="04-Dec-2026", due_date="03-Jan-2027")
    issues, _ = validate_invoice(rec.extracted_data)
    assert len(issues) == 0
    assert determine_status(issues, []) == ProcessingStatus.READY_FOR_REVIEW


def test_verification_safeguards_and_audit_trail_isolated_db(tmp_path):
    db_file = tmp_path / "test_isolated.db"
    repo = SQLiteInvoiceRepository(str(db_file))
    repo.init_db()

    app.dependency_overrides[get_repo] = lambda: repo
    try:
        client = TestClient(app)

        # Save original + exact duplicate + non-invoice doc
        orig = _base_invoice(invoice_id="orig1")
        orig.status = ProcessingStatus.VERIFIED
        repo.save(orig)

        dup = _base_invoice(invoice_id="dup1")
        matches, dup_type = detect_duplicates(dup, [orig])
        dup.duplicate_matches = matches
        dup.duplicate_status = dup_type
        dup.status = determine_status([], matches, duplicate_resolved=False)
        repo.save(dup)

        cv = _base_invoice(invoice_id="cv1")
        cv.processing_outcome = ProcessingOutcome.NOT_AN_INVOICE
        cv.status = ProcessingStatus.EXTRACTION_ERROR
        repo.save(cv)

        # 1. Exact duplicate cannot be verified while unresolved
        r_block = client.post("/api/invoices/dup1/verify", json={"note": "try"})
        assert r_block.status_code == 400

        # 2. Non-invoice cannot be verified
        r_cv = client.post("/api/invoices/cv1/verify", json={"note": "try"})
        assert r_cv.status_code == 400

        # 3. Resolve duplicate with explanation, then verify succeeds
        r_res = client.post(
            "/api/invoices/dup1/duplicates/resolve",
            json={"resolved": True, "note": "Confirmed separate PO re-billing"},
        )
        assert r_res.status_code == 200
        assert r_res.json()["duplicate_resolved"] is True

        r_ver = client.post("/api/invoices/dup1/verify", json={"note": "Approved after review"})
        assert r_ver.status_code == 200
        assert r_ver.json()["status"] == "Verified"
        actions = [a["action"] for a in r_ver.json()["audit_log"]]
        assert "duplicate_resolved" in actions
        assert "verified" in actions

        # 4. Dashboard excludes non-invoice from value totals and counts verified
        dash = client.get("/api/dashboard").json()
        assert dash["verified_invoices"] == 2
        assert dash["extraction_errors"] == 1
        assert dash["total_value_excluding_duplicates"] == 1650.0
    finally:
        app.dependency_overrides.clear()


def test_missing_field_cannot_be_dismissed_and_edit_revalidates(tmp_path):
    db_file = tmp_path / "test_missing.db"
    repo = SQLiteInvoiceRepository(str(db_file))
    repo.init_db()

    app.dependency_overrides[get_repo] = lambda: repo
    try:
        client = TestClient(app)
        rec = _base_invoice(invoice_id="miss1", inv_num=None)
        issues, _ = validate_invoice(rec.extracted_data)
        rec.validation_issues = issues
        rec.status = determine_status(issues, [])
        repo.save(rec)

        missing_issue_id = next(i.id for i in issues if i.code == "missing_invoice_number")

        # Cannot dismiss missing required field
        r_dismiss = client.post(
            f"/api/invoices/miss1/issues/{missing_issue_id}/resolve",
            json={"resolved": True},
        )
        assert r_dismiss.status_code == 400

        # Supplying missing value and saving triggers revalidation -> Ready for Review
        updated_data = rec.extracted_data.model_dump()
        updated_data["invoice_number"]["value"] = "INV-FIXED-01"
        updated_data["invoice_number"]["missing"] = False
        r_put = client.put("/api/invoices/miss1", json={"extracted_data": updated_data})
        assert r_put.status_code == 200
        body = r_put.json()
        assert body["status"] == "Ready for Review"
        assert any(a["action"] == "fields_updated" for a in body["audit_log"])
    finally:
        app.dependency_overrides.clear()
