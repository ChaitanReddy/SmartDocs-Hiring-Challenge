from __future__ import annotations

import uuid
from pathlib import Path
from typing import Tuple

from fastapi import HTTPException, UploadFile, status

ALLOWED_EXTENSIONS = {".pdf", ".png", ".jpg", ".jpeg"}
ALLOWED_MIME_TYPES = {
    "application/pdf",
    "image/png",
    "image/jpeg",
    "image/jpg",
}


def _validate_magic_bytes(content: bytes, ext: str) -> bool:
    if len(content) == 0:
        return False
    if ext == ".pdf":
        return content[:5] == b"%PDF-"
    if ext == ".png":
        return content[:8] == b"\x89PNG\r\n\x1a\n"
    if ext in {".jpg", ".jpeg"}:
        return content[:3] == b"\xff\xd8\xff"
    return False


async def validate_and_save_upload(
    file: UploadFile,
    upload_dir: Path,
    max_bytes: int,
) -> Tuple[str, str, int, str]:
    """
    Validates uploaded file extension, size, and magic bytes.
    Saves with a safe server-generated filename.
    Returns (stored_filename, safe_original_filename, file_size, mime_type).
    """
    if not file.filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No filename provided.",
        )

    original_name = Path(file.filename).name
    ext = Path(original_name).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file format '{ext}'. Allowed formats: PDF, PNG, JPG, JPEG.",
        )

    content = await file.read()
    file_size = len(content)

    if file_size == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The uploaded file is empty.",
        )

    if file_size > max_bytes:
        max_mb = max_bytes // (1024 * 1024)
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds maximum allowed size of {max_mb} MB.",
        )

    if not _validate_magic_bytes(content, ext):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"File content does not match the '{ext}' format or the file is corrupted.",
        )

    stored_filename = f"{uuid.uuid4().hex}{ext}"
    dest_path = (upload_dir / stored_filename).resolve()
    if not str(dest_path).startswith(str(upload_dir.resolve())):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid file path.",
        )

    dest_path.write_bytes(content)

    mime_type = file.content_type or (
        "application/pdf" if ext == ".pdf" else f"image/{ext.lstrip('.')}"
    )
    return stored_filename, original_name, file_size, mime_type
