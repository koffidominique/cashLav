import React from 'react';
import { Building2, CheckCircle2, MapPin, Phone, ShieldCheck, Store } from 'lucide-react';
import { inputClassName, labelClassName, type OnboardingStep } from '../utils/loginViewConfig.ts';

interface Props {
  step: OnboardingStep;
  companyName: string;
  stationName: string;
  commune: string;
  stationAddress: string;
  stationPhone: string;
  onCompanyNameChange: (v: string) => void;
  onStationNameChange: (v: string) => void;
  onCommuneChange: (v: string) => void;
  onStationAddressChange: (v: string) => void;
  onStationPhoneChange: (v: string) => void;
  onEditStep: (step: OnboardingStep) => void;
}

export function OnboardingStepFields({
  step, companyName, stationName, commune, stationAddress, stationPhone,
  onCompanyNameChange, onStationNameChange, onCommuneChange,
  onStationAddressChange, onStationPhoneChange, onEditStep,
}: Props) {
  if (step === 0) {
    return (
      <div className="space-y-5">
        <label className={labelClassName}>
          Nom de l’entreprise
          <input
            autoComplete="organization" required minLength={2} maxLength={120}
            value={companyName} onChange={(e) => onCompanyNameChange(e.target.value)}
            placeholder="Ex. Ivoire Auto Wash" className={inputClassName}
          />
        </label>
        <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 px-4 py-3 text-xs leading-relaxed text-slate-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-400">
          Votre compte sera créé comme administrateur de cette entreprise.
        </div>
      </div>
    );
  }

  if (step === 1) {
    return (
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={labelClassName}>
            Nom de la station
            <input
              autoComplete="organization-title" required minLength={2} maxLength={120}
              value={stationName} onChange={(e) => onStationNameChange(e.target.value)}
              placeholder="Ex. Cocody Centre" className={inputClassName}
            />
          </label>
          <label className={labelClassName}>
            Commune
            <input
              autoComplete="address-level2" required minLength={2} maxLength={100}
              value={commune} onChange={(e) => onCommuneChange(e.target.value)}
              placeholder="Ex. Cocody" className={inputClassName}
            />
          </label>
        </div>
        <label className={labelClassName}>
          Adresse précise <span className="font-normal text-slate-400">(facultatif)</span>
          <input
            autoComplete="street-address" maxLength={200}
            value={stationAddress} onChange={(e) => onStationAddressChange(e.target.value)}
            placeholder="Rue, quartier ou repère" className={inputClassName}
          />
        </label>
        <label className={labelClassName}>
          Téléphone de la station <span className="font-normal text-slate-400">(facultatif)</span>
          <input
            type="tel" inputMode="tel" autoComplete="tel" maxLength={32}
            value={stationPhone} onChange={(e) => onStationPhoneChange(e.target.value)}
            placeholder="+225 07 00 00 00 00" className={inputClassName}
          />
        </label>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3 rounded-2xl border border-emerald-500/15 bg-emerald-500/[0.06] p-4 dark:bg-emerald-400/[0.06]">
        <div className="rounded-xl bg-emerald-500/15 p-2.5 text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="h-5 w-5" /></div>
        <div>
          <p className="text-sm font-semibold text-slate-900 dark:text-white">Tout est prêt</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">Vérifiez ces informations. Votre espace sera créé juste après confirmation.</p>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 dark:border-white/10 dark:bg-white/[0.03]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400"><Building2 className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />Entreprise</div>
            <button type="button" onClick={() => onEditStep(0)} className="min-h-8 text-xs font-semibold text-cyan-700 hover:underline dark:text-cyan-300">Modifier</button>
          </div>
          <p className="mt-4 break-words text-base font-bold text-slate-900 dark:text-white">{companyName.trim() || '—'}</p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 dark:border-white/10 dark:bg-white/[0.03]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400"><Store className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />Première station</div>
            <button type="button" onClick={() => onEditStep(1)} className="min-h-8 text-xs font-semibold text-cyan-700 hover:underline dark:text-cyan-300">Modifier</button>
          </div>
          <p className="mt-4 break-words text-base font-bold text-slate-900 dark:text-white">{stationName.trim() || '—'}</p>
          <div className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-400">
            <p className="flex items-start gap-2"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" /><span>{commune.trim() || 'Commune non renseignée'}{stationAddress.trim() ? ` · ${stationAddress.trim()}` : ''}</span></p>
            <p className="flex items-center gap-2"><Phone className="h-4 w-4 shrink-0 text-slate-400" /><span>{stationPhone.trim() || 'Téléphone non renseigné'}</span></p>
          </div>
        </div>
      </div>
      <div className="flex items-start gap-3 rounded-2xl bg-slate-900/[0.04] p-4 text-xs leading-relaxed text-slate-600 dark:bg-white/[0.04] dark:text-slate-400">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-cyan-600 dark:text-cyan-300" />
        <p>Vous serez administrateur de l’entreprise et rattaché à sa première station. Les informations sont transmises au serveur sécurisé pour créer votre espace.</p>
      </div>
    </div>
  );
}
