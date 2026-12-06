from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class ProcessingStatus(str, Enum):
    READY_FOR_REVIEW = "Ready for Review"
    NEEDS_ATTENTION = "Needs Attention"
    VERIFIED = "Verified"
    EXTRACTION_ERROR = "Extraction Error"


class IssueSeverity(str, Enum):
    HIGH = "high"
    MEDIUM = "medium"
    LOW = "low"


class DuplicateType(str, Enum):
    NONE = "none"
    EXACT = "exact"
    POTENTIAL = "potential"


class ExtractedField(BaseModel):
    value: Optional[Any] = None
    confidence: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    source_evidence: Optional[str] = None
    missing: bool = False
    requires_verification: bool = False


class LineItem(BaseModel):
    id: str
    description: Optional[str] = None
    quantity: Optional[float] = None
    unit_price: Optional[float] = None
    tax_rate: Optional[float] = None
    line_total: Optional[float] = None
    confidence: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    source_evidence: Optional[str] = None
    requires_verification: bool = False


class ExtractedInvoiceData(BaseModel):
    # Invoice information
    vendor_name: ExtractedField = Field(default_factory=ExtractedField)
    vendor_address: ExtractedField = Field(default_factory=ExtractedField)
    vendor_contact: ExtractedField = Field(default_factory=ExtractedField)
    invoice_number: ExtractedField = Field(default_factory=ExtractedField)
    invoice_date: ExtractedField = Field(default_factory=ExtractedField)
    due_date: ExtractedField = Field(default_factory=ExtractedField)
    po_number: ExtractedField = Field(default_factory=ExtractedField)
    currency: ExtractedField = Field(default_factory=ExtractedField)

    # Financial information
    subtotal: ExtractedField = Field(default_factory=ExtractedField)
    tax_amount: ExtractedField = Field(default_factory=ExtractedField)
    discount: ExtractedField = Field(default_factory=ExtractedField)
    total_amount: ExtractedField = Field(default_factory=ExtractedField)
    amount_due: ExtractedField = Field(default_factory=ExtractedField)

    # Line items
    line_items: List[LineItem] = Field(default_factory=list)

    # Additional information
    payment_terms: ExtractedField = Field(default_factory=ExtractedField)
    bank_details: ExtractedField = Field(default_factory=ExtractedField)
    other_references: ExtractedField = Field(default_factory=ExtractedField)


class ValidationIssue(BaseModel):
    id: str
    code: str
    category: str  # required_field | financial | date | duplicate | confidence | extraction
    severity: IssueSeverity
    message: str
    field_name: Optional[str] = None
    resolved: bool = False
    resolved_at: Optional[datetime] = None


class DuplicateMatch(BaseModel):
    matched_invoice_id: str
    matched_invoice_number: Optional[str] = None
    matched_vendor_name: Optional[str] = None
    matched_invoice_date: Optional[str] = None
    matched_total_amount: Optional[float] = None
    duplicate_type: DuplicateType
    reason: str
    similarity_score: float = Field(ge=0.0, le=1.0)


class AuditEntry(BaseModel):
    timestamp: datetime
    action: str
    details: str


class InvoiceRecord(BaseModel):
    id: str
    filename: str
    stored_filename: str
    file_size: int
    mime_type: str
    page_count: int = 1
    extraction_method: str = "pdf_text"  # pdf_text | ocr | failed
    ocr_confidence: Optional[float] = None
    raw_text: Optional[str] = None

    status: ProcessingStatus = ProcessingStatus.NEEDS_ATTENTION
    overall_confidence: float = 0.0

    # Original AI extraction preserved separately from clerk-corrected values
    original_extraction: Optional[ExtractedInvoiceData] = None
    extracted_data: ExtractedInvoiceData = Field(default_factory=ExtractedInvoiceData)

    validation_issues: List[ValidationIssue] = Field(default_factory=list)
    duplicate_matches: List[DuplicateMatch] = Field(default_factory=list)
    duplicate_status: DuplicateType = DuplicateType.NONE

    extraction_error: Optional[str] = None
    verified_at: Optional[datetime] = None
    verified_by_note: Optional[str] = None
    audit_log: List[AuditEntry] = Field(default_factory=list)

    created_at: datetime
    updated_at: datetime


class InvoiceSummary(BaseModel):
    id: str
    filename: str
    invoice_number: Optional[str] = None
    vendor_name: Optional[str] = None
    invoice_date: Optional[str] = None
    due_date: Optional[str] = None
    currency: Optional[str] = None
    total_amount: Optional[float] = None
    status: ProcessingStatus
    overall_confidence: float
    duplicate_status: DuplicateType
    unresolved_issues_count: int
    extraction_error: Optional[str] = None
    created_at: datetime
    updated_at: datetime


class InvoiceUpdateRequest(BaseModel):
    extracted_data: ExtractedInvoiceData


class ResolveIssueRequest(BaseModel):
    resolved: bool = True


class VerifyInvoiceRequest(BaseModel):
    note: Optional[str] = None


class DashboardStats(BaseModel):
    total_invoices: int
    awaiting_review: int
    needs_attention: int
    ready_for_review: int
    verified_invoices: int
    potential_duplicates: int
    extraction_errors: int
    total_value_processed: float
    status_distribution: List[Dict[str, Any]]
    activity_by_date: List[Dict[str, Any]]
    recent_invoices: List[InvoiceSummary]
