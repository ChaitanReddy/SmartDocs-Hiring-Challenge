import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  FileWarning,
  HelpCircle,
  XCircle,
} from 'lucide-react';
import type {
  DuplicateType,
  ProcessingOutcome,
  ProcessingStatus,
  ValidationCheckStatus,
} from '../types';

export const StatusBadge: React.FC<{
  status: ProcessingStatus;
  outcome?: ProcessingOutcome;
}> = ({ status, outcome }) => {
  if (outcome === 'not_an_invoice') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 ring-1 ring-inset ring-rose-600/20">
        <FileWarning className="h-3.5 w-3.5" />
        Not an Invoice
      </span>
    );
  }
  switch (status) {
    case 'Verified':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
          <CheckCircle2 className="h-3.5 w-3.5" />
          Verified
        </span>
      );
    case 'Ready for Review':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 ring-1 ring-inset ring-indigo-600/20">
          <Clock className="h-3.5 w-3.5" />
          Ready for Review
        </span>
      );
    case 'Needs Attention':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-600/20">
          <AlertTriangle className="h-3.5 w-3.5" />
          Needs Attention
        </span>
      );
    case 'Extraction Error':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 ring-1 ring-inset ring-rose-600/20">
          <XCircle className="h-3.5 w-3.5" />
          Extraction Error
        </span>
      );
  }
};

export const DuplicateBadge: React.FC<{
  type: DuplicateType;
  resolved?: boolean;
}> = ({ type, resolved }) => {
  if (type === 'none') return null;
  if (type === 'exact') {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
          resolved
            ? 'bg-slate-100 text-slate-600 ring-slate-300'
            : 'bg-rose-50 text-rose-700 ring-rose-600/20'
        }`}
      >
        <Copy className="h-3 w-3" />
        {resolved ? 'Exact Dup (Resolved)' : 'Exact Duplicate'}
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
        resolved
          ? 'bg-slate-100 text-slate-600 ring-slate-300'
          : 'bg-amber-50 text-amber-800 ring-amber-600/20'
      }`}
    >
      <Copy className="h-3 w-3" />
      {resolved ? 'Potential Dup (Resolved)' : 'Potential Duplicate'}
    </span>
  );
};

export const CheckStatusBadge: React.FC<{ checkStatus: ValidationCheckStatus }> = ({
  checkStatus,
}) => {
  switch (checkStatus) {
    case 'passed':
      return (
        <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-800">
          <CheckCircle2 className="h-3 w-3" />
          Passed
        </span>
      );
    case 'warning':
      return (
        <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-800">
          <AlertTriangle className="h-3 w-3" />
          Warning
        </span>
      );
    case 'not_checkable':
      return (
        <span className="inline-flex items-center gap-1 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-700">
          <HelpCircle className="h-3 w-3" />
          Not Checkable
        </span>
      );
    case 'failed':
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-rose-800">
          <XCircle className="h-3 w-3" />
          Failed
        </span>
      );
  }
};
