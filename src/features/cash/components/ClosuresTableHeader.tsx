import React from 'react';

export function ClosuresTableHeader() {
  return (
            <thead>
              <tr className="border-b border-slate-100 dark:border-white/[0.08] text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-3 font-medium">Date & Horaires</th>
                <th className="py-2.5 pr-3 font-medium">Station</th>
                <th className="py-2.5 pr-3 font-medium">Responsable</th>
                <th className="py-2.5 pr-3 text-right font-medium">Entrées</th>
                <th className="py-2.5 pr-3 text-right font-medium">Sorties</th>
                <th className="py-2.5 pr-3 text-right font-medium">Théorique</th>
                <th className="py-2.5 pr-3 text-right font-medium">Compté</th>
                <th className="py-2.5 pr-3 text-right font-medium">Écart</th>
                <th className="py-2.5 text-right font-medium">Audit & Export</th>
              </tr>
            </thead>
  );
}
