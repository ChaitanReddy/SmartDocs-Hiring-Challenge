from __future__ import annotations

import re
from difflib import SequenceMatcher
from typing import List, Optional

from ..models import DuplicateMatch, DuplicateType, InvoiceRecord, ProcessingOutcome

_CORP_SUFFIXES = {"ltd", "limited", "pvt", "inc", "incorporated", "llc", "corp", "corporation", "co", "plc"}


def normalize_text(val: Optional[str]) -> str:
    if not val:
        return ""
    return re.sub(r"[^a-z0-9]", "", str(val).lower())


def normalize_vendor(val: Optional[str]) -> str:
    if not val:
        return ""
    tokens = re.findall(r"[a-z0-9]+", str(val).lower())
    filtered = [t for t in tokens if t not in _CORP_SUFFIXES]
    return "".join(filtered) if filtered else "".join(tokens)


def detect_duplicates(
    candidate: InvoiceRecord,
    existing_records: List[InvoiceRecord],
) -> tuple[List[DuplicateMatch], DuplicateType]:
    """
    Compares a candidate invoice against existing stored invoices.
    Distinguishes EXACT duplicates (normalized vendor + invoice number)
    from POTENTIAL duplicates (similar vendor + amount + date, or similar invoice number).
    """
    if candidate.processing_outcome in (
        ProcessingOutcome.NOT_AN_INVOICE,
        ProcessingOutcome.EXTRACTION_FAILED,
        ProcessingOutcome.UNSUPPORTED_DOCUMENT,
    ):
        return [], DuplicateType.NONE

    matches: List[DuplicateMatch] = []

    cand_vendor = normalize_vendor(candidate.extracted_data.vendor_name.value)
    cand_inv_num = normalize_text(candidate.extracted_data.invoice_number.value)
    cand_total = candidate.extracted_data.total_amount.value
    cand_date = normalize_text(candidate.extracted_data.invoice_date.value)

    if not cand_vendor:
        return [], DuplicateType.NONE

    for existing in existing_records:
        if existing.id == candidate.id:
            continue
        if existing.processing_outcome in (
            ProcessingOutcome.NOT_AN_INVOICE,
            ProcessingOutcome.EXTRACTION_FAILED,
            ProcessingOutcome.UNSUPPORTED_DOCUMENT,
        ):
            continue

        ex_vendor = normalize_vendor(existing.extracted_data.vendor_name.value)
        ex_inv_num = normalize_text(existing.extracted_data.invoice_number.value)
        ex_total = existing.extracted_data.total_amount.value
        ex_date = normalize_text(existing.extracted_data.invoice_date.value)

        if not ex_vendor:
            continue

        vendor_exact = ex_vendor == cand_vendor
        vendor_sim = 1.0 if vendor_exact else SequenceMatcher(None, cand_vendor, ex_vendor).ratio()
        if not vendor_exact and vendor_sim < 0.80:
            continue

        same_amount = (
            cand_total is not None
            and ex_total is not None
            and abs(float(cand_total) - float(ex_total)) <= 0.02
        )
        same_date = bool(cand_date and ex_date and cand_date == ex_date)

        # 1. Exact duplicate: same normalized vendor + same normalized invoice number
        if vendor_exact and cand_inv_num and ex_inv_num and cand_inv_num == ex_inv_num:
            matching_fields = ["Vendor Name", "Invoice Number"]
            if same_amount:
                matching_fields.append("Total Amount")
            if same_date:
                matching_fields.append("Invoice Date")
            matches.append(
                DuplicateMatch(
                    matched_invoice_id=existing.id,
                    matched_invoice_number=existing.extracted_data.invoice_number.value,
                    matched_vendor_name=existing.extracted_data.vendor_name.value,
                    matched_invoice_date=existing.extracted_data.invoice_date.value,
                    matched_total_amount=ex_total,
                    duplicate_type=DuplicateType.EXACT,
                    reason=(
                        f"Exact duplicate: Normalized vendor ('{existing.extracted_data.vendor_name.value}') "
                        f"and invoice number ('{existing.extracted_data.invoice_number.value}') match an existing record."
                    ),
                    matching_fields=matching_fields,
                    similarity_score=1.0,
                )
            )
            continue

        # 2. Potential duplicate: similar/same vendor + same total amount + same invoice date
        if same_amount and same_date:
            matching_fields = ["Vendor Name", "Invoice Date", "Total Amount"]
            matches.append(
                DuplicateMatch(
                    matched_invoice_id=existing.id,
                    matched_invoice_number=existing.extracted_data.invoice_number.value,
                    matched_vendor_name=existing.extracted_data.vendor_name.value,
                    matched_invoice_date=existing.extracted_data.invoice_date.value,
                    matched_total_amount=ex_total,
                    duplicate_type=DuplicateType.POTENTIAL,
                    reason=(
                        f"Potential duplicate: {'Same' if vendor_exact else 'Similar'} vendor, invoice date "
                        f"({existing.extracted_data.invoice_date.value}), and total amount "
                        f"({float(ex_total):.2f}), with different or missing invoice number."
                    ),
                    matching_fields=matching_fields,
                    similarity_score=round(0.85 * vendor_sim, 2),
                )
            )
        elif vendor_exact and same_amount and cand_inv_num and ex_inv_num and (
            cand_inv_num in ex_inv_num or ex_inv_num in cand_inv_num
        ):
            matches.append(
                DuplicateMatch(
                    matched_invoice_id=existing.id,
                    matched_invoice_number=existing.extracted_data.invoice_number.value,
                    matched_vendor_name=existing.extracted_data.vendor_name.value,
                    matched_invoice_date=existing.extracted_data.invoice_date.value,
                    matched_total_amount=ex_total,
                    duplicate_type=DuplicateType.POTENTIAL,
                    reason=(
                        f"Potential duplicate: Same vendor and total amount ({float(ex_total):.2f}) "
                        f"with similar invoice number ('{existing.extracted_data.invoice_number.value}')."
                    ),
                    matching_fields=["Vendor Name", "Total Amount", "Similar Invoice Number"],
                    similarity_score=0.80,
                )
            )

    if any(m.duplicate_type == DuplicateType.EXACT for m in matches):
        return matches, DuplicateType.EXACT
    if matches:
        return matches, DuplicateType.POTENTIAL
    return [], DuplicateType.NONE
