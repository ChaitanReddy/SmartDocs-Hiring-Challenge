from __future__ import annotations

import json
import sqlite3
from abc import ABC, abstractmethod
from pathlib import Path
from typing import List, Optional

from .models import InvoiceRecord


class InvoiceRepository(ABC):
    @abstractmethod
    def init_db(self) -> None:
        ...

    @abstractmethod
    def save(self, record: InvoiceRecord) -> InvoiceRecord:
        ...

    @abstractmethod
    def get_by_id(self, invoice_id: str) -> Optional[InvoiceRecord]:
        ...

    @abstractmethod
    def list_all(self) -> List[InvoiceRecord]:
        ...

    @abstractmethod
    def delete(self, invoice_id: str) -> bool:
        ...


class SQLiteInvoiceRepository(InvoiceRepository):
    def __init__(self, db_path: str = "./smartdocs.db") -> None:
        if db_path.startswith("sqlite:///"):
            db_path = db_path.replace("sqlite:///", "", 1)
        self.db_path = db_path
        Path(self.db_path).parent.mkdir(parents=True, exist_ok=True)

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def init_db(self) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS invoices (
                    id TEXT PRIMARY KEY,
                    status TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    payload TEXT NOT NULL
                )
                """
            )
            conn.commit()

    def save(self, record: InvoiceRecord) -> InvoiceRecord:
        payload = record.model_dump_json()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO invoices (id, status, created_at, updated_at, payload)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    status = excluded.status,
                    updated_at = excluded.updated_at,
                    payload = excluded.payload
                """,
                (
                    record.id,
                    record.status.value,
                    record.created_at.isoformat(),
                    record.updated_at.isoformat(),
                    payload,
                ),
            )
            conn.commit()
        return record

    def get_by_id(self, invoice_id: str) -> Optional[InvoiceRecord]:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT payload FROM invoices WHERE id = ?", (invoice_id,)
            ).fetchone()
        if not row:
            return None
        return InvoiceRecord.model_validate_json(row["payload"])

    def list_all(self) -> List[InvoiceRecord]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT payload FROM invoices ORDER BY created_at DESC"
            ).fetchall()
        return [InvoiceRecord.model_validate_json(r["payload"]) for r in rows]

    def delete(self, invoice_id: str) -> bool:
        with self._connect() as conn:
            cur = conn.execute("DELETE FROM invoices WHERE id = ?", (invoice_id,))
            conn.commit()
            return cur.rowcount > 0
