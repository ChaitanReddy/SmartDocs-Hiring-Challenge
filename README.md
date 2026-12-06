# The Invoice That Almost Got Paid – SmartDocs

## The problem, in my words

A city council's accounts team receives hundreds of supplier invoices every week in both digital PDF and scanned image formats. Manual data entry into the payment system is slow and error-prone, and recently resulted in an invoice being paid twice.

SmartDocs addresses this by providing an end-to-end invoice extraction and verification web application. Instead of blindly trusting AI output, SmartDocs pairs structured LLM extraction with deterministic financial/date validation, duplicate invoice detection, and a human-in-the-loop verification workflow so accounts clerks can catch missing fields, math discrepancies, and duplicate bills before any payment is made.

## Questions I asked (and the answers), and questions I'd still ask

*No prior Q&A session was conducted with the hiring team; no responses are invented.*

Questions I would still ask the council's accounts team:
1. Which accounting/ERP system will SmartDocs eventually export verified invoices to?
2. Should credit notes or partial payments be supported in the duplicate-detection rules?
3. What is the council's retention policy for uploaded supplier invoice documents?
4. Do different departments require role-based approval thresholds?

## Assumptions I made

- **Supported formats (Confirmed):** PDF, PNG, JPG, and JPEG up to 10 MB (`MAX_UPLOAD_SIZE_MB`).
- **Required fields (Assumed):** `vendor_name`, `invoice_number`, `invoice_date`, `total_amount`, and `currency` are required; missing any of these flags the invoice as `Needs Attention`.
- **Duplicate detection (Assumed):** Normalized vendor name + normalized invoice number = `Exact Duplicate`. Same vendor + same total amount + same invoice date (or substring invoice number) = `Potential Duplicate`.
- **Validation rules (Assumed):** Financial checks allow a ±0.02 rounding tolerance for `subtotal + tax - discount = total`, `quantity * unit_price = line_total`, and `sum(line_items) = subtotal`.
- **Human verification (Confirmed):** `Verified` means reviewed within SmartDocs only; it does **not** authorize or execute an actual payment.
- **Data storage (Assumed):** SQLite via a repository abstraction (`InvoiceRepository`) for local development, swappable for PostgreSQL in production.
- **AI service usage (Assumed):** Uses the official Google GenAI SDK (`google-genai`) with `GEMINI_API_KEY` and `GEMINI_MODEL` (default `gemini-3.5-flash-lite`). If unconfigured or unavailable, the app returns a clear error with a Retry button rather than fabricating results.

## What I built and how to run it

### Features
- **Dashboard:** Clickable KPI cards (total uploads, awaiting review, verified, exact & potential duplicates, processing/doc failures, total value excluding/including duplicates), Recharts status distribution & activity charts, Invoices Requiring Attention queue, and recent uploads.
- **Upload & Processing Pipeline:** Multi-file drag-and-drop upload queue, file type/size/magic-byte validation, local PDF text extraction (PyMuPDF) with OCR fallback, Gemini document classification (rejecting non-invoices such as CVs) & structured extraction, deterministic validation, and duplicate detection.
- **Invoice Management & Review Queue:** Search by vendor/invoice/filename, filter by status and duplicate state, sort by date/amount, separate Extraction Confidence, Validation Status, and Review Status columns, pagination, and delete with confirmation.
- **Invoice Details, Verification & Audit Trail:** Sticky zoomable/scrollable document preview (with multi-page PDF navigation and raw text toggle), editable extracted fields with `Edited`/`Missing` badges, confidence & source evidence, `Passed`/`Warning`/`Failed`/`Not Checkable` validation checks, duplicate comparison & resolution with explanation, verification safeguards, and a chronological Audit Trail timeline.

> **Prototype Disclaimer:** SmartDocs is a prototype application for demonstration purposes. It does **not** execute payments, connect to a live ERP, or replace an authorized financial approval process. Marking an invoice as `Verified` confirms data accuracy within SmartDocs only.

### Technology Stack
- **Frontend:** React, TypeScript, Tailwind CSS v4, Lucide React, Recharts, Vite
- **Backend:** Python 3.13, FastAPI, Pydantic v2, Google GenAI SDK (`google-genai`), PyMuPDF (`fitz`), Pillow, `pytesseract`, SQLite

### Folder Structure
```
SmartDocs Challenge/
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── config.py
│   │   ├── database.py
│   │   ├── models.py
│   │   ├── routes.py
│   │   └── services/
│   │       ├── ai_extractor.py
│   │       ├── document_extractor.py
│   │       ├── duplicate_detector.py
│   │       ├── upload_handler.py
│   │       └── validation_engine.py
│   ├── tests/
│   │   └── test_validation_and_duplicates.py
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── api.ts
│   │   ├── types.ts
│   │   ├── App.tsx
│   │   └── components/
│   ├── package.json
│   └── vercel.json
├── sample_invoices/
│   └── generate_samples.py
├── .env.example
├── .gitignore
├── render.yaml
├── VERIFICATION_LOG.md
└── README.md
```

### Obtaining a Free Google Gemini API Key

1. Visit [Google AI Studio](https://aistudio.google.com/apikey).
2. Sign in with your Google account and click **Create API key**.
3. Copy the generated key (keep it private; never commit it or expose it in frontend code).

### Local Setup & Run Instructions

1. **Configure environment variables:**
   Copy `.env.example` to `.env` and set `GEMINI_API_KEY` (and optionally `GEMINI_MODEL`, default `gemini-3.5-flash-lite`):
   ```powershell
   copy .env.example .env
   ```

2. **Start the Backend:**
   ```powershell
   cd backend
   .venv\Scripts\uvicorn app.main:app --reload --port 8000
   ```

3. **Start the Frontend:**
   ```powershell
   cd frontend
   npm run dev
   ```
   Open `http://localhost:5173` in your browser.

4. **Run Automated Tests:**
   ```powershell
   cd backend
   .venv\Scripts\python -m pytest -v
   ```

### Deployment (Free Hosting)
- **Backend (Render):** Use `render.yaml` (Python web service, rootDir `backend`, start command `uvicorn app.main:app --host 0.0.0.0 --port $PORT`). Set `GEMINI_API_KEY` and `CORS_ORIGINS` in Render dashboard.
- **Frontend (Vercel):** Deploy `frontend/` with `vercel.json` and set `VITE_API_BASE_URL` to your Render backend URL + `/api`.

## How I checked it works

- Executed `backend/.venv/Scripts/python -m pytest -v`: **9/9 tests passed** using an isolated temporary SQLite database, covering valid invoices, missing required fields (verifying no 100% confidence), financial mismatches, invalid date order, hyphenated month-name dates, exact & potential duplicates, verification safeguards (blocking unresolved exact duplicates and missing-field dismissal), edit revalidation, and audit trail logging.
- Executed `npm run build` in `frontend/`: **TypeScript (`tsc -b`) and Vite production build succeeded with 0 errors**.
- Generated 5 synthetic test invoices in `sample_invoices/` via `sample_invoices/generate_samples.py`.
- See [VERIFICATION_LOG.md](file:///c:/Users/Chaitan/Desktop/SmartDocs%20Challenge/VERIFICATION_LOG.md) for the full verification table.

## How I used AI tools

AI coding assistance was used to scaffold the FastAPI routes, Pydantic schemas, React components, and synthetic invoice generator. All validation rules, duplicate-detection logic, security checks, and build/test runs were verified by executing `pytest` and `npm run build` locally.

## What I'd do next with more time

- Bundle a pure-Python or containerized Tesseract/OCR service for scanned PDFs on Windows without requiring system Tesseract installation.
- Add user authentication and role-based access control (Clerk vs. Finance Approver).
- Support batch/multi-file invoice uploads and CSV/JSON export to council ERP systems.
- Migrate SQLite to PostgreSQL for multi-user production concurrency.

## Demo

*Placeholder for 3–5 minute demonstration video.*
