import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  FileSpreadsheet,
  LayoutDashboard,
  Settings,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import {
  deleteInvoice,
  getDashboardStats,
  getHealth,
  getInvoice,
  listInvoices,
} from './api';
import { DashboardView } from './components/DashboardView';
import { InvoiceDetailView } from './components/InvoiceDetailView';
import { InvoicesListView } from './components/InvoicesListView';
import { SettingsAboutView } from './components/SettingsAboutView';
import { UploadView } from './components/UploadView';
import type {
  DashboardStats,
  DuplicateType,
  HealthInfo,
  InvoiceRecord,
  InvoiceSummary,
  ProcessingStatus,
} from './types';

type Tab = 'dashboard' | 'invoices' | 'upload' | 'review' | 'settings';

export function App() {
  const [activeTab, setActiveTab] = useState<Tab>('dashboard');
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceRecord | null>(null);

  const [health, setHealth] = useState<HealthInfo | null>(null);

  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);

  const [invoices, setInvoices] = useState<InvoiceSummary[]>([]);
  const [totalInvoices, setTotalInvoices] = useState(0);
  const [listLoading, setListLoading] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<ProcessingStatus | ''>('');
  const [duplicateFilter, setDuplicateFilter] = useState<DuplicateType | ''>('');
  const [sortBy, setSortBy] = useState('created_at');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const loadHealth = useCallback(async () => {
    try {
      const h = await getHealth();
      setHealth(h);
    } catch {
      setHealth(null);
    }
  }, []);

  const loadDashboard = useCallback(async () => {
    setStatsLoading(true);
    try {
      const data = await getDashboardStats();
      setStats(data);
    } catch {
      // handled gracefully
    } finally {
      setStatsLoading(false);
    }
  }, []);

  const loadInvoices = useCallback(async () => {
    setListLoading(true);
    try {
      const effectiveStatus =
        activeTab === 'review' ? 'Needs Attention' : statusFilter;
      const res = await listInvoices({
        search,
        status: effectiveStatus,
        duplicate: duplicateFilter,
        sort_by: sortBy,
        sort_order: sortOrder,
        page,
        page_size: pageSize,
      });
      setInvoices(res.items);
      setTotalInvoices(res.total);
    } catch {
      setInvoices([]);
    } finally {
      setListLoading(false);
    }
  }, [activeTab, search, statusFilter, duplicateFilter, sortBy, sortOrder, page]);

  useEffect(() => {
    loadHealth();
  }, [loadHealth]);

  useEffect(() => {
    if (activeTab === 'dashboard' && !selectedInvoice) {
      loadDashboard();
    } else if ((activeTab === 'invoices' || activeTab === 'review') && !selectedInvoice) {
      loadInvoices();
    }
  }, [activeTab, selectedInvoice, loadDashboard, loadInvoices]);

  const handleOpenInvoice = async (id: string) => {
    try {
      const rec = await getInvoice(id);
      setSelectedInvoice(rec);
    } catch {
      // ignore
    }
  };

  const handleDeleteInvoice = async (id: string) => {
    try {
      await deleteInvoice(id);
      loadInvoices();
      loadDashboard();
    } catch {
      // ignore
    }
  };

  const handleSortChange = (field: string) => {
    if (sortBy === field) {
      setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder('desc');
    }
  };

  const handleNavigateFiltered = (opts: {
    tab: 'invoices' | 'review';
    status?: ProcessingStatus | '';
    duplicate?: DuplicateType | '';
  }) => {
    setSelectedInvoice(null);
    setPage(1);
    setSearch('');
    setStatusFilter(opts.status ?? '');
    setDuplicateFilter(opts.duplicate ?? '');
    setActiveTab(opts.tab);
  };

  const navItems: { id: Tab; label: string; icon: React.ElementType }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'invoices', label: 'Invoices', icon: FileSpreadsheet },
    { id: 'upload', label: 'Upload Invoice', icon: UploadCloud },
    { id: 'review', label: 'Review Required', icon: AlertTriangle },
    { id: 'settings', label: 'Settings / About', icon: Settings },
  ];

  const aiBadge = () => {
    if (!health) {
      return { cls: 'bg-rose-50 text-rose-700', dot: 'bg-rose-500', text: 'Backend Offline' };
    }
    if (!health.ai_configured) {
      return { cls: 'bg-amber-50 text-amber-800', dot: 'bg-amber-500', text: 'AI Key Not Set' };
    }
    if (health.ai_reachable) {
      return { cls: 'bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500', text: 'Gemini Ready' };
    }
    return {
      cls: 'bg-rose-50 text-rose-700',
      dot: 'bg-rose-500',
      text: health.ai_status_label === 'quota_exceeded' ? 'Gemini Quota Limit' : 'Gemini Unreachable',
    };
  };

  const badge = aiBadge();

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white md:flex md:flex-col">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-200 px-6">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold tracking-tight text-slate-900">SmartDocs</p>
            <p className="text-[11px] text-slate-500">Council Accounts</p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id && !selectedInvoice;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setSelectedInvoice(null);
                  setPage(1);
                  setActiveTab(item.id);
                }}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                  active
                    ? 'bg-indigo-50 text-indigo-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-6">
          <h1 className="text-base font-semibold text-slate-900">
            {selectedInvoice
              ? 'Invoice Verification Details'
              : navItems.find((n) => n.id === activeTab)?.label}
          </h1>
          <div className="flex items-center gap-3 text-xs text-slate-500">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium ${badge.cls}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${badge.dot}`} />
              {badge.text}
            </span>
          </div>
        </header>

        <main className="flex-1 p-6">
          {selectedInvoice ? (
            <InvoiceDetailView
              invoice={selectedInvoice}
              onBack={() => setSelectedInvoice(null)}
              onUpdated={(updated) => setSelectedInvoice(updated)}
              onViewInvoice={handleOpenInvoice}
              onNavigateUpload={() => {
                setSelectedInvoice(null);
                setActiveTab('upload');
              }}
            />
          ) : activeTab === 'dashboard' ? (
            <DashboardView
              stats={stats}
              loading={statsLoading}
              onNavigateUpload={() => setActiveTab('upload')}
              onViewInvoice={handleOpenInvoice}
              onNavigateFiltered={handleNavigateFiltered}
            />
          ) : activeTab === 'upload' ? (
            <UploadView
              maxSizeMb={health?.max_upload_size_mb || 10}
              onUploadSuccess={(rec) => setSelectedInvoice(rec)}
            />
          ) : activeTab === 'invoices' ? (
            <InvoicesListView
              title="All Invoices"
              subtitle="Search, filter, sort, and inspect all uploaded supplier invoices."
              invoices={invoices}
              total={totalInvoices}
              page={page}
              pageSize={pageSize}
              loading={listLoading}
              search={search}
              statusFilter={statusFilter}
              duplicateFilter={duplicateFilter}
              sortBy={sortBy}
              sortOrder={sortOrder}
              onSearchChange={(v) => {
                setSearch(v);
                setPage(1);
              }}
              onStatusFilterChange={(v) => {
                setStatusFilter(v);
                setPage(1);
              }}
              onDuplicateFilterChange={(v) => {
                setDuplicateFilter(v);
                setPage(1);
              }}
              onSortChange={handleSortChange}
              onPageChange={setPage}
              onViewInvoice={handleOpenInvoice}
              onDeleteInvoice={handleDeleteInvoice}
            />
          ) : activeTab === 'review' ? (
            <InvoicesListView
              title="Review Required"
              subtitle="Invoices flagged with missing fields, financial mismatches, or unresolved duplicates."
              invoices={invoices}
              total={totalInvoices}
              page={page}
              pageSize={pageSize}
              loading={listLoading}
              search={search}
              statusFilter="Needs Attention"
              duplicateFilter={duplicateFilter}
              sortBy={sortBy}
              sortOrder={sortOrder}
              hideStatusFilter
              onSearchChange={(v) => {
                setSearch(v);
                setPage(1);
              }}
              onStatusFilterChange={() => {}}
              onDuplicateFilterChange={(v) => {
                setDuplicateFilter(v);
                setPage(1);
              }}
              onSortChange={handleSortChange}
              onPageChange={setPage}
              onViewInvoice={handleOpenInvoice}
              onDeleteInvoice={handleDeleteInvoice}
            />
          ) : (
            <SettingsAboutView health={health} />
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
