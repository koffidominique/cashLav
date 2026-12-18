import React from 'react';
import { Calendar } from 'lucide-react';

export function ClosureDateField({ label, ariaLabel, value, onChange }: {
  label: string; ariaLabel: string; value: string; onChange: (value: string) => void;
}) {
  return (
    <div className="lg:col-span-2">
      <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">{label}</label>
      <div className="relative">
        <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input type="date" value={value} onChange={(e) => onChange(e.target.value)} aria-label={ariaLabel}
          className="w-full min-h-[40px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub pl-8 pr-2.5 text-xs font-mono text-slate-900 dark:text-white" />
      </div>
    </div>
  );
}
