import React from 'react';
import { ArrowRight, Check, Loader2, ShieldCheck } from 'lucide-react';
import type { PendingAuthTokens } from '../types.ts';
import { onboardingSteps, type OnboardingStep } from '../utils/loginViewConfig.ts';
import { OnboardingStepFields } from './OnboardingStepFields.tsx';

interface Props {
  onboardingStep: OnboardingStep;
  companyName: string;
  stationName: string;
  commune: string;
  stationAddress: string;
  stationPhone: string;
  busy: boolean;
  configured: boolean;
  signupReady: boolean;
  pendingTokens: PendingAuthTokens | null;
  error: string;
  onCompanyNameChange: (v: string) => void;
  onStationNameChange: (v: string) => void;
  onCommuneChange: (v: string) => void;
  onStationAddressChange: (v: string) => void;
  onStationPhoneChange: (v: string) => void;
  onStepChange: (step: OnboardingStep) => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
}

export function OnboardingStepperForm(props: Props) {
  const {
    onboardingStep, companyName, stationName, commune, busy,
    configured, signupReady, pendingTokens, error, onStepChange, onSubmit,
  } = props;

  return (
    <>
      <div className="mt-5">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-cyan-700 dark:text-cyan-300">Configuration guidée</p>
        <h1 className="mt-2 font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-3xl">Créons votre espace</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-500 dark:text-slate-400">Complétez ces étapes pour démarrer sereinement avec votre première station.</p>
      </div>
      <form onSubmit={onSubmit} className="mt-7">
        <div className="mb-5">
          <div className="flex items-center justify-between gap-3 text-xs sm:text-sm">
            <span className="text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-slate-900 dark:text-white">{onboardingStep}</span> sur {onboardingSteps.length} étapes terminées
            </span>
            <span className="shrink-0 font-medium text-slate-600 dark:text-slate-300">Étape {onboardingStep + 1} sur {onboardingSteps.length}</span>
          </div>
          <div
            role="progressbar"
            aria-label="Progression de l’onboarding"
            aria-valuemin={0}
            aria-valuemax={onboardingSteps.length}
            aria-valuenow={onboardingStep}
            aria-valuetext={`${onboardingStep} étape${onboardingStep === 1 ? '' : 's'} terminée${onboardingStep === 1 ? '' : 's'} sur ${onboardingSteps.length}`}
            className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/[0.07]"
          >
            <div className="h-full rounded-full bg-emerald-500 transition-all duration-500" style={{ width: `${(onboardingStep / onboardingSteps.length) * 100}%` }} />
          </div>
        </div>

        <div className="space-y-3">
          {onboardingSteps.map((step, index) => {
            const completed = index < onboardingStep;
            const active = index === onboardingStep;
            const StepIcon = step.icon;
            const completedSummary = index === 0 ? companyName.trim() : [stationName.trim(), commune.trim()].filter(Boolean).join(' · ');

            return (
              <section
                key={step.title}
                className={`rounded-2xl border p-4 transition-colors duration-200 ${active
                  ? 'border-cyan-500/35 bg-cyan-500/[0.06] dark:bg-cyan-400/[0.07]'
                  : completed
                    ? 'border-emerald-500/20 bg-emerald-500/[0.03] dark:bg-emerald-400/[0.04]'
                    : 'border-slate-200/80 bg-white/70 dark:border-white/10 dark:bg-white/[0.02]'
                  }`}
              >
                <div className="flex gap-3">
                  <div className="mt-0.5 shrink-0">
                    <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold ${completed
                      ? 'bg-emerald-500 text-white'
                      : active
                        ? 'bg-cyan-500 text-white'
                        : 'bg-slate-100 text-slate-400 dark:bg-white/[0.06] dark:text-slate-500'
                      }`}>
                      {completed ? <Check aria-hidden="true" className="h-4 w-4" /> : index + 1}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <p className={`font-semibold leading-6 ${completed ? 'text-slate-500 line-through dark:text-slate-400' : active ? 'text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400'}`}>
                          {step.title}
                        </p>
                        <p className={`mt-0.5 text-sm leading-5 ${active ? 'text-slate-600 dark:text-slate-400' : 'text-slate-500/70 dark:text-slate-500'}`}>
                          {step.description}
                        </p>
                      </div>
                      <StepIcon aria-hidden="true" className={`mt-0.5 h-5 w-5 shrink-0 ${completed ? 'text-emerald-500/60' : active ? 'text-cyan-600 dark:text-cyan-300' : 'text-slate-400/60 dark:text-slate-500/60'}`} />
                    </div>

                    {completed && (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-3 dark:border-white/10">
                        <p className="min-w-0 flex-1 truncate text-sm font-medium text-slate-600 dark:text-slate-300">{completedSummary || 'Informations renseignées'}</p>
                        <button
                          type="button" onClick={() => onStepChange(index as OnboardingStep)} disabled={busy}
                          aria-label={`Modifier ${step.short.toLowerCase()}`}
                          className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-cyan-700 transition hover:bg-cyan-500/10 disabled:cursor-not-allowed disabled:opacity-50 dark:text-cyan-300"
                        >
                          Modifier <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}

                    {active && (
                      <div aria-live="polite" className="mt-4 border-t border-slate-200/80 pt-4 dark:border-white/10">
                        <OnboardingStepFields
                          step={onboardingStep} companyName={companyName} stationName={stationName}
                          commune={commune} stationAddress={props.stationAddress} stationPhone={props.stationPhone}
                          onCompanyNameChange={props.onCompanyNameChange} onStationNameChange={props.onStationNameChange}
                          onCommuneChange={props.onCommuneChange} onStationAddressChange={props.onStationAddressChange}
                          onStationPhoneChange={props.onStationPhoneChange} onEditStep={onStepChange}
                        />
                        {error && <p role="alert" className="mt-5 rounded-2xl border border-rose-500/20 bg-rose-500/10 p-4 text-sm leading-relaxed text-rose-600 dark:text-rose-300">{error}</p>}
                        <button
                          type="submit" disabled={busy || !configured || (index === 2 && (!signupReady || !pendingTokens))}
                          className="group mt-5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-cyan-400 px-4 text-sm font-bold text-slate-950 shadow-lg shadow-cyan-950/10 transition hover:-translate-y-0.5 hover:bg-cyan-300 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto"
                        >
                          {busy ? (
                            <><Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />Création en cours…</>
                          ) : (
                            <>
                              <StepIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
                              {step.actionLabel}
                              {index === 2 ? <Check aria-hidden="true" className="h-4 w-4" /> : <ArrowRight aria-hidden="true" className="h-4 w-4 transition group-hover:translate-x-0.5" />}
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            );
          })}
        </div>
        <p className="mt-5 flex items-center justify-center gap-2 text-center text-[11px] leading-relaxed text-slate-400">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" /> Connexion sécurisée · Vos informations restent confidentielles
        </p>
      </form>
    </>
  );
}
