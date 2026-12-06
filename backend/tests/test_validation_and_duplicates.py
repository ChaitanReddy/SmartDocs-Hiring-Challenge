from datetime import datetime, timezone
from app.models import (
    DuplicateType,
    ExtractedField,
    ExtractedInvoiceData,
    InvoiceRecord,
    LineItem,
    ProcessingStatus,
)
from app.services.duplicate_detector import detect_duplicates
from app.services.validation_engine import determine_status, validate_invoice


def _make_field(val, conf=0.95):
    return ExtractedField(
        value=val,
        confidence=conf,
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
    assert conf > 0.9
    assert determine_status(issues, []) == ProcessingStatus.READY_FOR_REVIEW


def test_missing_required_fields_flagged():
    rec = _base_invoice(inv_num=None, due_date=None)
    issues, _ = validate_invoice(rec.extracted_data)
    codes = {i.code for i in issues}
    assert "missing_invoice_number" in codes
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


def test_exact_duplicate_detected():
    existing = _base_invoice(invoice_id="inv1", vendor="CivicRoad Maintenance Ltd", inv_num="INV-2026-1001")
    candidate = _base_invoice(invoice_id="inv2", vendor="civicroad maintenance ltd.", inv_num="inv 2026 1001")
    matches, dup_type = detect_duplicates(candidate, [existing])
    assert dup_type == DuplicateType.EXACT
    assert len(matches) == 1
    assert matches[0].matched_invoice_id == "inv1"


def test_potential_duplicate_detected_when_invoice_number_differs():
    existing = _base_invoice(invoice_id="inv1", vendor="CivicRoad Maintenance Ltd", inv_num="INV-2026-1001")
    candidate = _base_invoice(invoice_id="inv2", vendor="CivicRoad Maintenance Ltd", inv_num="INV-9999")
    matches, dup_type = detect_duplicates(candidate, [existing])
    assert dup_type == DuplicateType.POTENTIAL
    assert len(matches) == 1


def test_hyphenated_month_name_dates_parse_cleanly():
    rec = _base_invoice(inv_date="04-Dec-2026", due_date="03-Jan-2027")
    issues, _ = validate_invoice(rec.extracted_data)
    assert len(issues) == 0
    assert determine_status(issues, []) == ProcessingStatus.READY_FOR_REVIEW
