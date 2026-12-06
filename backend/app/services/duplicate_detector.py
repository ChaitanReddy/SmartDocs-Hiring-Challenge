from __future__ import annotations

import re
from typing import List, Optional

from ..models import DuplicateMatch, DuplicateType, InvoiceRecord


def normalize_text(val: Optional[str]) -> str:
    if not val:
        return ""
    # Lowercase, strip punctuation/whitespace
    cleaned = re.sub(r"[^a-z0-9]", "", str(val).lower())
    return cleaned


def detect_duplicates(
    candidate: InvoiceRecord,
    existing_records: List[InvoiceRecord],
) -> tuple[List[DuplicateMatch], DuplicateType]:
    """
    Compares a candidate invoice against existing stored invoices.
    Distinguishes EXACT duplicates (normalized vendor + invoice number)
    from POTENTIAL duplicates (same vendor + amount + date, or similar invoice number).
    """
    matches: List[DuplicateMatch] = []

    cand_vendor = normalize_text(candidate.extracted_data.vendor_name.value)
    cand_inv_num = normalize_text(candidate.extracted_data.invoice_number.value)
    cand_total = candidate.extracted_data.total_amount.value
    cand_date = normalize_text(candidate.extracted_data.invoice_date.value)

    if not cand_vendor:
        return [], DuplicateType.NONE

    for existing in existing_records:
        if existing.id == candidate.id:
            continue

        ex_vendor = normalize_text(existing.extracted_data.vendor_name.value)
        ex_inv_num = normalize_text(existing.extracted_data.invoice_number.value)
        ex_total = existing.extracted_data.total_amount.value
        ex_date = normalize_text(existing.extracted_data.invoice_date.value)

        if not ex_vendor or ex_vendor != cand_vendor:
            continue

        # 1. Exact duplicate: same normalized vendor + same normalized invoice number
        if cand_inv_num and ex_inv_num and cand_inv_num == ex_inv_num:
            matches.append(
                DuplicateMatch(
                    matched_invoice_id=existing.id,
                    matched_invoice_number=existing.extracted_data.invoice_number.value,
                    matched_vendor_name=existing.extracted_data.vendor_name.value,
                    matched_invoice_date=existing.extracted_data.invoice_date.value,
                    matched_total_amount=ex_total,
                    duplicate_type=DuplicateType.EXACT,
                    reason=(
                        f"Exact duplicate: Same vendor ('{existing.extracted_data.vendor_name.value}') "
                        f"and invoice number ('{existing.extracted_data.invoice_number.value}')."
                    ),
                    similarity_score=1.0,
                )
            )
            continue

        # 2. Potential duplicate: same vendor + same total amount + same invoice date
        same_amount = (
            cand_total is not None
            and ex_total is not None
            and abs(float(cand_total) - float(ex_total)) <= 0.02
        )
        same_date = bool(cand_date and ex_date and cand_date == ex_date)

        if same_amount and same_date:
            matches.append(
                DuplicateMatch(
                    matched_invoice_id=existing.id,
                    matched_invoice_number=existing.extracted_data.invoice_number.value,
                    matched_vendor_name=existing.extracted_data.vendor_name.value,
                    matched_invoice_date=existing.extracted_data.invoice_date.value,
                    matched_total_amount=ex_total,
                    duplicate_type=DuplicateType.POTENTIAL,
                    reason=(
                        f"Potential duplicate: Same vendor, invoice date "
                        f"({existing.extracted_data.invoice_date.value}), and total amount "
                        f"({ex_total:.2f}), with different or missing invoice number."
                    ),
                    similarity_score=0.85,
                )
            )
        elif same_amount and cand_inv_num and ex_inv_num and (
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
                        f"Potential duplicate: Same vendor and total amount ({ex_total:.2f}) "
                        f"with similar invoice number ('{existing.extracted_data.invoice_number.value}')."
                    ),
                    similarity_score=0.80,
                )
            )

    if any(m.duplicate_type == DuplicateType.EXACT for m in matches):
        return matches, DuplicateType.EXACT
    if matches:
        return matches, DuplicateType.POTENTIAL
    return [], DuplicateType.NONE
