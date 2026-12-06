import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileText,
  Info,
  RefreshCw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import {
  getInvoicePageUrl,
  resolveIssue,
  retryExtraction,
  updateInvoice,
  verifyInvoice,
} from '../api';
import type { ExtractedInvoiceData, InvoiceRecord } from '../types';
import { DuplicateBadge, StatusBadge } from './StatusBadge';

interface Props {
  invoice: InvoiceRecord;
  onBack: () => void;
  onUpdated: (updated: InvoiceRecord) => void;
  onViewInvoice: (id: string) => void;
}

export const InvoiceDetailView: React.FC<Props> = ({
  invoice,
  onBack,
  onUpdated,
  onViewInvoice,
}) => {
  const [page, setPage] = useState(1);
  const [formData, setFormData] = useState<ExtractedInvoiceData>(invoice.extracted_data);
  const [saving, setSaving] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyNote, setVerifyNote] = useState('');
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showRawText, setShowRawText] = useState(false);

  useEffect(() => {
    setFormData(invoice.extracted_data);
    setPage(1);
    setMessage(null);
  }, [invoice]);

  const updateField = (
    key: keyof Omit<ExtractedInvoiceData, 'line_items'>,
    val: string,
    isNumeric = false
  ) => {
    setFormData((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        value: val === '' ? null : isNumeric ? Number(val) : val,
        missing: val === '',
      },
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const updated = await updateInvoice(invoice.id, formData);
      onUpdated(updated);
      setMessage({ type: 'success', text: 'Changes saved and validation re-run.' });
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Save failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleRetry = async () => {
    setRetrying(true);
    setMessage(null);
    try {
      const updated = await retryExtraction(invoice.id);
      onUpdated(updated);
      setMessage({
        type: updated.extraction_error ? 'error' : 'success',
        text: updated.extraction_error || 'AI extraction succeeded on retry.',
      });
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Retry failed.' });
    } finally {
      setRetrying(false);
    }
  };

  const handleResolveIssue = async (issueId: string, resolved: boolean) => {
    try {
      const updated = await resolveIssue(invoice.id, issueId, resolved);
      onUpdated(updated);
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to update issue.' });
    }
  };

  const handleVerify = async () => {
    setVerifying(true);
    setMessage(null);
    try {
      const updated = await verifyInvoice(invoice.id, verifyNote);
      onUpdated(updated);
      setMessage({ type: 'success', text: 'Invoice marked as Verified.' });
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Verification failed.' });
    } finally {
      setVerifying(false);
    }
  };

  const renderField = (
    label: string,
    key: keyof Omit<ExtractedInvoiceData, 'line_items'>,
    isNumeric = false
  ) => {
    const field = formData[key];
    return (
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <label className="text-xs font-medium text-slate-600">{label}</label>
          {field.confidence !== null && (
            <span className="text-[11px] text-slate-400">
              {Math.round(field.confidence * 100)}% conf.
            </span>
          )}
        </div>
        <input
          type={isNumeric ? 'number' : 'text'}
          step={isNumeric ? '0.01' : undefined}
          value={field.value ?? ''}
          onChange={(e) => updateField(key, e.target.value, isNumeric)}
          placeholder="Missing"
          className={`w-full rounded-lg border px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none ${
            field.missing
              ? 'border-amber-300 bg-amber-50/40'
              : 'border-slate-300 bg-white'
          }`}
        />
        {field.source_evidence && (
          <p className="truncate text-[11px] text-slate-400" title={field.source_evidence}>
            Evidence: “{field.source_evidence}”
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold text-slate-900">
                {invoice.extracted_data.invoice_number.value || invoice.filename}
              </h2>
              <StatusBadge status={invoice.status} />
              <DuplicateBadge type={invoice.duplicate_status} />
            </div>
            <p className="text-xs text-slate-500">
              {invoice.filename} · Method: {invoice.extraction_method.toUpperCase()} · Overall
              Confidence: {Math.round(invoice.overall_confidence * 100)}%
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save & Revalidate'}
          </button>
        </div>
      </div>

      {message && (
        <div
          className={`rounded-lg px-4 py-3 text-sm ${
            message.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
              : 'bg-rose-50 text-rose-800 ring-1 ring-rose-200'
          }`}
        >
          {message.text}
        </div>
      )}

      {invoice.extraction_error && (
        <div className="flex items-center justify-between gap-4 rounded-xl bg-rose-50 p-4 text-sm text-rose-800 ring-1 ring-rose-200">
          <div>
            <p className="font-semibold">Extraction Error</p>
            <p className="mt-0.5 text-xs">{invoice.extraction_error}</p>
          </div>
          <button
            onClick={handleRetry}
            disabled={retrying}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${retrying ? 'animate-spin' : ''}`} />
            {retrying ? 'Retrying...' : 'Retry AI Extraction'}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Document Preview */}
        <div className="lg:col-span-5 space-y-3">
          <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-700">
                <FileText className="h-4 w-4 text-slate-400" />
                <span className="truncate max-w-[200px]">{invoice.filename}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowRawText(!showRawText)}
                  className="text-xs font-medium text-indigo-600 hover:underline"
                >
                  {showRawText ? 'Show Document' : 'Show Raw Text'}
                </button>
                {invoice.page_count > 1 && !showRawText && (
                  <div className="flex items-center gap-1 text-xs text-slate-600">
                    <button
                      disabled={page <= 1}
                      onClick={() => setPage((p) => p - 1)}
                      className="rounded p-1 hover:bg-slate-100 disabled:opacity-40"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span>
                      {page} / {invoice.page_count}
                    </span>
                    <button
                      disabled={page >= invoice.page_count}
                      onClick={() => setPage((p) => p + 1)}
                      className="rounded p-1 hover:bg-slate-100 disabled:opacity-40"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            {showRawText ? (
              <pre className="max-h-[680px] overflow-auto rounded-lg bg-slate-50 p-3 text-xs text-slate-700 whitespace-pre-wrap">
                {invoice.raw_text || 'No raw text extracted.'}
              </pre>
            ) : (
              <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                <img
                  src={getInvoicePageUrl(invoice.id, page)}
                  alt={`Invoice page ${page}`}
                  className="w-full object-contain"
                />
              </div>
            )}
          </div>
        </div>

        {/* Right: Structured Data, Validation, Duplicates, Verification */}
        <div className="lg:col-span-7 space-y-5">
          {/* Duplicate Matches */}
          {invoice.duplicate_matches.length > 0 && (
            <div className="rounded-xl bg-amber-50 p-4 ring-1 ring-amber-200">
              <div className="flex items-center gap-2 text-sm font-semibold text-amber-900">
                <Copy className="h-4 w-4" />
                Duplicate Detection Alert
              </div>
              <div className="mt-2 space-y-2">
                {invoice.duplicate_matches.map((m, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between rounded-lg bg-white p-3 text-xs ring-1 ring-amber-200"
                  >
                    <div>
                      <p className="font-medium text-slate-900">{m.reason}</p>
                      <p className="mt-0.5 text-slate-500">
                        Matched Invoice: {m.matched_invoice_number || 'N/A'} · Date:{' '}
                        {m.matched_invoice_date || 'N/A'} · Amount:{' '}
                        {m.matched_total_amount?.toFixed(2) ?? 'N/A'}
                      </p>
                    </div>
                    <button
                      onClick={() => onViewInvoice(m.matched_invoice_id)}
                      className="shrink-0 rounded bg-amber-100 px-2.5 py-1 font-medium text-amber-900 hover:bg-amber-200"
                    >
                      View Match
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Validation Issues */}
          <div className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">
              Validation Checks ({invoice.validation_issues.filter((i) => !i.resolved).length}{' '}
              unresolved)
            </h3>
            {invoice.validation_issues.length === 0 ? (
              <p className="mt-2 flex items-center gap-1.5 text-sm text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                All deterministic validation checks passed.
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {invoice.validation_issues.map((issue) => (
                  <div
                    key={issue.id}
                    className={`flex items-start justify-between gap-3 rounded-lg p-3 text-xs ring-1 ${
                      issue.resolved
                        ? 'bg-slate-50 text-slate-500 ring-slate-200'
                        : issue.severity === 'high'
                        ? 'bg-rose-50 text-rose-800 ring-rose-200'
                        : 'bg-amber-50 text-amber-800 ring-amber-200'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <div>
                        <span className="font-semibold uppercase">[{issue.severity}]</span>{' '}
                        <span className={issue.resolved ? 'line-through' : ''}>
                          {issue.message}
                        </span>
                      </div>
                    </div>
                    <button
                      onClick={() => handleResolveIssue(issue.id, !issue.resolved)}
                      className="shrink-0 rounded bg-white px-2 py-1 font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50"
                    >
                      {issue.resolved ? 'Reopen' : 'Mark Resolved'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Vendor & Invoice Info */}
          <div className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">Vendor & Invoice Information</h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {renderField('Vendor Name *', 'vendor_name')}
              {renderField('Invoice Number *', 'invoice_number')}
              {renderField('Invoice Date *', 'invoice_date')}
              {renderField('Due Date', 'due_date')}
              {renderField('Currency *', 'currency')}
              {renderField('PO Number', 'po_number')}
              {renderField('Vendor Address', 'vendor_address')}
              {renderField('Vendor Contact', 'vendor_contact')}
            </div>
          </div>

          {/* Financial Summary */}
          <div className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">Financial Summary</h3>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              {renderField('Subtotal', 'subtotal', true)}
              {renderField('Tax Amount', 'tax_amount', true)}
              {renderField('Discount', 'discount', true)}
              {renderField('Total Amount *', 'total_amount', true)}
              {renderField('Amount Due', 'amount_due', true)}
              {renderField('Payment Terms', 'payment_terms')}
            </div>
          </div>

          {/* Line Items */}
          <div className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">
              Line Items ({formData.line_items.length})
            </h3>
            {formData.line_items.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">No line items extracted.</p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50 text-left font-medium text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Description</th>
                      <th className="px-3 py-2">Qty</th>
                      <th className="px-3 py-2">Unit Price</th>
                      <th className="px-3 py-2">Line Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {formData.line_items.map((item) => (
                      <tr key={item.id}>
                        <td className="px-3 py-2 text-slate-800">{item.description || '—'}</td>
                        <td className="px-3 py-2 text-slate-600">{item.quantity ?? '—'}</td>
                        <td className="px-3 py-2 text-slate-600">
                          {item.unit_price !== null ? item.unit_price.toFixed(2) : '—'}
                        </td>
                        <td className="px-3 py-2 font-medium text-slate-900">
                          {item.line_total !== null ? item.line_total.toFixed(2) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Human Verification */}
          <div className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200 space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
              <h3 className="text-sm font-semibold text-slate-900">Human Verification</h3>
            </div>
            <div className="flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              <span>
                <strong>Important:</strong> Marking an invoice as <em>Verified</em> means a human
                clerk has reviewed and confirmed the extracted data within SmartDocs. It does{' '}
                <strong>not</strong> authorize or execute an actual payment.
              </span>
            </div>

            {invoice.status === 'Verified' ? (
              <div className="rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800">
                Verified on {invoice.verified_at ? new Date(invoice.verified_at).toLocaleString() : 'N/A'}
                {invoice.verified_by_note && ` · Note: ${invoice.verified_by_note}`}
              </div>
            ) : (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <input
                  type="text"
                  value={verifyNote}
                  onChange={(e) => setVerifyNote(e.target.value)}
                  placeholder="Optional verification note..."
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
                <button
                  onClick={handleVerify}
                  disabled={verifying || invoice.status === 'Extraction Error'}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {verifying ? 'Verifying...' : 'Confirm Verification'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
