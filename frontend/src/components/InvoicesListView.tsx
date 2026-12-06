import React, { useState } from 'react';
import {
  ArrowUpDown,
  CheckCircle2,
  Eye,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { DuplicateType, InvoiceSummary, ProcessingStatus } from '../types';
import { DuplicateBadge, StatusBadge } from './StatusBadge';

interface Props {
  title: string;
  subtitle: string;
  invoices: InvoiceSummary[];
  total: number;
  page: number;
  pageSize: number;
  loading: boolean;
  search: string;
  statusFilter: ProcessingStatus | '';
  duplicateFilter: DuplicateType | '';
  sortBy: string;
  sortOrder: 'asc' | 'desc';
  hideStatusFilter?: boolean;
  onSearchChange: (val: string) => void;
  onStatusFilterChange: (val: ProcessingStatus | '') => void;
  onDuplicateFilterChange: (val: DuplicateType | '') => void;
  onSortChange: (field: string) => void;
  onPageChange: (page: number) => void;
  onViewInvoice: (id: string) => void;
  onDeleteInvoice: (id: string) => void;
}

export const InvoicesListView: React.FC<Props> = ({
  title,
  subtitle,
  invoices,
  total,
  page,
  pageSize,
  loading,
  search,
  statusFilter,
  duplicateFilter,
  sortBy,
  hideStatusFilter,
  onSearchChange,
  onStatusFilterChange,
  onDuplicateFilterChange,
  onSortChange,
  onPageChange,
  onViewInvoice,
  onDeleteInvoice,
}) => {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
          <p className="text-sm text-slate-500">{subtitle}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search vendor, invoice #, or filename..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
        </div>

        {!hideStatusFilter && (
          <select
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value as ProcessingStatus | '')}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="">All Statuses</option>
            <option value="Ready for Review">Ready for Review</option>
            <option value="Needs Attention">Needs Attention</option>
            <option value="Verified">Verified</option>
            <option value="Extraction Error">Extraction / Doc Error</option>
          </select>
        )}

        <select
          value={duplicateFilter}
          onChange={(e) => onDuplicateFilterChange(e.target.value as DuplicateType | '')}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
        >
          <option value="">All Duplicate States</option>
          <option value="exact">Exact Duplicate</option>
          <option value="potential">Potential Duplicate</option>
          <option value="none">No Duplicate</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Invoice #</th>
                <th className="px-4 py-3">Vendor / Document</th>
                <th className="px-4 py-3">
                  <button
                    onClick={() => onSortChange('invoice_date')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Dates
                    <ArrowUpDown
                      className={`h-3.5 w-3.5 ${sortBy === 'invoice_date' ? 'text-indigo-600' : ''}`}
                    />
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button
                    onClick={() => onSortChange('amount')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Total
                    <ArrowUpDown
                      className={`h-3.5 w-3.5 ${sortBy === 'amount' ? 'text-indigo-600' : ''}`}
                    />
                  </button>
                </th>
                <th className="px-4 py-3">Confidence</th>
                <th className="px-4 py-3">Validation</th>
                <th className="px-4 py-3">Review Status</th>
                <th className="px-4 py-3">Duplicate</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-5 py-10 text-center text-slate-500">
                    Loading invoices...
                  </td>
                </tr>
              ) : invoices.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-5 py-10 text-center text-slate-500">
                    No matching invoices found.
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50">
                    <td className="whitespace-nowrap px-4 py-3.5 font-medium text-slate-900">
                      {inv.invoice_number || '—'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-slate-700">
                      <div>{inv.vendor_name || inv.filename}</div>
                      {inv.vendor_name && (
                        <div className="text-[11px] text-slate-400">{inv.filename}</div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-500">
                      <div>Inv: {inv.invoice_date || '—'}</div>
                      <div>Due: {inv.due_date || '—'}</div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 font-medium text-slate-900">
                      {inv.total_amount !== null
                        ? `${inv.currency || ''} ${inv.total_amount.toFixed(2)}`
                        : '—'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-600">
                      {inv.overall_confidence !== null
                        ? `${Math.round(inv.overall_confidence * 100)}%`
                        : 'N/A'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-xs">
                      {inv.processing_outcome === 'not_an_invoice' ||
                      inv.processing_outcome === 'extraction_failed' ? (
                        <span className="text-rose-600 font-medium">N/A</span>
                      ) : inv.unresolved_issues_count === 0 ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Passed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                          <XCircle className="h-3.5 w-3.5" />
                          {inv.unresolved_issues_count} issue(s)
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <StatusBadge status={inv.status} outcome={inv.processing_outcome} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <DuplicateBadge
                        type={inv.duplicate_status}
                        resolved={inv.duplicate_resolved}
                      />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          onClick={() => onViewInvoice(inv.id)}
                          className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Details
                        </button>
                        {confirmDeleteId === inv.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              onClick={() => {
                                onDeleteInvoice(inv.id);
                                setConfirmDeleteId(null);
                              }}
                              className="rounded bg-rose-600 px-2 py-1 text-xs font-medium text-white hover:bg-rose-700"
                            >
                              Confirm
                            </button>
                            <button
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => setConfirmDeleteId(inv.id)}
                            className="inline-flex items-center rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            title="Delete invoice"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {total > pageSize && (
          <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-600">
            <span>
              Page {page} of {totalPages} ({total} total)
            </span>
            <div className="flex gap-2">
              <button
                disabled={page <= 1}
                onClick={() => onPageChange(page - 1)}
                className="rounded border border-slate-300 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-50"
              >
                Previous
              </button>
              <button
                disabled={page >= totalPages}
                onClick={() => onPageChange(page + 1)}
                className="rounded border border-slate-300 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
