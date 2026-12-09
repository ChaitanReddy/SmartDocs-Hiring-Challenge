# The Invoice That Almost Got Paid – SmartDocs

## The problem, in my words

A city council's accounts team receives hundreds of supplier invoices every week, some as digital PDFs and others as scanned documents. Checking and entering all this information manually takes time and can lead to mistakes, including duplicate payments.

SmartDocs aims to make this process easier by automatically extracting invoice details and checking them for errors. It verifies important information such as dates, amounts and missing fields, identifies possible duplicate invoices, and highlights anything that needs attention. Instead of relying entirely on AI, it also includes a human review process so accounts staff can check and confirm the information before an invoice moves forward for payment.

## Questions I asked (and the answers), and questions I'd still ask

1. What formats do you currently receive supplier invoices in, and do they follow a standard layout or vary between suppliers?

2. Should invoices be matched against existing purchase orders before they can proceed for approval?

3. Is there an existing supplier database that can be used to verify vendor details?

4. What criteria should the application use to identify duplicate invoices, especially when invoice numbers are missing or formatted differently?

5. What types of errors or issues should prevent an invoice from being marked as verified, and which ones can be resolved through manual review?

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

I used Google Antigravity as my AI-assisted development tool to plan, build and refine the application. I used the Gemini API for extracting structured information from supplier invoices. Antigravity helped with code generation, debugging and UI improvements. I verified the results using multiple sample invoices, including documents with missing fields, incorrect calculations, duplicate invoices and scanned content. I checked the extracted information against the original documents and tested the validation logic for financial calculations, dates and duplicate detection. I also reviewed the generated code and tested the application's functionality to ensure the expected results.

## What I'd do next with more time

Implement a feature that highlights the exact portion of the original invoice from which each extracted field was taken, making it easier for reviewers to verify the information.

Further refine the user interface to make it more polished, visually appealing and user-friendly.

Improve the invoice review experience so that accounts staff can review extracted information and identify issues more easily.

Expand testing with more invoice formats and complex real-world scenarios to improve reliability.

## Demo

https://drive.google.com/file/d/1BPYVQla0v0gEUa14LcuwUK1EYf64Pluj/view?usp=sharing
