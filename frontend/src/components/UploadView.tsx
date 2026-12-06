import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  FileWarning,
  Loader2,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { uploadInvoice } from '../api';
import type { InvoiceRecord } from '../types';

interface Props {
  maxSizeMb: number;
  onUploadSuccess: (record: InvoiceRecord) => void;
}

const ALLOWED_EXTS = ['.pdf', '.png', '.jpg', '.jpeg'];

interface QueueItem {
  id: string;
  file: File;
  status: 'pending' | 'processing' | 'done' | 'error';
  record?: InvoiceRecord;
  error?: string;
}

export const UploadView: React.FC<Props> = ({ maxSizeMb, onUploadSuccess }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [processingAll, setProcessingAll] = useState(false);

  const validateFile = (file: File): string | null => {
    const ext = '.' + (file.name.split('.').pop()?.toLowerCase() || '');
    if (!ALLOWED_EXTS.includes(ext)) {
      return `Unsupported format "${ext}". Allowed: PDF, PNG, JPG, JPEG.`;
    }
    if (file.size === 0) {
      return 'File is empty (0 bytes).';
    }
    if (file.size > maxSizeMb * 1024 * 1024) {
      return `Exceeds ${maxSizeMb} MB limit.`;
    }
    return null;
  };

  const addFiles = (files: FileList | File[]) => {
    const incoming: QueueItem[] = Array.from(files).map((file, idx) => {
      const err = validateFile(file);
      return {
        id: `${Date.now()}_${idx}_${file.name}`,
        file,
        status: err ? 'error' : 'pending',
        error: err || undefined,
      };
    });
    setQueue((prev) => [...prev, ...incoming]);
  };

  const handleProcessQueue = async () => {
    setProcessingAll(true);
    for (const item of queue) {
      if (item.status !== 'pending') continue;
      setQueue((prev) =>
        prev.map((q) => (q.id === item.id ? { ...q, status: 'processing' } : q))
      );
      try {
        const record = await uploadInvoice(item.file);
        setQueue((prev) =>
          prev.map((q) => (q.id === item.id ? { ...q, status: 'done', record } : q))
        );
      } catch (err) {
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? { ...q, status: 'error', error: err instanceof Error ? err.message : 'Upload failed.' }
              : q
          )
        );
      }
    }
    setProcessingAll(false);
  };

  const pendingCount = queue.filter((q) => q.status === 'pending').length;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <h2 className="text-base font-semibold text-slate-900">Upload Supplier Invoices</h2>
        <p className="mt-1 text-sm text-slate-500">
          Supported formats: PDF, PNG, JPG, JPEG (max {maxSizeMb} MB per file). You can select one
          or multiple files; each document is processed sequentially through text/OCR extraction,
          Gemini classification &amp; structuring, deterministic validation, and duplicate detection.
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
            if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
          }}
          onClick={() => inputRef.current?.click()}
          className={`mt-5 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition ${
            dragActive
              ? 'border-indigo-500 bg-indigo-50/50'
              : 'border-slate-300 bg-slate-50/50 hover:border-slate-400'
          }`}
        >
          <UploadCloud className="h-10 w-10 text-slate-400" />
          <p className="mt-3 text-sm font-medium text-slate-700">
            Drag and drop invoices here, or <span className="text-indigo-600">browse files</span>
          </p>
          <p className="mt-1 text-xs text-slate-500">
            PDF, PNG, JPG, or JPEG · Up to {maxSizeMb} MB each
          </p>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".pdf,.png,.jpg,.jpeg"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) addFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>

        {queue.length > 0 && (
          <div className="mt-5 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-600">
                Selected Files ({queue.length})
              </p>
              <div className="flex items-center gap-2">
                {!processingAll && (
                  <button
                    onClick={() => setQueue([])}
                    className="text-xs text-slate-500 hover:text-slate-800"
                  >
                    Clear List
                  </button>
                )}
                <button
                  onClick={handleProcessQueue}
                  disabled={processingAll || pendingCount === 0}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
                >
                  {processingAll ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Processing...
                    </>
                  ) : (
                    `Process ${pendingCount} File${pendingCount === 1 ? '' : 's'}`
                  )}
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
              {queue.map((item) => {
                const isNotInvoice = item.record?.processing_outcome === 'not_an_invoice';
                const hasExtError =
                  item.status === 'error' ||
                  item.record?.status === 'Extraction Error';
                return (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <FileText className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" />
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-900">{item.file.name}</p>
                        <p className="text-xs text-slate-500">
                          {(item.file.size / 1024).toFixed(1)} KB
                          {item.record &&
                            ` · ${item.record.extraction_method.toUpperCase()} · ${item.record.status}`}
                        </p>
                        {item.error && (
                          <p className="mt-1 flex items-center gap-1 text-xs text-rose-700">
                            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                            {item.error}
                          </p>
                        )}
                        {item.record?.extraction_error && (
                          <p className="mt-1 flex items-center gap-1 text-xs text-rose-700">
                            <FileWarning className="h-3.5 w-3.5 shrink-0" />
                            {item.record.extraction_error}
                          </p>
                        )}
                        {item.record && !item.record.extraction_error && (
                          <p className="mt-1 flex items-center gap-1 text-xs text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            {item.record.validation_issues.length} validation finding(s) ·{' '}
                            {item.record.duplicate_matches.length} duplicate match(es)
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {item.status === 'processing' && (
                        <span className="inline-flex items-center gap-1.5 text-xs text-indigo-700">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Extracting...
                        </span>
                      )}
                      {item.record && (
                        <button
                          onClick={() => onUploadSuccess(item.record!)}
                          className={`rounded-lg px-3 py-1.5 text-xs font-medium text-white ${
                            isNotInvoice || hasExtError
                              ? 'bg-rose-700 hover:bg-rose-800'
                              : 'bg-indigo-600 hover:bg-indigo-700'
                          }`}
                        >
                          View Details
                        </button>
                      )}
                      {item.status === 'pending' && !processingAll && (
                        <button
                          onClick={() =>
                            setQueue((prev) => prev.filter((q) => q.id !== item.id))
                          }
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                          title="Remove"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
