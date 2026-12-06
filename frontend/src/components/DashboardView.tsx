import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  DollarSign,
  Eye,
  FileText,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DashboardStats, DuplicateType, ProcessingStatus } from '../types';
import { DuplicateBadge, StatusBadge } from './StatusBadge';

interface Props {
  stats: DashboardStats | null;
  loading: boolean;
  onNavigateUpload: () => void;
  onViewInvoice: (id: string) => void;
  onNavigateFiltered: (opts: {
    tab: 'invoices' | 'review';
    status?: ProcessingStatus | '';
    duplicate?: DuplicateType | '';
  }) => void;
}

const PIE_COLORS: Record<string, string> = {
  'Ready for Review': '#4f46e5',
  'Needs Attention': '#f59e0b',
  Verified: '#10b981',
  'Extraction / Doc Error': '#f43f5e',
};

export const DashboardView: React.FC<Props> = ({
  stats,
  loading,
  onNavigateUpload,
  onViewInvoice,
  onNavigateFiltered,
}) => {
  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[...Array(6)].map((_, i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200"
            />
          ))}
        </div>
      </div>
    );
  }

  if (!stats || stats.total_invoices === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
          <FileText className="h-6 w-6" />
        </div>
        <h3 className="mt-4 text-base font-semibold text-slate-900">No invoices processed yet</h3>
        <p className="mt-1 max-w-sm text-sm text-slate-500">
          Upload your first supplier invoice (PDF, PNG, or JPG) to extract structured data, run
          validation checks, and detect duplicates.
        </p>
        <button
          onClick={onNavigateUpload}
          className="mt-6 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700"
        >
          <Upload className="h-4 w-4" />
          Upload Invoice
        </button>
      </div>
    );
  }

  const kpis = [
    {
      label: 'Total Uploads',
      value: stats.total_invoices,
      sub: 'All uploaded documents',
      icon: FileText,
      color: 'text-slate-700 bg-slate-100',
      onClick: () => onNavigateFiltered({ tab: 'invoices', status: '', duplicate: '' }),
    },
    {
      label: 'Awaiting Human Review',
      value: stats.awaiting_review,
      sub: `${stats.needs_attention} attention · ${stats.ready_for_review} ready`,
      icon: AlertTriangle,
      color: 'text-amber-700 bg-amber-50',
      onClick: () => onNavigateFiltered({ tab: 'review' }),
    },
    {
      label: 'Verified Invoices',
      value: stats.verified_invoices,
      sub: 'Reviewed in SmartDocs',
      icon: CheckCircle2,
      color: 'text-emerald-700 bg-emerald-50',
      onClick: () => onNavigateFiltered({ tab: 'invoices', status: 'Verified', duplicate: '' }),
    },
    {
      label: 'Exact & Potential Duplicates',
      value: stats.potential_duplicates,
      sub: `${stats.exact_duplicates} exact · ${stats.potential_only_duplicates} potential`,
      icon: Copy,
      color: 'text-rose-700 bg-rose-50',
      onClick: () => onNavigateFiltered({ tab: 'invoices', status: '', duplicate: 'exact' }),
    },
    {
      label: 'Processing / Doc Failures',
      value: stats.extraction_errors,
      sub: 'Failed or non-invoice docs',
      icon: XCircle,
      color: 'text-rose-700 bg-rose-50',
      onClick: () =>
        onNavigateFiltered({ tab: 'invoices', status: 'Extraction Error', duplicate: '' }),
    },
    {
      label: 'Total Value Extracted',
      value: `$${stats.total_value_excluding_duplicates.toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`,
      sub: `Excl. duplicates (Incl. dups: $${stats.total_value_processed.toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })})`,
      icon: DollarSign,
      color: 'text-indigo-700 bg-indigo-50',
      onClick: () => onNavigateFiltered({ tab: 'invoices', status: '', duplicate: '' }),
    },
  ];

  const nonZeroStatus = stats.status_distribution.filter((d) => d.value > 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <button
              key={kpi.label}
              onClick={kpi.onClick}
              className="flex items-center justify-between rounded-xl bg-white p-5 text-left shadow-sm ring-1 ring-slate-200 transition hover:ring-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                  {kpi.label}
                </p>
                <p className="mt-1.5 text-2xl font-semibold text-slate-900">{kpi.value}</p>
                <p className="mt-1 text-[11px] text-slate-500">{kpi.sub}</p>
              </div>
              <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${kpi.color}`}>
                <Icon className="h-5 w-5" />
              </div>
            </button>
          );
        })}
      </div>

      <p className="text-xs text-slate-500">
        Note: Extracted values represent document totals read by SmartDocs, not approved or
        disbursed payments. Non-invoice uploads and extraction failures are excluded from value
        totals.
      </p>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">Processing Status Distribution</h3>
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={nonZeroStatus}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={48}
                  outerRadius={76}
                  paddingAngle={3}
                >
                  {nonZeroStatus.map((entry) => (
                    <Cell key={entry.name} fill={PIE_COLORS[entry.name] || '#64748b'} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex flex-wrap justify-center gap-4 text-xs text-slate-600">
            {nonZeroStatus.map((entry) => (
              <div key={entry.name} className="flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: PIE_COLORS[entry.name] || '#64748b' }}
                />
                <span>
                  {entry.name} ({entry.value})
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">Invoice Processing Activity</h3>
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.activity_by_date}>
                <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#4f46e5" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {stats.attention_invoices.length > 0 && (
        <div className="rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Invoices Requiring Attention ({stats.needs_attention})
            </h3>
            <button
              onClick={() => onNavigateFiltered({ tab: 'review' })}
              className="text-xs font-medium text-indigo-600 hover:underline"
            >
              View Review Queue →
            </button>
          </div>
          <div className="divide-y divide-slate-200">
            {stats.attention_invoices.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-slate-50"
              >
                <div className="flex items-center gap-3">
                  <span className="font-medium text-slate-900">
                    {inv.invoice_number || inv.filename}
                  </span>
                  <span className="text-slate-500">{inv.vendor_name || 'Unknown vendor'}</span>
                  <DuplicateBadge type={inv.duplicate_status} resolved={inv.duplicate_resolved} />
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-amber-700">
                    {inv.unresolved_issues_count} issue(s)
                  </span>
                  <button
                    onClick={() => onViewInvoice(inv.id)}
                    className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Review
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
        <div className="border-b border-slate-200 px-5 py-4">
          <h3 className="text-sm font-semibold text-slate-900">Recent Uploads</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">Invoice #</th>
                <th className="px-5 py-3">Vendor</th>
                <th className="px-5 py-3">Invoice Date</th>
                <th className="px-5 py-3">Total</th>
                <th className="px-5 py-3">Review Status</th>
                <th className="px-5 py-3">Confidence</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {stats.recent_invoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-slate-50">
                  <td className="whitespace-nowrap px-5 py-3.5 font-medium text-slate-900">
                    <div className="flex items-center gap-2">
                      <span>{inv.invoice_number || '—'}</span>
                      <DuplicateBadge type={inv.duplicate_status} resolved={inv.duplicate_resolved} />
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-5 py-3.5 text-slate-700">
                    {inv.vendor_name || inv.filename}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3.5 text-slate-500">
                    {inv.invoice_date || '—'}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3.5 font-medium text-slate-900">
                    {inv.total_amount !== null
                      ? `${inv.currency || ''} ${inv.total_amount.toFixed(2)}`
                      : '—'}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3.5">
                    <StatusBadge status={inv.status} outcome={inv.processing_outcome} />
                  </td>
                  <td className="whitespace-nowrap px-5 py-3.5 text-slate-600">
                    {inv.overall_confidence !== null
                      ? `${Math.round(inv.overall_confidence * 100)}%`
                      : 'N/A'}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3.5 text-right">
                    <button
                      onClick={() => onViewInvoice(inv.id)}
                      className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      View
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
