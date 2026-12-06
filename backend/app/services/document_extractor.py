from __future__ import annotations

import io
from pathlib import Path
from typing import Optional, Tuple

import fitz  # PyMuPDF
from PIL import Image

_rapid_ocr_instance = None


def _get_rapid_ocr():
    global _rapid_ocr_instance
    if _rapid_ocr_instance is None:
        from rapidocr_onnxruntime import RapidOCR
        _rapid_ocr_instance = RapidOCR()
    return _rapid_ocr_instance


def _run_ocr_on_image(image: Image.Image) -> Tuple[str, float]:
    """
    Runs OCR on a PIL Image using RapidOCR (pure Python ONNX) with
    optional pytesseract fallback. Returns (text, average_confidence).
    """
    try:
        import numpy as np
        ocr = _get_rapid_ocr()
        img_rgb = image.convert("RGB")
        result, _ = ocr(np.array(img_rgb))
        if not result:
            return "", 0.0
        lines = []
        confidences = []
        for item in result:
            # item = [box, text, confidence]
            if len(item) >= 3:
                lines.append(str(item[1]))
                confidences.append(float(item[2]))
        avg_conf = sum(confidences) / len(confidences) if confidences else 0.0
        return "\n".join(lines), round(avg_conf, 3)
    except Exception:
        # Fallback to pytesseract if available
        try:
            import pytesseract
            text = pytesseract.image_to_string(image)
            return text.strip(), 0.75 if text.strip() else 0.0
        except Exception as exc:
            raise RuntimeError(f"OCR processing failed: {exc}") from exc


def extract_document_text(file_path: Path) -> Tuple[str, str, int, Optional[float]]:
    """
    Extracts text from a PDF or image file.
    Returns (extracted_text, extraction_method, page_count, ocr_confidence).
    extraction_method is 'pdf_text' or 'ocr'.
    """
    ext = file_path.suffix.lower()

    if ext == ".pdf":
        try:
            doc = fitz.open(str(file_path))
        except Exception as exc:
            raise ValueError(f"Unable to open PDF file. It may be corrupted: {exc}") from exc

        try:
            page_count = len(doc)
            if page_count == 0:
                raise ValueError("The PDF document contains no pages.")

            text_parts = []
            for page in doc:
                text_parts.append(page.get_text("text"))
            combined_text = "\n".join(text_parts).strip()

            # If extractable text is substantial, use pdf_text
            if len(combined_text) >= 40:
                return combined_text, "pdf_text", page_count, None

            # Otherwise, treat as scanned PDF and run OCR on each page
            ocr_parts = []
            confs = []
            for page in doc:
                pix = page.get_pixmap(dpi=200)
                img = Image.open(io.BytesIO(pix.tobytes("png")))
                page_text, page_conf = _run_ocr_on_image(img)
                if page_text:
                    ocr_parts.append(page_text)
                    confs.append(page_conf)

            ocr_text = "\n".join(ocr_parts).strip()
            avg_conf = round(sum(confs) / len(confs), 3) if confs else 0.0
            if not ocr_text:
                raise ValueError("No readable text could be extracted from the scanned PDF.")
            return ocr_text, "ocr", page_count, avg_conf
        finally:
            doc.close()

    elif ext in {".png", ".jpg", ".jpeg"}:
        try:
            img = Image.open(file_path)
            img.verify()
            img = Image.open(file_path)
        except Exception as exc:
            raise ValueError(f"Unable to open image file. It may be corrupted: {exc}") from exc

        ocr_text, avg_conf = _run_ocr_on_image(img)
        if not ocr_text.strip():
            raise ValueError("No readable text could be extracted from the image.")
        return ocr_text.strip(), "ocr", 1, avg_conf

    else:
        raise ValueError(f"Unsupported file extension: {ext}")


def render_pdf_page_png(file_path: Path, page_number: int = 1) -> bytes:
    """Renders a 1-indexed PDF page to PNG bytes for frontend preview."""
    doc = fitz.open(str(file_path))
    try:
        if page_number < 1 or page_number > len(doc):
            raise ValueError(f"Page {page_number} out of range (1-{len(doc)}).")
        page = doc[page_number - 1]
        pix = page.get_pixmap(dpi=150)
        return pix.tobytes("png")
    finally:
        doc.close()
