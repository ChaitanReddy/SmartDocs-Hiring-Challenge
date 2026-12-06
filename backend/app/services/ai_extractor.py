from __future__ import annotations

import asyncio
import json
import time
import uuid
from typing import Any, Dict, Optional, Tuple

from google import genai
from google.genai import types
from google.genai.errors import APIError

from ..config import Settings
from ..models import ExtractedField, ExtractedInvoiceData, LineItem


class AIExtractionError(Exception):
    """Raised when the AI extraction service is unavailable or returns invalid data."""


class NonInvoiceDocumentError(Exception):
    """Raised when an uploaded document is not recognized as a supplier invoice."""

    def __init__(self, document_type: str, reason: str) -> None:
        self.document_type = document_type
        self.reason = reason
        super().__init__(
            f"Document was identified as '{document_type}' rather than a supplier invoice. {reason}"
        )


SYSTEM_PROMPT = """You are a precise financial document extraction assistant for a city council accounts team.
Your job is to first determine whether the document is a supplier invoice (or bill/tax invoice), and if so, extract structured invoice data from the raw text.

STRICT RULES:
1. Classify the document honestly: set "is_supplier_invoice": false if the document is a CV/resume, personal letter, academic paper, blank page, or other non-invoice document.
2. NEVER invent, guess, or fabricate missing invoice information. If a field cannot be identified in the text, set "value": null, "confidence": null, and "missing": true.
3. Preserve original invoice values exactly as they appear (dates in YYYY-MM-DD if clear, otherwise original string; numbers as floats without currency symbols).
4. Do NOT assume a date is invoice_date or due_date without supporting label/context evidence.
5. Do NOT confuse subtotal, tax_amount, discount, total_amount, and amount_due.
6. Extract each line item individually.
7. For every non-null field, provide a short verbatim "source_evidence" snippet from the invoice text and a "confidence" score between 0.0 and 1.0. If there is no supporting evidence, set confidence lower or null.
8. Return ONLY valid JSON matching the exact schema below. No markdown fences, no commentary.

JSON SCHEMA:
{
  "is_supplier_invoice": bool,
  "document_type": string,
  "classification_reason": string,
  "vendor_name": {"value": string|null, "confidence": float|null, "source_evidence": string|null, "missing": bool},
  "vendor_address": {"value": string|null, "confidence": float|null, "source_evidence": string|null, "missing": bool},
  "vendor_contact": {"value": string|null, "confidence": float|null, "source_evidence": string|null, "missing": bool},
  "invoice_number": {"value": string|null, "confidence": float|null, "source_evidence": string|null, "missing": bool},
  "invoice_date": {"value": string|null, "confidence": float|null, "source_evidence": string|null, "missing": bool},
  "due_date": {"value": string|null, "confidence": float|null, "source_evidence": string|null, "missing": bool},
  "po_number": {"value": string|null, "confidence": float|null, "source_evidence": string|null, "missing": bool},
  "currency": {"value": string|null, "confidence": float|null, "source_evidence": string|null, "missing": bool},
  "subtotal": {"value": number|null, "confidence": float|null, "source_evidence": string|null, "missing": bool},
  "tax_amount": {"value": number|null, "confidence": float|null, "source_evidence": string|null, "missing": bool},
  "discount": {"value": number|null, "confidence": float|null, "source_evidence": string|null, "missing": bool},
  "total_amount": {"value": number|null, "confidence": float|null, "source_evidence": string|null, "missing": bool},
  "amount_due": {"value": number|null, "confidence": float|null, "source_evidence": string|null, "missing": bool},
  "payment_terms": {"value": string|null, "confidence": float|null, "source_evidence": string|null, "missing": bool},
  "bank_details": {"value": string|null, "confidence": float|null, "source_evidence": string|null, "missing": bool},
  "other_references": {"value": string|null, "confidence": float|null, "source_evidence": string|null, "missing": bool},
  "line_items": [
    {
      "description": string|null,
      "quantity": number|null,
      "unit_price": number|null,
      "tax_rate": number|null,
      "line_total": number|null,
      "confidence": float|null,
      "source_evidence": string|null
    }
  ]
}"""


def _coerce_field(raw: Any) -> ExtractedField:
    if isinstance(raw, dict):
        val = raw.get("value")
        is_empty = val is None or (isinstance(val, str) and not val.strip())
        missing = bool(raw.get("missing", is_empty)) or is_empty

        evidence = raw.get("source_evidence")
        if isinstance(evidence, str):
            evidence = evidence.strip() or None

        # Never report confidence for a missing field
        conf = None
        if not missing and raw.get("confidence") is not None:
            try:
                conf = max(0.0, min(1.0, float(raw.get("confidence"))))
            except (TypeError, ValueError):
                conf = None

        # A field with no supporting evidence must not appear fully confident
        if not missing and not evidence and conf is not None and conf > 0.75:
            conf = 0.70

        return ExtractedField(
            value=None if is_empty else val,
            confidence=conf,
            source_evidence=evidence,
            missing=missing,
            requires_verification=missing or (evidence is None) or (conf is not None and conf < 0.75),
        )
    if raw is None:
        return ExtractedField(value=None, confidence=None, missing=True, requires_verification=True)
    return ExtractedField(value=raw, confidence=None, missing=False, requires_verification=True)


def _to_float(val: Any) -> Optional[float]:
    if val is None or val == "":
        return None
    try:
        return float(val)
    except (TypeError, ValueError):
        return None


def parse_ai_response(raw_json: Dict[str, Any]) -> ExtractedInvoiceData:
    if not isinstance(raw_json, dict):
        raise AIExtractionError("AI response is not a JSON object.")

    field_names = [
        "vendor_name",
        "vendor_address",
        "vendor_contact",
        "invoice_number",
        "invoice_date",
        "due_date",
        "po_number",
        "currency",
        "subtotal",
        "tax_amount",
        "discount",
        "total_amount",
        "amount_due",
        "payment_terms",
        "bank_details",
        "other_references",
    ]
    kwargs: Dict[str, Any] = {}
    for name in field_names:
        kwargs[name] = _coerce_field(raw_json.get(name))

    for num_field in ("subtotal", "tax_amount", "discount", "total_amount", "amount_due"):
        f: ExtractedField = kwargs[num_field]
        if f.value is not None:
            parsed = _to_float(f.value)
            if parsed is None:
                f.value = None
                f.confidence = None
                f.missing = True
                f.requires_verification = True
            else:
                f.value = parsed

    items = []
    raw_items = raw_json.get("line_items") or []
    if isinstance(raw_items, list):
        for item in raw_items:
            if not isinstance(item, dict):
                continue
            conf = item.get("confidence")
            if conf is not None:
                try:
                    conf = max(0.0, min(1.0, float(conf)))
                except (TypeError, ValueError):
                    conf = None
            items.append(
                LineItem(
                    id=uuid.uuid4().hex[:8],
                    description=item.get("description"),
                    quantity=_to_float(item.get("quantity")),
                    unit_price=_to_float(item.get("unit_price")),
                    tax_rate=_to_float(item.get("tax_rate")),
                    line_total=_to_float(item.get("line_total")),
                    confidence=conf,
                    source_evidence=item.get("source_evidence"),
                    requires_verification=(conf is not None and conf < 0.75) or not item.get("source_evidence"),
                )
            )
    kwargs["line_items"] = items
    return ExtractedInvoiceData(**kwargs)


async def extract_invoice_with_ai(
    raw_text: str,
    settings: Settings,
) -> ExtractedInvoiceData:
    if not settings.gemini_api_key:
        raise AIExtractionError(
            "Google Gemini API key (GEMINI_API_KEY) is not configured. "
            "Please set GEMINI_API_KEY in your .env file and retry."
        )

    client = genai.Client(api_key=settings.gemini_api_key)
    prompt = f"Extract structured invoice data from this text:\n\n{raw_text[:12000]}"

    try:
        response = await asyncio.wait_for(
            client.aio.models.generate_content(
                model=settings.gemini_model,
                contents=prompt,
                config=types.GenerateContentConfig(
                    system_instruction=SYSTEM_PROMPT,
                    temperature=0.0,
                    response_mime_type="application/json",
                ),
            ),
            timeout=settings.gemini_timeout_seconds,
        )
    except asyncio.TimeoutError as exc:
        raise AIExtractionError(
            f"Gemini API timed out after {settings.gemini_timeout_seconds}s. Please retry."
        ) from exc
    except APIError as exc:
        code = exc.code or 0
        if code == 429:
            raise AIExtractionError(
                "Gemini API rate limit or quota exceeded (429). Please wait a moment and retry."
            ) from exc
        raise AIExtractionError(
            f"Gemini API error ({code or 'unknown'}): {exc.message}. Please check your GEMINI_API_KEY and GEMINI_MODEL."
        ) from exc
    except Exception as exc:
        raise AIExtractionError(
            f"Unable to reach Gemini API: {exc}. Please check your connection and retry."
        ) from exc

    try:
        content = (response.text or "").strip()
        if content.startswith("```"):
            content = content.split("\n", 1)[-1]
            if content.endswith("```"):
                content = content[:-3]
        parsed_json = json.loads(content)
    except (json.JSONDecodeError, TypeError, ValueError) as exc:
        raise AIExtractionError(
            f"Gemini returned an invalid JSON format: {exc}"
        ) from exc

    if not isinstance(parsed_json, dict):
        raise AIExtractionError("Gemini response is not a JSON object.")

    is_invoice = parsed_json.get("is_supplier_invoice", True)
    if is_invoice is False:
        doc_type = str(parsed_json.get("document_type") or "Non-invoice document")
        reason = str(parsed_json.get("classification_reason") or "No supplier invoice structure detected.")
        raise NonInvoiceDocumentError(doc_type, reason)

    return parse_ai_response(parsed_json)


_health_cache: Tuple[float, Dict[str, Any]] | None = None


def check_gemini_health(settings: Settings) -> Dict[str, Any]:
    """
    Checks Gemini configuration and reachability (cached for 60s) without exposing credentials.
    Returns {configured, reachable, status_label, error_detail}.
    """
    global _health_cache
    if not settings.gemini_api_key:
        return {
            "configured": False,
            "reachable": False,
            "status_label": "not_configured",
            "error_detail": "GEMINI_API_KEY is not set in backend .env.",
        }

    now = time.time()
    if _health_cache and (now - _health_cache[0]) < 60:
        return _health_cache[1]

    try:
        client = genai.Client(api_key=settings.gemini_api_key)
        client.models.get(model=settings.gemini_model)
        result = {
            "configured": True,
            "reachable": True,
            "status_label": "reachable",
            "error_detail": None,
        }
    except APIError as exc:
        label = "quota_exceeded" if exc.code == 429 else "provider_error"
        result = {
            "configured": True,
            "reachable": False,
            "status_label": label,
            "error_detail": f"Gemini API returned {exc.code}: {exc.message}",
        }
    except Exception as exc:
        result = {
            "configured": True,
            "reachable": False,
            "status_label": "unreachable",
            "error_detail": f"Unable to reach Gemini API: {exc}",
        }

    _health_cache = (now, result)
    return result
