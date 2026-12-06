from __future__ import annotations

import re
import uuid
from datetime import datetime
from typing import List, Optional

from ..models import (
    DuplicateMatch,
    ExtractedInvoiceData,
    IssueSeverity,
    ProcessingOutcome,
    ProcessingStatus,
    ValidationCheckStatus,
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
    check_status: ValidationCheckStatus = ValidationCheckStatus.FAILED,
    expected_value: Optional[str] = None,
    actual_value: Optional[str] = None,
    recommended_action: Optional[str] = None,
) -> ValidationIssue:
    return ValidationIssue(
        id=f"{code}_{uuid.uuid4().hex[:6]}",
        code=code,
        category=category,
        severity=severity,
        check_status=check_status,
        message=message,
        field_name=field_name,
        expected_value=expected_value,
        actual_value=actual_value,
        recommended_action=recommended_action,
        resolved=False,
    )


def validate_invoice(
    data: ExtractedInvoiceData,
    ocr_confidence: Optional[float] = None,
) -> tuple[List[ValidationIssue], Optional[float]]:
    """
    Runs deterministic validation checks on extracted invoice data.
    Keeps extraction confidence independent from validation results.
    Returns (validation_issues, overall_extraction_confidence).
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
            # Ensure missing fields never carry a misleading confidence score
            field_obj.missing = True
            field_obj.confidence = None
            field_obj.requires_verification = True
            issues.append(
                _make_issue(
                    code=f"missing_{field_key}",
                    category="required_field",
                    severity=IssueSeverity.HIGH,
                    check_status=ValidationCheckStatus.FAILED,
                    message=f"Required field '{label}' is missing.",
                    field_name=field_key,
                    expected_value="Non-empty value",
                    actual_value="Missing",
                    recommended_action=f"Enter '{label}' from the original document and click Save & Revalidate.",
                )
            )
        else:
            field_obj.missing = False
            present_required += 1

    # Currency format check (3-letter ISO code or common symbol)
    curr_val = data.currency.value
    if curr_val is not None and isinstance(curr_val, str) and curr_val.strip():
        c_clean = curr_val.strip().upper()
        if not re.match(r"^[A-Z]{3}$", c_clean) and c_clean not in {"$", "€", "£", "₹"}:
            issues.append(
                _make_issue(
                    code="invalid_currency_format",
                    category="required_field",
                    severity=IssueSeverity.MEDIUM,
                    check_status=ValidationCheckStatus.WARNING,
                    message=f"Currency '{curr_val}' is not a standard 3-letter ISO code (e.g., USD, INR, GBP).",
                    field_name="currency",
                    expected_value="3-letter ISO code (e.g., USD, INR)",
                    actual_value=str(curr_val),
                    recommended_action="Verify and normalize currency to a 3-letter ISO code.",
                )
            )

    # B. Financial validation
    subtotal = data.subtotal.value
    tax = data.tax_amount.value
    discount = data.discount.value if data.discount.value is not None else 0.0
    total = data.total_amount.value
    amount_due = data.amount_due.value

    # Negative / invalid financial values
    for fin_key, fin_label in [
        ("subtotal", "Subtotal"),
        ("tax_amount", "Tax amount"),
        ("discount", "Discount"),
        ("total_amount", "Total amount"),
        ("amount_due", "Amount due"),
    ]:
        f_val = getattr(data, fin_key).value
        if f_val is not None:
            num_val = float(f_val)
            if num_val < 0 or (fin_key == "total_amount" and num_val == 0):
                issues.append(
                    _make_issue(
                        code=f"invalid_{fin_key}",
                        category="financial",
                        severity=IssueSeverity.HIGH,
                        check_status=ValidationCheckStatus.FAILED,
                        message=f"{fin_label} has an invalid value ({num_val:.2f}).",
                        field_name=fin_key,
                        expected_value="> 0.00" if fin_key == "total_amount" else ">= 0.00",
                        actual_value=f"{num_val:.2f}",
                        recommended_action=f"Verify {fin_label.lower()} on the original invoice.",
                    )
                )

    if subtotal is not None and total is not None:
        tax_val = float(tax) if tax is not None else 0.0
        expected_total = float(subtotal) + tax_val - float(discount)
        if abs(expected_total - float(total)) > TOLERANCE:
            issues.append(
                _make_issue(
                    code="total_mismatch",
                    category="financial",
                    severity=IssueSeverity.HIGH,
                    check_status=ValidationCheckStatus.FAILED,
                    message=(
                        f"Total mismatch: Subtotal ({float(subtotal):.2f}) + Tax ({tax_val:.2f}) "
                        f"- Discount ({float(discount):.2f}) = {expected_total:.2f}, "
                        f"but stated Total is {float(total):.2f}."
                    ),
                    field_name="total_amount",
                    expected_value=f"{expected_total:.2f}",
                    actual_value=f"{float(total):.2f}",
                    recommended_action="Compare subtotal, tax, discount, and total against the PDF/image before approving.",
                )
            )
    elif total is not None and subtotal is None:
        issues.append(
            _make_issue(
                code="total_check_not_checkable",
                category="financial",
                severity=IssueSeverity.LOW,
                check_status=ValidationCheckStatus.NOT_CHECKABLE,
                message="Subtotal is missing, so subtotal + tax - discount = total could not be verified.",
                field_name="subtotal",
                expected_value="Subtotal present",
                actual_value="Missing",
                recommended_action="Confirm whether the invoice lists a subtotal or is a lump-sum bill.",
            )
        )

    if amount_due is not None and total is not None:
        if float(amount_due) > float(total) + TOLERANCE:
            issues.append(
                _make_issue(
                    code="amount_due_exceeds_total",
                    category="financial",
                    severity=IssueSeverity.HIGH,
                    check_status=ValidationCheckStatus.FAILED,
                    message=(
                        f"Amount due ({float(amount_due):.2f}) exceeds stated "
                        f"total amount ({float(total):.2f})."
                    ),
                    field_name="amount_due",
                    expected_value=f"<= {float(total):.2f}",
                    actual_value=f"{float(amount_due):.2f}",
                    recommended_action="Check for prior balance or extraction error on Amount Due.",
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
                            check_status=ValidationCheckStatus.FAILED,
                            message=(
                                f"Line item {idx} ('{item.description or 'Unnamed'}'): "
                                f"{item.quantity} × {item.unit_price:.2f} = {expected_line:.2f}, "
                                f"but line total is {item.line_total:.2f}."
                            ),
                            field_name="line_items",
                            expected_value=f"{expected_line:.2f}",
                            actual_value=f"{item.line_total:.2f}",
                            recommended_action=f"Verify quantity, unit price, and line total for line item {idx}.",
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
                        check_status=ValidationCheckStatus.FAILED,
                        message=(
                            f"Sum of line items ({line_sum:.2f}) does not match "
                            f"stated subtotal ({float(subtotal):.2f})."
                        ),
                        field_name="subtotal",
                        expected_value=f"{line_sum:.2f}",
                        actual_value=f"{float(subtotal):.2f}",
                        recommended_action="Check if a line item was missed or misread.",
                    )
                )
        elif not all_lines_have_total:
            issues.append(
                _make_issue(
                    code="line_items_not_checkable",
                    category="financial",
                    severity=IssueSeverity.LOW,
                    check_status=ValidationCheckStatus.NOT_CHECKABLE,
                    message="One or more line items are missing a line total; sum of line items could not be verified.",
                    field_name="line_items",
                    recommended_action="Inspect line items against the source document.",
                )
            )
    else:
        issues.append(
            _make_issue(
                code="no_line_items_extracted",
                category="financial",
                severity=IssueSeverity.LOW,
                check_status=ValidationCheckStatus.NOT_CHECKABLE,
                message="No individual line items were extracted; line-item arithmetic could not be verified.",
                field_name="line_items",
                recommended_action="Confirm whether the document is a summary-only invoice.",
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
                check_status=ValidationCheckStatus.WARNING,
                message=f"Invoice date '{inv_date_raw}' could not be parsed as a valid date.",
                field_name="invoice_date",
                expected_value="Valid date (e.g., YYYY-MM-DD or DD-MMM-YYYY)",
                actual_value=str(inv_date_raw),
                recommended_action="Correct the invoice date format and click Save & Revalidate.",
            )
        )

    if due_date_raw and not parsed_due:
        issues.append(
            _make_issue(
                code="invalid_due_date",
                category="date",
                severity=IssueSeverity.MEDIUM,
                check_status=ValidationCheckStatus.WARNING,
                message=f"Due date '{due_date_raw}' could not be parsed as a valid date.",
                field_name="due_date",
                expected_value="Valid date (e.g., YYYY-MM-DD or DD-MMM-YYYY)",
                actual_value=str(due_date_raw),
                recommended_action="Correct the due date format and click Save & Revalidate.",
            )
        )

    if parsed_inv and parsed_due and parsed_due < parsed_inv:
        issues.append(
            _make_issue(
                code="due_before_invoice_date",
                category="date",
                severity=IssueSeverity.HIGH,
                check_status=ValidationCheckStatus.FAILED,
                message=(
                    f"Due date ({parsed_due.strftime('%Y-%m-%d')}) precedes "
                    f"invoice date ({parsed_inv.strftime('%Y-%m-%d')})."
                ),
                field_name="due_date",
                expected_value=f">= {parsed_inv.strftime('%Y-%m-%d')}",
                actual_value=parsed_due.strftime("%Y-%m-%d"),
                recommended_action="Verify invoice date and due date on the original document.",
            )
        )

    # D. Extraction confidence (kept strictly independent from validation)
    # Never invent confidence scores when provider confidence is unavailable.
    field_confs = []
    for field_key, label in required_fields:
        f = getattr(data, field_key)
        if not f.missing and f.confidence is not None:
            field_confs.append(f.confidence)
            if f.confidence < 0.70:
                issues.append(
                    _make_issue(
                        code=f"low_confidence_{field_key}",
                        category="confidence",
                        severity=IssueSeverity.MEDIUM,
                        check_status=ValidationCheckStatus.WARNING,
                        message=f"Low extraction confidence ({f.confidence:.0%}) for '{label}'.",
                        field_name=field_key,
                        expected_value=">= 70% confidence with evidence",
                        actual_value=f"{f.confidence:.0%}",
                        recommended_action=f"Verify '{label}' against the original document.",
                    )
                )

    if field_confs:
        avg_field_conf = sum(field_confs) / len(field_confs)
        completeness_factor = present_required / len(required_fields)
        # Missing required fields reduce overall extraction confidence proportionally
        base_conf = avg_field_conf * completeness_factor
        if ocr_confidence is not None:
            overall_confidence: Optional[float] = round(0.75 * base_conf + 0.25 * ocr_confidence, 3)
        else:
            overall_confidence = round(base_conf, 3)
    elif ocr_confidence is not None:
        overall_confidence = round(ocr_confidence, 3)
    else:
        overall_confidence = None

    return issues, overall_confidence


def determine_processing_outcome(data: ExtractedInvoiceData) -> ProcessingOutcome:
    required_keys = ["vendor_name", "invoice_number", "invoice_date", "total_amount", "currency"]
    missing_count = sum(1 for k in required_keys if getattr(data, k).missing)
    if missing_count == 0:
        return ProcessingOutcome.EXTRACTED
    return ProcessingOutcome.PARTIAL


def determine_status(
    issues: List[ValidationIssue],
    duplicate_matches: List[DuplicateMatch],
    duplicate_resolved: bool = False,
    current_status: Optional[ProcessingStatus] = None,
) -> ProcessingStatus:
    """
    Determines processing status. Never auto-approves to Verified.
    """
    unresolved_blocking = any(
        not i.resolved and i.severity in (IssueSeverity.HIGH, IssueSeverity.MEDIUM)
        for i in issues
    )
    unresolved_duplicate = len(duplicate_matches) > 0 and not duplicate_resolved

    if unresolved_blocking or unresolved_duplicate:
        return ProcessingStatus.NEEDS_ATTENTION

    if current_status == ProcessingStatus.VERIFIED:
        return ProcessingStatus.VERIFIED

    return ProcessingStatus.READY_FOR_REVIEW
