import React from 'react';
import { AlertTriangle, CheckCircle2, Clock, Copy, XCircle } from 'lucide-react';
import type { DuplicateType, ProcessingStatus } from '../types';

export const StatusBadge: React.FC<{ status: ProcessingStatus }> = ({ status }) => {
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
        <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 ring-1 ring-inset ring-blue-600/20">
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

export const DuplicateBadge: React.FC<{ type: DuplicateType }> = ({ type }) => {
  if (type === 'none') return null;
  if (type === 'exact') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700 ring-1 ring-inset ring-rose-600/20">
        <Copy className="h-3 w-3" />
        Exact Duplicate
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-600/20">
      <Copy className="h-3 w-3" />
      Potential Duplicate
    </span>
  );
};
