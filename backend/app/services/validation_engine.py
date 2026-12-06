from __future__ import annotations

import uuid
from datetime import datetime
from typing import List, Optional

from ..models import (
    DuplicateMatch,
    ExtractedInvoiceData,
    IssueSeverity,
    ProcessingStatus,
    ValidationIssue,
)

TOLERANCE = 0.02


def _parse_date(date_str: Optional[str]) -> Optional[datetime]:
    if not date_str or not isinstance(date_str, str):
        return None
    s = date_str.strip()
    for fmt in (
        "%Y-%m-%d",
        "%d/%m/%Y",
        "%m/%d/%Y",
        "%d-%m-%Y",
        "%Y/%m/%d",
        "%d-%b-%Y",
        "%d-%B-%Y",
        "%d %b %Y",
        "%d %B %Y",
        "%b %d, %Y",
        "%B %d, %Y",
        "%d/%b/%Y",
    ):
        try:
            return datetime.strptime(s, fmt)
        except ValueError:
            continue
    return None


def _make_issue(
    code: str,
    category: str,
    severity: IssueSeverity,
    message: str,
    field_name: Optional[str] = None,
) -> ValidationIssue:
    return ValidationIssue(
        id=f"{code}_{uuid.uuid4().hex[:6]}",
        code=code,
        category=category,
        severity=severity,
        message=message,
        field_name=field_name,
        resolved=False,
    )


def validate_invoice(
    data: ExtractedInvoiceData,
    ocr_confidence: Optional[float] = None,
) -> tuple[List[ValidationIssue], float]:
    """
    Runs deterministic validation checks on extracted invoice data.
    Returns (validation_issues, overall_confidence).
    """
    issues: List[ValidationIssue] = []

    # A. Required field validation
    required_fields = [
        ("vendor_name", "Vendor name"),
        ("invoice_number", "Invoice number"),
        ("invoice_date", "Invoice date"),
        ("total_amount", "Total amount"),
        ("currency", "Currency"),
    ]
    present_required = 0
    for field_key, label in required_fields:
        field_obj = getattr(data, field_key)
        val = field_obj.value
        if val is None or (isinstance(val, str) and not val.strip()):
            issues.append(
                _make_issue(
                    code=f"missing_{field_key}",
                    category="required_field",
                    severity=IssueSeverity.HIGH,
                    message=f"Required field '{label}' is missing.",
                    field_name=field_key,
                )
            )
        else:
            present_required += 1

    # B. Financial validation
    subtotal = data.subtotal.value
    tax = data.tax_amount.value
    discount = data.discount.value if data.discount.value is not None else 0.0
    total = data.total_amount.value
    amount_due = data.amount_due.value

    if subtotal is not None and total is not None:
        tax_val = tax if tax is not None else 0.0
        expected_total = float(subtotal) + float(tax_val) - float(discount)
        if abs(expected_total - float(total)) > TOLERANCE:
            issues.append(
                _make_issue(
                    code="total_mismatch",
                    category="financial",
                    severity=IssueSeverity.HIGH,
                    message=(
                        f"Total mismatch: Subtotal ({subtotal:.2f}) + Tax ({tax_val:.2f}) "
                        f"- Discount ({discount:.2f}) = {expected_total:.2f}, "
                        f"but stated Total is {float(total):.2f}."
                    ),
                    field_name="total_amount",
                )
            )
    elif total is not None and subtotal is None and data.line_items:
        issues.append(
            _make_issue(
                code="missing_subtotal_for_check",
                category="financial",
                severity=IssueSeverity.MEDIUM,
                message="Subtotal is missing, so subtotal + tax = total could not be verified.",
                field_name="subtotal",
            )
        )

    if amount_due is not None and total is not None:
        if float(amount_due) > float(total) + TOLERANCE:
            issues.append(
                _make_issue(
                    code="amount_due_exceeds_total",
                    category="financial",
                    severity=IssueSeverity.HIGH,
                    message=(
                        f"Amount due ({float(amount_due):.2f}) exceeds stated "
                        f"total amount ({float(total):.2f})."
                    ),
                    field_name="amount_due",
                )
            )

    # Line item checks
    if data.line_items:
        line_sum = 0.0
        all_lines_have_total = True
        for idx, item in enumerate(data.line_items, start=1):
            if item.quantity is not None and item.unit_price is not None and item.line_total is not None:
                expected_line = float(item.quantity) * float(item.unit_price)
                if abs(expected_line - float(item.line_total)) > TOLERANCE:
                    issues.append(
                        _make_issue(
                            code=f"line_item_mismatch_{idx}",
                            category="financial",
                            severity=IssueSeverity.HIGH,
                            message=(
                                f"Line item {idx} ('{item.description or 'Unnamed'}'): "
                                f"{item.quantity} × {item.unit_price:.2f} = {expected_line:.2f}, "
                                f"but line total is {item.line_total:.2f}."
                            ),
                            field_name="line_items",
                        )
                    )
            if item.line_total is not None:
                line_sum += float(item.line_total)
            else:
                all_lines_have_total = False

        if all_lines_have_total and subtotal is not None:
            if abs(line_sum - float(subtotal)) > TOLERANCE:
                issues.append(
                    _make_issue(
                        code="line_items_subtotal_mismatch",
                        category="financial",
                        severity=IssueSeverity.HIGH,
                        message=(
                            f"Sum of line items ({line_sum:.2f}) does not match "
                            f"stated subtotal ({float(subtotal):.2f})."
                        ),
                        field_name="subtotal",
                    )
                )

    # C. Date validation
    inv_date_raw = data.invoice_date.value
    due_date_raw = data.due_date.value
    parsed_inv = _parse_date(str(inv_date_raw)) if inv_date_raw else None
    parsed_due = _parse_date(str(due_date_raw)) if due_date_raw else None

    if inv_date_raw and not parsed_inv:
        issues.append(
            _make_issue(
                code="invalid_invoice_date",
                category="date",
                severity=IssueSeverity.MEDIUM,
                message=f"Invoice date '{inv_date_raw}' could not be parsed as a valid date.",
                field_name="invoice_date",
            )
        )

    if due_date_raw and not parsed_due:
        issues.append(
            _make_issue(
                code="invalid_due_date",
                category="date",
                severity=IssueSeverity.MEDIUM,
                message=f"Due date '{due_date_raw}' could not be parsed as a valid date.",
                field_name="due_date",
            )
        )

    if parsed_inv and parsed_due and parsed_due < parsed_inv:
        issues.append(
            _make_issue(
                code="due_before_invoice_date",
                category="date",
                severity=IssueSeverity.HIGH,
                message=(
                    f"Due date ({parsed_due.strftime('%Y-%m-%d')}) precedes "
                    f"invoice date ({parsed_inv.strftime('%Y-%m-%d')})."
                ),
                field_name="due_date",
            )
        )

    # D. Confidence & completeness
    completeness_score = present_required / len(required_fields)
    field_confs = []
    for field_key, _ in required_fields:
        f = getattr(data, field_key)
        if f.confidence is not None:
            field_confs.append(f.confidence)
            if f.confidence < 0.70:
                issues.append(
                    _make_issue(
                        code=f"low_confidence_{field_key}",
                        category="confidence",
                        severity=IssueSeverity.MEDIUM,
                        message=f"Low extraction confidence ({f.confidence:.0%}) for '{field_key}'. Please verify.",
                        field_name=field_key,
                    )
                )

    avg_field_conf = sum(field_confs) / len(field_confs) if field_confs else completeness_score
    if ocr_confidence is not None:
        overall_confidence = round(0.4 * completeness_score + 0.35 * avg_field_conf + 0.25 * ocr_confidence, 3)
    else:
        overall_confidence = round(0.5 * completeness_score + 0.5 * avg_field_conf, 3)

    return issues, overall_confidence


def determine_status(
    issues: List[ValidationIssue],
    duplicate_matches: List[DuplicateMatch],
    current_status: Optional[ProcessingStatus] = None,
) -> ProcessingStatus:
    """
    Determines processing status. Never auto-approves to Verified.
    """
    if current_status == ProcessingStatus.VERIFIED:
        return ProcessingStatus.VERIFIED

    unresolved_blocking = any(
        not i.resolved and i.severity in (IssueSeverity.HIGH, IssueSeverity.MEDIUM)
        for i in issues
    )
    if unresolved_blocking or len(duplicate_matches) > 0:
        return ProcessingStatus.NEEDS_ATTENTION

    return ProcessingStatus.READY_FOR_REVIEW
