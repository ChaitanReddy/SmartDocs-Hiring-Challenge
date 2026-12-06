import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  FileText,
  History,
  Info,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  getInvoicePageUrl,
  resolveDuplicate,
  resolveIssue,
  retryExtraction,
  updateInvoice,
  verifyInvoice,
} from '../api';
import type { ExtractedInvoiceData, InvoiceRecord } from '../types';
import { CheckStatusBadge, DuplicateBadge, StatusBadge } from './StatusBadge';

interface Props {
  invoice: InvoiceRecord;
  onBack: () => void;
  onUpdated: (updated: InvoiceRecord) => void;
  onViewInvoice: (id: string) => void;
  onNavigateUpload?: () => void;
}

export const InvoiceDetailView: React.FC<Props> = ({
  invoice,
  onBack,
  onUpdated,
  onViewInvoice,
  onNavigateUpload,
}) => {
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [formData, setFormData] = useState<ExtractedInvoiceData>(invoice.extracted_data);
  const [saving, setSaving] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyNote, setVerifyNote] = useState('');
  const [dupNote, setDupNote] = useState(invoice.duplicate_resolution_note || '');
  const [resolvingDup, setResolvingDup] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showRawText, setShowRawText] = useState(false);

  useEffect(() => {
    setFormData(invoice.extracted_data);
    setDupNote(invoice.duplicate_resolution_note || '');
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
      setMessage({ type: 'success', text: 'Changes saved and deterministic validation re-run.' });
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
    setMessage(null);
    try {
      const updated = await resolveIssue(invoice.id, issueId, resolved);
      onUpdated(updated);
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update issue.',
      });
    }
  };

  const handleResolveDuplicate = async (resolved: boolean) => {
    if (resolved && dupNote.trim().length < 3) {
      setMessage({
        type: 'error',
        text: 'Please provide a brief explanation (at least 3 characters) to resolve the duplicate alert.',
      });
      return;
    }
    setResolvingDup(true);
    setMessage(null);
    try {
      const updated = await resolveDuplicate(invoice.id, resolved, dupNote.trim() || 'Reopened');
      onUpdated(updated);
      setMessage({
        type: 'success',
        text: resolved ? 'Duplicate relationship marked as resolved.' : 'Duplicate alert reopened.',
      });
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update duplicate status.',
      });
    } finally {
      setResolvingDup(false);
    }
  };

  const handleVerify = async () => {
    setVerifying(true);
    setMessage(null);
    try {
      const updated = await verifyInvoice(invoice.id, verifyNote);
      onUpdated(updated);
      setMessage({ type: 'success', text: 'Invoice marked as Verified within SmartDocs.' });
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Verification failed.' });
    } finally {
      setVerifying(false);
    }
  };

  const isFieldEdited = (key: keyof Omit<ExtractedInvoiceData, 'line_items'>): boolean => {
    if (!invoice.original_extraction) return false;
    return formData[key].value !== invoice.original_extraction[key].value;
  };

  const renderField = (
    label: string,
    key: keyof Omit<ExtractedInvoiceData, 'line_items'>,
    isNumeric = false
  ) => {
    const field = formData[key];
    const edited = isFieldEdited(key);
    const isMissing = field.value === null || field.value === '';
    return (
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
            <span>{label}</span>
            {edited && (
              <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                Edited
              </span>
            )}
            {isMissing && (
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                Missing
              </span>
            )}
          </label>
          <span className="text-[11px] text-slate-400">
            {isMissing
              ? 'No value'
              : field.confidence !== null
              ? `${Math.round(field.confidence * 100)}% conf.`
              : 'Conf. unavailable'}
          </span>
        </div>
        <input
          type={isNumeric ? 'number' : 'text'}
          step={isNumeric ? '0.01' : undefined}
          value={field.value ?? ''}
          onChange={(e) => updateField(key, e.target.value, isNumeric)}
          placeholder="Missing"
          className={`w-full rounded-lg border px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 ${
            isMissing
              ? 'border-amber-300 bg-amber-50/40'
              : edited
              ? 'border-indigo-400 bg-indigo-50/20'
              : 'border-slate-300 bg-white'
          }`}
        />
        {field.source_evidence ? (
          <p className="truncate text-[11px] text-slate-500" title={field.source_evidence}>
            Evidence (Page 1+): “{field.source_evidence}”
          </p>
        ) : !isMissing ? (
          <p className="text-[11px] text-amber-600">No source evidence snippet</p>
        ) : null}
      </div>
    );
  };

  // Compute verification blockers
  const unresolvedHigh = invoice.validation_issues.filter(
    (i) => !i.resolved && i.severity === 'high'
  );
  const unresolvedMedium = invoice.validation_issues.filter(
    (i) => !i.resolved && i.severity === 'medium'
  );
  const unresolvedDuplicate = invoice.duplicate_matches.length > 0 && !invoice.duplicate_resolved;
  const isInvalidDoc =
    invoice.status === 'Extraction Error' ||
    invoice.processing_outcome === 'not_an_invoice' ||
    invoice.processing_outcome === 'extraction_failed';

  const verificationBlockers: string[] = [];
  if (isInvalidDoc) {
    verificationBlockers.push('Document failed extraction or was not recognized as a supplier invoice.');
  }
  if (unresolvedHigh.length > 0) {
    verificationBlockers.push(
      `${unresolvedHigh.length} critical validation issue(s) must be corrected or resolved.`
    );
  }
  if (unresolvedDuplicate) {
    verificationBlockers.push(
      `Unresolved ${invoice.duplicate_status} duplicate must be reviewed and explicitly resolved.`
    );
  }
  if (unresolvedMedium.length > 0 && !verifyNote.trim()) {
    verificationBlockers.push(
      `Verification note is required to acknowledge ${unresolvedMedium.length} warning(s).`
    );
  }
  const canVerify = verificationBlockers.length === 0;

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
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-slate-900">
                {invoice.extracted_data.invoice_number.value || invoice.filename}
              </h2>
              <StatusBadge status={invoice.status} outcome={invoice.processing_outcome} />
              <DuplicateBadge type={invoice.duplicate_status} resolved={invoice.duplicate_resolved} />
            </div>
            <p className="text-xs text-slate-500">
              {invoice.filename} · Method: {invoice.extraction_method.toUpperCase()} · Extraction
              Confidence:{' '}
              {invoice.overall_confidence !== null
                ? `${Math.round(invoice.overall_confidence * 100)}%`
                : 'Unavailable'}
            </p>
          </div>
        </div>

        {!isInvalidDoc && (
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
        )}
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

      {(invoice.extraction_error || invoice.processing_outcome === 'not_an_invoice') && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-rose-50 p-4 text-sm text-rose-800 ring-1 ring-rose-200">
          <div>
            <p className="font-semibold">
              {invoice.processing_outcome === 'not_an_invoice'
                ? 'Document Not Recognized as a Supplier Invoice'
                : 'Extraction Error'}
            </p>
            <p className="mt-0.5 text-xs">
              {invoice.document_type_reason || invoice.extraction_error}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {onNavigateUpload && (
              <button
                onClick={onNavigateUpload}
                className="rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-rose-800 ring-1 ring-rose-300 hover:bg-rose-100"
              >
                Upload Another Document
              </button>
            )}
            <button
              onClick={handleRetry}
              disabled={retrying}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-800 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${retrying ? 'animate-spin' : ''}`} />
              {retrying ? 'Retrying...' : 'Retry Extraction'}
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Sticky Document Viewer with Zoom & Scroll */}
        <div className="lg:col-span-5">
          <div className="sticky top-4 rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-700">
                <FileText className="h-4 w-4 text-slate-400" />
                <span className="truncate max-w-[160px]">{invoice.filename}</span>
              </div>
              <div className="flex items-center gap-1.5">
                {!showRawText && (
                  <>
                    <button
                      onClick={() => setZoom((z) => Math.max(60, z - 20))}
                      className="rounded p-1 text-slate-600 hover:bg-slate-100"
                      title="Zoom out"
                    >
                      <ZoomOut className="h-4 w-4" />
                    </button>
                    <span className="text-xs text-slate-500 w-10 text-center">{zoom}%</span>
                    <button
                      onClick={() => setZoom((z) => Math.min(200, z + 20))}
                      className="rounded p-1 text-slate-600 hover:bg-slate-100"
                      title="Zoom in"
                    >
                      <ZoomIn className="h-4 w-4" />
                    </button>
                  </>
                )}
                <button
                  onClick={() => setShowRawText(!showRawText)}
                  className="ml-1 text-xs font-medium text-indigo-600 hover:underline"
                >
                  {showRawText ? 'Show Document' : 'Raw Text'}
                </button>
                {invoice.page_count > 1 && !showRawText && (
                  <div className="flex items-center gap-1 text-xs text-slate-600 ml-1">
                    <button
                      disabled={page <= 1}
                      onClick={() => setPage((p) => p - 1)}
                      className="rounded p-1 hover:bg-slate-100 disabled:opacity-40"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span>
                      {page}/{invoice.page_count}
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
              <pre className="max-h-[70vh] overflow-auto rounded-lg bg-slate-50 p-3 text-xs text-slate-700 whitespace-pre-wrap">
                {invoice.raw_text || 'No raw text extracted.'}
              </pre>
            ) : (
              <div className="max-h-[70vh] overflow-auto rounded-lg border border-slate-200 bg-slate-100 p-2">
                <img
                  src={getInvoicePageUrl(invoice.id, page)}
                  alt={`Invoice page ${page}`}
                  style={{ width: `${zoom}%`, maxWidth: 'none' }}
                  className="mx-auto block rounded shadow-sm"
                />
              </div>
            )}
          </div>
        </div>

        {/* Right: Validation, Duplicates, Structured Data, Verification, Audit Trail */}
        <div className="lg:col-span-7 space-y-5">
          {/* Duplicate Matches & Resolution */}
          {invoice.duplicate_matches.length > 0 && (
            <div
              className={`rounded-xl p-4 ring-1 ${
                invoice.duplicate_resolved
                  ? 'bg-slate-50 ring-slate-200'
                  : invoice.duplicate_status === 'exact'
                  ? 'bg-rose-50 ring-rose-200'
                  : 'bg-amber-50 ring-amber-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Copy className="h-4 w-4" />
                  {invoice.duplicate_status === 'exact'
                    ? 'Exact Duplicate Detected'
                    : 'Potential Duplicate Detected'}
                </div>
                {invoice.duplicate_resolved && (
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                    Resolved by Reviewer
                  </span>
                )}
              </div>

              <div className="mt-2 space-y-2">
                {invoice.duplicate_matches.map((m, idx) => (
                  <div
                    key={idx}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-white p-3 text-xs ring-1 ring-slate-200"
                  >
                    <div className="space-y-1">
                      <p className="font-medium text-slate-900">{m.reason}</p>
                      <p className="text-slate-500">
                        Original Invoice: <strong>{m.matched_invoice_number || 'N/A'}</strong> ·
                        Vendor: {m.matched_vendor_name || 'N/A'} · Date:{' '}
                        {m.matched_invoice_date || 'N/A'} · Amount:{' '}
                        {m.matched_total_amount?.toFixed(2) ?? 'N/A'}
                      </p>
                      {m.matching_fields && m.matching_fields.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {m.matching_fields.map((f) => (
                            <span
                              key={f}
                              className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700"
                            >
                              Matched: {f}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <button
                      onClick={() => onViewInvoice(m.matched_invoice_id)}
                      className="shrink-0 rounded-lg bg-indigo-50 px-3 py-1.5 font-medium text-indigo-700 hover:bg-indigo-100"
                    >
                      Compare Original
                    </button>
                  </div>
                ))}
              </div>

              <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  type="text"
                  value={dupNote}
                  onChange={(e) => setDupNote(e.target.value)}
                  disabled={invoice.duplicate_resolved}
                  placeholder="Required explanation to resolve duplicate (e.g., credit re-issue, distinct PO)..."
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none disabled:bg-slate-100"
                />
                {invoice.duplicate_resolved ? (
                  <button
                    onClick={() => handleResolveDuplicate(false)}
                    disabled={resolvingDup}
                    className="rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50"
                  >
                    Reopen Duplicate
                  </button>
                ) : (
                  <button
                    onClick={() => handleResolveDuplicate(true)}
                    disabled={resolvingDup}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {resolvingDup ? 'Saving...' : 'Resolve Duplicate'}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Validation Checks */}
          <div className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">
              Deterministic Validation Checks (
              {invoice.validation_issues.filter((i) => !i.resolved).length} unresolved)
            </h3>
            {invoice.validation_issues.length === 0 ? (
              <p className="mt-2 flex items-center gap-1.5 text-sm text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                All deterministic validation checks passed.
              </p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {invoice.validation_issues.map((issue) => {
                  const isMissingReq = issue.code.startsWith('missing_');
                  return (
                    <div
                      key={issue.id}
                      className={`rounded-lg p-3 text-xs ring-1 ${
                        issue.resolved
                          ? 'bg-slate-50 text-slate-500 ring-slate-200'
                          : issue.check_status === 'failed'
                          ? 'bg-rose-50/70 text-rose-900 ring-rose-200'
                          : issue.check_status === 'not_checkable'
                          ? 'bg-slate-50 text-slate-700 ring-slate-200'
                          : 'bg-amber-50/70 text-amber-900 ring-amber-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <CheckStatusBadge checkStatus={issue.check_status} />
                            <span className={issue.resolved ? 'line-through' : 'font-medium'}>
                              {issue.message}
                            </span>
                          </div>
                          {(issue.expected_value || issue.actual_value) && (
                            <p className="text-[11px] text-slate-600">
                              {issue.expected_value && (
                                <span>
                                  Expected: <strong>{issue.expected_value}</strong>{' '}
                                </span>
                              )}
                              {issue.actual_value && (
                                <span>
                                  · Actual: <strong>{issue.actual_value}</strong>
                                </span>
                              )}
                            </p>
                          )}
                          {issue.recommended_action && !issue.resolved && (
                            <p className="text-[11px] text-slate-600">
                              Action: {issue.recommended_action}
                            </p>
                          )}
                        </div>
                        {isMissingReq && !issue.resolved ? (
                          <span
                            className="shrink-0 rounded bg-amber-100 px-2 py-1 text-[10px] font-medium text-amber-900"
                            title="Supply the missing field value below and click Save & Revalidate"
                          >
                            Enter Value Below
                          </span>
                        ) : (
                          <button
                            onClick={() => handleResolveIssue(issue.id, !issue.resolved)}
                            className="shrink-0 rounded bg-white px-2.5 py-1 font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50"
                          >
                            {issue.resolved ? 'Reopen' : 'Mark Resolved'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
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

            {invoice.status !== 'Verified' && verificationBlockers.length > 0 && (
              <div className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900 ring-1 ring-amber-200 space-y-1">
                <p className="flex items-center gap-1.5 font-semibold">
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                  Verification currently blocked:
                </p>
                <ul className="list-disc pl-5 space-y-0.5">
                  {verificationBlockers.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
              </div>
            )}

            {invoice.status === 'Verified' ? (
              <div className="rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800">
                Verified on{' '}
                {invoice.verified_at ? new Date(invoice.verified_at).toLocaleString() : 'N/A'}
                {invoice.verified_by_note && ` · Note: ${invoice.verified_by_note}`}
              </div>
            ) : (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <input
                  type="text"
                  value={verifyNote}
                  onChange={(e) => setVerifyNote(e.target.value)}
                  placeholder={
                    unresolvedMedium.length > 0
                      ? 'Required: explain why warning(s) are accepted...'
                      : 'Optional verification note...'
                  }
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
                <button
                  onClick={handleVerify}
                  disabled={verifying || !canVerify}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {verifying ? 'Verifying...' : 'Confirm Verification'}
                </button>
              </div>
            )}
          </div>

          {/* Chronological Audit Trail */}
          <div className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
            <div className="flex items-center gap-2 mb-3">
              <History className="h-4 w-4 text-slate-500" />
              <h3 className="text-sm font-semibold text-slate-900">Audit Trail</h3>
            </div>
            {invoice.audit_log.length === 0 ? (
              <p className="text-xs text-slate-500">No audit events recorded.</p>
            ) : (
              <ol className="relative border-l border-slate-200 ml-2 space-y-3">
                {[...invoice.audit_log].reverse().map((entry, idx) => (
                  <li key={idx} className="ml-4">
                    <div className="absolute -left-1.5 mt-1 h-3 w-3 rounded-full border border-white bg-indigo-500" />
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-slate-800">{entry.action}</span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                        {entry.actor === 'local_reviewer' ? 'Local Reviewer' : 'System'}
                      </span>
                      <span className="flex items-center gap-1 text-[11px] text-slate-400">
                        <Clock className="h-3 w-3" />
                        {new Date(entry.timestamp).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600">{entry.details}</p>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
