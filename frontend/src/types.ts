export type ProcessingStatus =
  | 'Ready for Review'
  | 'Needs Attention'
  | 'Verified'
  | 'Extraction Error';

export type ProcessingOutcome =
  | 'extracted'
  | 'partial'
  | 'extraction_failed'
  | 'unsupported_document'
  | 'not_an_invoice';

export type IssueSeverity = 'high' | 'medium' | 'low';
export type ValidationCheckStatus = 'passed' | 'warning' | 'failed' | 'not_checkable';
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
  check_status: ValidationCheckStatus;
  message: string;
  field_name: string | null;
  expected_value: string | null;
  actual_value: string | null;
  recommended_action: string | null;
  resolved: boolean;
  resolved_at: string | null;
  resolution_note: string | null;
}

export interface DuplicateMatch {
  matched_invoice_id: string;
  matched_invoice_number: string | null;
  matched_vendor_name: string | null;
  matched_invoice_date: string | null;
  matched_total_amount: number | null;
  duplicate_type: DuplicateType;
  reason: string;
  matching_fields: string[];
  similarity_score: number;
}

export interface AuditEntry {
  timestamp: string;
  actor: string;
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
  processing_outcome: ProcessingOutcome;
  document_type_reason: string | null;
  overall_confidence: number | null;
  original_extraction: ExtractedInvoiceData | null;
  extracted_data: ExtractedInvoiceData;
  validation_issues: ValidationIssue[];
  duplicate_matches: DuplicateMatch[];
  duplicate_status: DuplicateType;
  duplicate_resolved: boolean;
  duplicate_resolution_note: string | null;
  duplicate_resolved_at: string | null;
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
  processing_outcome: ProcessingOutcome;
  overall_confidence: number | null;
  duplicate_status: DuplicateType;
  duplicate_resolved: boolean;
  unresolved_issues_count: number;
  failed_checks_count: number;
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
  exact_duplicates: number;
  potential_only_duplicates: number;
  extraction_errors: number;
  total_value_processed: number;
  total_value_excluding_duplicates: number;
  status_distribution: { name: string; value: number }[];
  activity_by_date: { date: string; count: number }[];
  recent_invoices: InvoiceSummary[];
  attention_invoices: InvoiceSummary[];
}

export interface HealthInfo {
  status: string;
  ai_configured: boolean;
  ai_reachable: boolean;
  ai_status_label: string;
  ai_error_detail: string | null;
  llm_model: string;
  max_upload_size_mb: number;
}
