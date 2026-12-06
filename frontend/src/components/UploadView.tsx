import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Loader2,
  RefreshCw,
  UploadCloud,
} from 'lucide-react';
import { uploadInvoice } from '../api';
import type { InvoiceRecord } from '../types';

interface Props {
  maxSizeMb: number;
  onUploadSuccess: (record: InvoiceRecord) => void;
}

const ALLOWED_EXTS = ['.pdf', '.png', '.jpg', '.jpeg'];

export const UploadView: React.FC<Props> = ({ maxSizeMb, onUploadSuccess }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progressStep, setProgressStep] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [uploadedRecord, setUploadedRecord] = useState<InvoiceRecord | null>(null);

  const validateFile = (file: File): string | null => {
    const ext = '.' + (file.name.split('.').pop()?.toLowerCase() || '');
    if (!ALLOWED_EXTS.includes(ext)) {
      return `Unsupported file format "${ext}". Please upload a PDF, PNG, JPG, or JPEG file.`;
    }
    if (file.size === 0) {
      return 'The selected file is empty (0 bytes).';
    }
    if (file.size > maxSizeMb * 1024 * 1024) {
      return `File size exceeds the ${maxSizeMb} MB limit.`;
    }
    return null;
  };

  const handleFileSelect = (file: File) => {
    setError(null);
    setUploadedRecord(null);
    const err = validateFile(file);
    if (err) {
      setError(err);
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
  };

  const handleUpload = async () => {
    if (!selectedFile) return;
    setUploading(true);
    setError(null);
    setProgressStep('Uploading document and extracting text / running OCR...');
    try {
      const record = await uploadInvoice(selectedFile);
      setUploadedRecord(record);
      setProgressStep('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
      setProgressStep('');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <h2 className="text-base font-semibold text-slate-900">Upload Supplier Invoice</h2>
        <p className="mt-1 text-sm text-slate-500">
          Supported formats: PDF, PNG, JPG, JPEG (max {maxSizeMb} MB). Documents are processed
          through text/OCR extraction, AI structuring, deterministic validation, and duplicate
          detection.
        </p>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const file = e.dataTransfer.files?.[0];
            if (file) handleFileSelect(file);
          }}
          onClick={() => inputRef.current?.click()}
          className={`mt-5 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-12 text-center transition ${
            dragActive
              ? 'border-indigo-500 bg-indigo-50/50'
              : 'border-slate-300 bg-slate-50/50 hover:border-slate-400'
          }`}
        >
          <UploadCloud className="h-10 w-10 text-slate-400" />
          <p className="mt-3 text-sm font-medium text-slate-700">
            Drag and drop an invoice here, or <span className="text-indigo-600">browse</span>
          </p>
          <p className="mt-1 text-xs text-slate-500">PDF, PNG, JPG, or JPEG up to {maxSizeMb} MB</p>
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFileSelect(file);
            }}
          />
        </div>

        {selectedFile && (
          <div className="mt-4 flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
            <div className="flex items-center gap-3">
              <FileText className="h-5 w-5 text-indigo-600" />
              <div>
                <p className="text-sm font-medium text-slate-900">{selectedFile.name}</p>
                <p className="text-xs text-slate-500">
                  {(selectedFile.size / 1024).toFixed(1)} KB
                </p>
              </div>
            </div>
            <button
              onClick={handleUpload}
              disabled={uploading}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
            >
              {uploading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Processing...
                </>
              ) : (
                'Process Invoice'
              )}
            </button>
          </div>
        )}

        {uploading && progressStep && (
          <div className="mt-4 flex items-center gap-2 rounded-lg bg-indigo-50 px-4 py-3 text-sm text-indigo-700">
            <Loader2 className="h-4 w-4 animate-spin shrink-0" />
            <span>{progressStep}</span>
          </div>
        )}

        {error && (
          <div className="mt-4 flex items-start justify-between gap-3 rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700 ring-1 ring-rose-200">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
            {selectedFile && !uploading && (
              <button
                onClick={handleUpload}
                className="inline-flex shrink-0 items-center gap-1 rounded-md bg-white px-2.5 py-1 text-xs font-medium text-rose-700 ring-1 ring-rose-300 hover:bg-rose-50"
              >
                <RefreshCw className="h-3 w-3" />
                Retry
              </button>
            )}
          </div>
        )}

        {uploadedRecord && (
          <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-600 shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-emerald-900">
                    Invoice processed — Status: {uploadedRecord.status}
                  </p>
                  {uploadedRecord.extraction_error ? (
                    <p className="mt-1 text-xs text-rose-700">{uploadedRecord.extraction_error}</p>
                  ) : (
                    <p className="mt-1 text-xs text-emerald-700">
                      Method: {uploadedRecord.extraction_method.toUpperCase()} ·{' '}
                      {uploadedRecord.validation_issues.length} validation issue(s) ·{' '}
                      {uploadedRecord.duplicate_matches.length} duplicate match(es)
                    </p>
                  )}
                </div>
              </div>
              <button
                onClick={() => onUploadSuccess(uploadedRecord)}
                className="shrink-0 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
              >
                Open Details
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
