import React from 'react';
import { AlertTriangle, CheckCircle2, Info, ShieldAlert, XCircle } from 'lucide-react';
import type { HealthInfo } from '../types';

interface Props {
  health: HealthInfo | null;
}

export const SettingsAboutView: React.FC<Props> = ({ health }) => {
  const renderProviderStatus = () => {
    if (!health) {
      return (
        <p className="mt-1 flex items-center gap-1.5 font-medium text-rose-700">
          <XCircle className="h-4 w-4" /> Unknown (Backend unreachable)
        </p>
      );
    }
    if (!health.ai_configured) {
      return (
        <p className="mt-1 flex items-center gap-1.5 font-medium text-amber-700">
          <AlertTriangle className="h-4 w-4" /> Not Configured (Set GEMINI_API_KEY in backend .env)
        </p>
      );
    }
    if (health.ai_reachable) {
      return (
        <p className="mt-1 flex items-center gap-1.5 font-medium text-emerald-700">
          <CheckCircle2 className="h-4 w-4" /> Configured &amp; Reachable ({health.llm_model})
        </p>
      );
    }
    return (
      <div className="mt-1 space-y-1">
        <p className="flex items-center gap-1.5 font-medium text-rose-700">
          <XCircle className="h-4 w-4" />
          {health.ai_status_label === 'quota_exceeded'
            ? 'Configured, but API Quota / Rate Limit Exceeded'
            : 'Configured, but Provider Error / Unreachable'}
        </p>
        {health.ai_error_detail && (
          <p className="text-xs text-slate-500">{health.ai_error_detail}</p>
        )}
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">System Configuration &amp; Health</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-sm">
          <div className="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-200">
            <p className="text-xs font-medium text-slate-500">Backend API Connectivity</p>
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
          <div className="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-200">
            <p className="text-xs font-medium text-slate-500">Google Gemini AI Provider</p>
            {renderProviderStatus()}
          </div>
        </div>
      </div>

      <div className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200 space-y-3">
        <div className="flex items-center gap-2">
          <Info className="h-5 w-5 text-indigo-600" />
          <h3 className="text-base font-semibold text-slate-900">About SmartDocs</h3>
        </div>
        <p className="text-sm text-slate-600">
          SmartDocs is an AI-powered invoice extraction and verification prototype built for city
          council accounts-payable teams. It combines local PDF text extraction / OCR, structured
          Google Gemini extraction, deterministic Python financial &amp; date validation, and
          duplicate invoice detection to reduce payment errors.
        </p>
      </div>

      <div className="rounded-xl bg-amber-50 p-5 ring-1 ring-amber-200 space-y-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-amber-900">
          <ShieldAlert className="h-4 w-4" />
          Security, Privacy &amp; Verification Notice
        </div>
        <ul className="list-disc pl-5 text-xs text-amber-800 space-y-1">
          <li>
            Uploaded documents are stored locally on the backend server with randomized filenames
            and served only through application API routes.
          </li>
          <li>
            Extracted document text is sent to the Google Gemini API during extraction; API keys
            are kept strictly on the backend and never exposed to the browser.
          </li>
          <li>
            SmartDocs is a prototype without user authentication; audit entries identify actions as
            performed by <em>Local Reviewer</em> or <em>System</em>.
          </li>
          <li>
            Marking an invoice as <strong>Verified</strong> confirms data accuracy within SmartDocs
            only and does <strong>not</strong> authorize or execute an actual payment.
          </li>
        </ul>
      </div>
    </div>
  );
};
