import React from 'react';
import { CheckCircle2, Info, ShieldAlert, XCircle } from 'lucide-react';

interface Props {
  health: {
    status: string;
    ai_configured: boolean;
    llm_model: string;
    max_upload_size_mb: number;
  } | null;
}

export const SettingsAboutView: React.FC<Props> = ({ health }) => {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">System Configuration</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-sm">
          <div className="rounded-lg bg-slate-50 p-4">
            <p className="text-xs font-medium text-slate-500">Backend API Status</p>
            <p className="mt-1 flex items-center gap-1.5 font-medium text-slate-900">
              {health?.status === 'ok' ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" /> Connected
                </>
              ) : (
                <>
                  <XCircle className="h-4 w-4 text-rose-600" /> Unavailable
                </>
              )}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 p-4">
            <p className="text-xs font-medium text-slate-500">AI Extraction Provider</p>
            <p className="mt-1 flex items-center gap-1.5 font-medium text-slate-900">
              {health?.ai_configured ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" /> Configured ({health.llm_model})
                </>
              ) : (
                <>
                  <XCircle className="h-4 w-4 text-amber-600" /> Not Configured (Set GEMINI_API_KEY)
                </>
              )}
            </p>
          </div>
        </div>
      </div>

      <div className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200 space-y-3">
        <div className="flex items-center gap-2">
          <Info className="h-5 w-5 text-indigo-600" />
          <h3 className="text-base font-semibold text-slate-900">About SmartDocs</h3>
        </div>
        <p className="text-sm text-slate-600">
          SmartDocs is an AI-powered invoice extraction and verification system built for city
          council accounts teams. It combines PDF/OCR text extraction, structured LLM extraction,
          deterministic financial &amp; date validation, and duplicate detection to prevent
          incorrect or duplicate payments.
        </p>
      </div>

      <div className="rounded-xl bg-amber-50 p-5 ring-1 ring-amber-200 space-y-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-amber-900">
          <ShieldAlert className="h-4 w-4" />
          Security &amp; Verification Notice
        </div>
        <p className="text-xs text-amber-800">
          Uploaded invoices are stored locally on the server with randomized filenames and are not
          exposed publicly. Extracted text is sent to the configured AI provider when processing.
          Human verification in SmartDocs confirms data accuracy only and does not authorize
          payment.
        </p>
      </div>
    </div>
  );
};
