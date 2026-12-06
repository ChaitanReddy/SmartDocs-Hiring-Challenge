# SmartDocs Verification Log

| Test Scenario | Document / Input | Expected Result | Actual Result | How Checked | Outcome |
|---|---|---|---|---|---|
| Automated: Valid Invoice | Synthetic `ExtractedInvoiceData` | 0 validation issues, status `Ready for Review` | 0 issues, `Ready for Review` | `pytest -v` (`test_valid_invoice_passes_validation`) | **PASS** |
| Automated: Missing Required Fields | Missing `invoice_number` & `due_date` | Flagged `missing_invoice_number`, status `Needs Attention` | Flagged `missing_invoice_number`, `Needs Attention` | `pytest -v` (`test_missing_required_fields_flagged`) | **PASS** |
| Automated: Financial Mismatch | `850 + 85 != 1050` | Flagged `total_mismatch` and `line_items_subtotal_mismatch` | Both issues flagged, `Needs Attention` | `pytest -v` (`test_financial_mismatch_flagged`) | **PASS** |
| Automated: Invalid Date Order | `due_date < invoice_date` | Flagged `due_before_invoice_date` | `due_before_invoice_date` flagged | `pytest -v` (`test_due_date_before_invoice_date_flagged`) | **PASS** |
| Automated: Exact Duplicate | Normalized vendor + invoice # match | `DuplicateType.EXACT` with matched ID | `DuplicateType.EXACT` returned | `pytest -v` (`test_exact_duplicate_detected`) | **PASS** |
| Automated: Potential Duplicate | Same vendor, date, total; different invoice # | `DuplicateType.POTENTIAL` | `DuplicateType.POTENTIAL` returned | `pytest -v` (`test_potential_duplicate_detected_when_invoice_number_differs`) | **PASS** |
| Frontend Build & Type Check | React + TypeScript + Vite | Zero TypeScript or bundler errors | `tsc -b && vite build` exited 0 | `npm run build` | **PASS** |
| Synthetic Test Invoices | `sample_invoices/generate_samples.py` | 5 synthetic invoices generated (PDFs + PNG) | All 5 files created in `sample_invoices/` | `python sample_invoices/generate_samples.py` | **PASS** |
| Live E2E: Normal Invoice | `test1_normal_invoice.pdf` via Gemini (`gemini-3.5-flash-lite`) | Extracted fields, 0 issues, `Ready for Review` | `CivicRoad Maintenance Ltd`, `INV-2026-1001`, `1650.0`, `Ready for Review` | `TestClient(app)` `/api/invoices/upload` | **PASS** |
| Live E2E: Missing Info | `test3_missing_info.pdf` via Gemini | Flagged `missing_invoice_number`, `Needs Attention` | `MetroClean Janitorial Co.`, `inv#: None`, `missing_invoice_number`, `Needs Attention` | `TestClient(app)` `/api/invoices/upload` | **PASS** |
| Live E2E: Transient 503 Handling | `test4_financial_mismatch.pdf` (Gemini 503) | Graceful `Extraction Error` without fabricated data | Caught `503` high-demand error, set `Extraction Error` | `TestClient(app)` `/api/invoices/upload` | **PASS** |
| Automated: Verification Safeguards & Audit Trail | Isolated DB (`tmp_path`) via `TestClient` | Block unresolved exact duplicate & non-invoice; allow after resolution; log audit | All assertions passed (`400` blocked -> `200` resolved & verified) | `pytest -v` (`test_verification_safeguards_and_audit_trail_isolated_db`) | **PASS** |
| Automated: Missing Field Safeguard & Edit Revalidation | Isolated DB (`tmp_path`) via `TestClient` | Block dismissing missing required field (`400`); edit & save -> `Ready for Review` | All assertions passed | `pytest -v` (`test_missing_field_cannot_be_dismissed_and_edit_revalidates`) | **PASS** |
| Existing DB Backward Compatibility | `backend/smartdocs.db` (5 existing records) | All 5 records load cleanly with new schema | Loaded 5 records with 0 errors | `SQLiteInvoiceRepository.list_all()` | **PASS** |
