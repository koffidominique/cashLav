import React from 'react';
import { CheckCircle2, ShieldCheck, Sparkles } from 'lucide-react';

interface Props {
  isOnboarding: boolean;
  marketingCopy: { badge: string; title: string; body: string };
}

export function AuthHeroAside({ isOnboarding, marketingCopy }: Props) {
  return (
    <aside className="relative isolate flex min-h-[340px] flex-col justify-between overflow-hidden px-6 py-6 text-white sm:min-h-[390px] sm:px-10 sm:py-8 lg:sticky lg:top-0 lg:h-screen lg:min-h-0 lg:px-10 lg:py-10 xl:px-14 xl:py-12">
      <img
        src="/images/auth-wash-hero.jpg"
        alt=""
        aria-hidden="true"
        className="absolute inset-0 -z-20 h-full w-full object-cover object-[center_60%] lg:object-center"
      />
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-[#06101D]/95 via-[#06101D]/62 to-[#06101D]/35 lg:bg-gradient-to-br lg:from-[#06101D]/92 lg:via-[#06101D]/55 lg:to-[#06101D]/30" />
      <div aria-hidden="true" className="pointer-events-none absolute -right-32 top-1/4 -z-10 h-80 w-80 rounded-full border border-cyan-200/15 bg-cyan-200/[0.04] blur-[1px]" />

      <div className="relative z-10 flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/20 bg-white shadow-lg overflow-hidden">
          <img src="/images/washpilot-mark.png" alt="WashPilot" className="h-full w-full object-contain p-0.5" />
        </div>
        <div>
          <p className="font-display text-base font-extrabold tracking-tight">WashPilot</p>
          <p className="text-[11px] font-medium tracking-wide text-white/65">ERP · GESTION DE STATIONS</p>
        </div>
      </div>

      <div className="relative z-10 my-8 max-w-xl lg:my-0 lg:py-10">
        <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/20 bg-slate-950/25 px-3.5 py-2 text-[11px] font-semibold tracking-wide text-cyan-100 shadow-lg backdrop-blur-md">
          <Sparkles className="h-3.5 w-3.5" /> {marketingCopy.badge}
        </div>
        <h2 className="max-w-lg font-display text-[2rem] font-extrabold leading-[1.08] tracking-tight text-white sm:text-4xl xl:text-[3.25rem]">
          {marketingCopy.title}
        </h2>
        <p className="mt-4 max-w-lg text-sm leading-relaxed text-white/80 sm:text-base">
          {marketingCopy.body}
        </p>

        {isOnboarding ? (
          <div className="mt-7 flex max-w-lg items-start gap-4 rounded-2xl border border-white/15 bg-slate-950/20 p-4 backdrop-blur-md sm:p-5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-cyan-200/15 text-cyan-100">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-white">Votre espace en trois étapes</p>
              <p className="mt-1 text-xs leading-relaxed text-white/70">Entreprise, première station, puis vérification. Vous pourrez ajuster les informations plus tard.</p>
            </div>
          </div>
        ) : (
          <div className="mt-7 flex flex-wrap gap-2">
            {['Stations', 'Équipe', 'Opérations'].map((item) => (
              <span key={item} className="rounded-full border border-white/20 bg-slate-950/20 px-3 py-1.5 text-xs font-medium text-white/85 backdrop-blur-md">{item}</span>
            ))}
          </div>
        )}
      </div>

      <div className="relative z-10 flex items-center justify-between gap-3 border-t border-white/20 pt-4 text-[11px] text-white/70 sm:pt-5">
        <span className="tracking-wide">Votre activité, en toute clarté.</span>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-slate-950/20 px-2.5 py-1.5 backdrop-blur-md">
          <ShieldCheck className="h-3.5 w-3.5 text-cyan-200" /> Accès sécurisé
        </span>
      </div>
    </aside>
  );
}
