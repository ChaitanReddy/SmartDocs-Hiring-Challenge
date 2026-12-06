export type ProcessingStatus =
  | 'Ready for Review'
  | 'Needs Attention'
  | 'Verified'
  | 'Extraction Error';

export type IssueSeverity = 'high' | 'medium' | 'low';
export type DuplicateType = 'none' | 'exact' | 'potential';

export interface ExtractedField<T = string | number | null> {
  value: T | null;
  confidence: number | null;
  source_evidence: string | null;
  missing: boolean;
  requires_verification: boolean;
}

export interface LineItem {
  id: string;
  description: string | null;
  quantity: number | null;
  unit_price: number | null;
  tax_rate: number | null;
  line_total: number | null;
  confidence: number | null;
  source_evidence: string | null;
  requires_verification: boolean;
}

export interface ExtractedInvoiceData {
  vendor_name: ExtractedField<string>;
  vendor_address: ExtractedField<string>;
  vendor_contact: ExtractedField<string>;
  invoice_number: ExtractedField<string>;
  invoice_date: ExtractedField<string>;
  due_date: ExtractedField<string>;
  po_number: ExtractedField<string>;
  currency: ExtractedField<string>;
  subtotal: ExtractedField<number>;
  tax_amount: ExtractedField<number>;
  discount: ExtractedField<number>;
  total_amount: ExtractedField<number>;
  amount_due: ExtractedField<number>;
  line_items: LineItem[];
  payment_terms: ExtractedField<string>;
  bank_details: ExtractedField<string>;
  other_references: ExtractedField<string>;
}

export interface ValidationIssue {
  id: string;
  code: string;
  category: string;
  severity: IssueSeverity;
  message: string;
  field_name: string | null;
  resolved: boolean;
  resolved_at: string | null;
}

export interface DuplicateMatch {
  matched_invoice_id: string;
  matched_invoice_number: string | null;
  matched_vendor_name: string | null;
  matched_invoice_date: string | null;
  matched_total_amount: number | null;
  duplicate_type: DuplicateType;
  reason: string;
  similarity_score: number;
}

export interface AuditEntry {
  timestamp: string;
  action: string;
  details: string;
}

export interface InvoiceRecord {
  id: string;
  filename: string;
  stored_filename: string;
  file_size: number;
  mime_type: string;
  page_count: number;
  extraction_method: string;
  ocr_confidence: number | null;
  raw_text: string | null;
  status: ProcessingStatus;
  overall_confidence: number;
  original_extraction: ExtractedInvoiceData | null;
  extracted_data: ExtractedInvoiceData;
  validation_issues: ValidationIssue[];
  duplicate_matches: DuplicateMatch[];
  duplicate_status: DuplicateType;
  extraction_error: string | null;
  verified_at: string | null;
  verified_by_note: string | null;
  audit_log: AuditEntry[];
  created_at: string;
  updated_at: string;
}

export interface InvoiceSummary {
  id: string;
  filename: string;
  invoice_number: string | null;
  vendor_name: string | null;
  invoice_date: string | null;
  due_date: string | null;
  currency: string | null;
  total_amount: number | null;
  status: ProcessingStatus;
  overall_confidence: number;
  duplicate_status: DuplicateType;
  unresolved_issues_count: number;
  extraction_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface DashboardStats {
  total_invoices: number;
  awaiting_review: number;
  needs_attention: number;
  ready_for_review: number;
  verified_invoices: number;
  potential_duplicates: number;
  extraction_errors: number;
  total_value_processed: number;
  status_distribution: { name: string; value: number }[];
  activity_by_date: { date: string; count: number }[];
  recent_invoices: InvoiceSummary[];
}
