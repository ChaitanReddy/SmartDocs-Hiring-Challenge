import type {
  DashboardStats,
  DuplicateType,
  ExtractedInvoiceData,
  HealthInfo,
  InvoiceRecord,
  InvoiceSummary,
  ProcessingStatus,
} from './types';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.detail) message = data.detail;
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return res.json();
}

export async function getHealth(): Promise<HealthInfo> {
  const res = await fetch(`${API_BASE}/health`);
  return handleResponse(res);
}

export async function getDashboardStats(): Promise<DashboardStats> {
  const res = await fetch(`${API_BASE}/dashboard`);
  return handleResponse(res);
}

export async function uploadInvoice(file: File): Promise<InvoiceRecord> {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(`${API_BASE}/invoices/upload`, {
    method: 'POST',
    body: form,
  });
  return handleResponse(res);
}

export async function retryExtraction(invoiceId: string): Promise<InvoiceRecord> {
  const res = await fetch(`${API_BASE}/invoices/${invoiceId}/retry`, {
    method: 'POST',
  });
  return handleResponse(res);
}

export async function listInvoices(params?: {
  search?: string;
  status?: ProcessingStatus | '';
  duplicate?: DuplicateType | '';
  date_from?: string;
  date_to?: string;
  sort_by?: string;
  sort_order?: 'asc' | 'desc';
  page?: number;
  page_size?: number;
}): Promise<{
  items: InvoiceSummary[];
  total: number;
  page: number;
  page_size: number;
}> {
  const qs = new URLSearchParams();
  if (params) {
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') {
        qs.set(k, String(v));
      }
    });
  }
  const res = await fetch(`${API_BASE}/invoices?${qs.toString()}`);
  return handleResponse(res);
}

export async function getInvoice(invoiceId: string): Promise<InvoiceRecord> {
  const res = await fetch(`${API_BASE}/invoices/${invoiceId}`);
  return handleResponse(res);
}

export function getInvoicePageUrl(invoiceId: string, pageNumber: number): string {
  return `${API_BASE}/invoices/${invoiceId}/page/${pageNumber}`;
}

export async function updateInvoice(
  invoiceId: string,
  extracted_data: ExtractedInvoiceData
): Promise<InvoiceRecord> {
  const res = await fetch(`${API_BASE}/invoices/${invoiceId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ extracted_data }),
  });
  return handleResponse(res);
}

export async function resolveIssue(
  invoiceId: string,
  issueId: string,
  resolved: boolean,
  note?: string
): Promise<InvoiceRecord> {
  const res = await fetch(`${API_BASE}/invoices/${invoiceId}/issues/${issueId}/resolve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ resolved, note: note || null }),
  });
  return handleResponse(res);
}

export async function resolveDuplicate(
  invoiceId: string,
  resolved: boolean,
  note: string
): Promise<InvoiceRecord> {
  const res = await fetch(`${API_BASE}/invoices/${invoiceId}/duplicates/resolve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ resolved, note }),
  });
  return handleResponse(res);
}

export async function verifyInvoice(
  invoiceId: string,
  note?: string
): Promise<InvoiceRecord> {
  const res = await fetch(`${API_BASE}/invoices/${invoiceId}/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ note: note || null }),
  });
  return handleResponse(res);
}

export async function deleteInvoice(invoiceId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/invoices/${invoiceId}`, {
    method: 'DELETE',
  });
  return handleResponse(res);
}
