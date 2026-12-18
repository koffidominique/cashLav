import React from 'react';
import { ArrowLeft, KeyRound, Loader2, LockKeyhole, LogIn, Mail, ShieldCheck, UserRoundPlus } from 'lucide-react';
import { inputClassName, labelClassName, type LoginViewMode } from '../utils/loginViewConfig.ts';

interface Props {
  view: LoginViewMode;
  title: string;
  submitLabel: string;
  isAdmin: boolean;
  configured: boolean;
  emailActionsReady: boolean;
  signupReady: boolean;
  busy: boolean;
  error: string;
  email: string;
  password: string;
  passwordConfirmation: string;
  fullName: string;
  onEmailChange: (v: string) => void;
  onPasswordChange: (v: string) => void;
  onPasswordConfirmationChange: (v: string) => void;
  onFullNameChange: (v: string) => void;
  onChangeView: (next: LoginViewMode) => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
}

export function AuthCredentialsForm({
  view, title, submitLabel, isAdmin, configured, emailActionsReady, signupReady,
  busy, error, email, password, passwordConfirmation, fullName,
  onEmailChange, onPasswordChange, onPasswordConfirmationChange, onFullNameChange,
  onChangeView, onSubmit,
}: Props) {
  const showPasswordFields = view === 'login' || view === 'signup' || view === 'reset-password';
  const showSubmit = view !== 'confirmation';

  return (
    <>
      <div className="mb-7 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className={`flex h-12 w-12 items-center justify-center rounded-2xl overflow-hidden ${isAdmin ? 'bg-rose-500/15 text-rose-500' : 'bg-white border border-slate-200 dark:border-white/10'}`}>
            {isAdmin ? <ShieldCheck className="h-6 w-6" /> : view === 'recover' || view === 'reset-password' ? <LockKeyhole className="h-6 w-6 text-cyan-700 dark:text-cyan-300" /> : <img src="/images/washpilot-mark.png" alt="" className="h-full w-full object-contain p-0.5" />}
          </div>
          <div>
            <p className="font-display text-xs font-extrabold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">{isAdmin ? 'Console plateforme' : 'WashPilot ERP'}</p>
            <h1 className="mt-1 font-display text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">{title}</h1>
          </div>
        </div>
        {view !== 'login' && view !== 'confirmation' && (
          <button type="button" onClick={() => onChangeView('login')} aria-label="Retour à la connexion" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/[0.06]">
            <ArrowLeft className="h-4 w-4" />
          </button>
        )}
      </div>

      {view === 'confirmation' ? (
        <div className="space-y-5">
          <div className="rounded-2xl border border-cyan-500/15 bg-cyan-500/[0.06] p-5 dark:bg-cyan-400/[0.06]">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-500/15 text-cyan-700 dark:text-cyan-300"><Mail className="h-6 w-6" /></div>
            <h2 className="mt-4 font-display text-lg font-bold text-slate-900 dark:text-white">Un dernier clic pour valider votre adresse</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">Ouvrez le lien de confirmation envoyé à l’adresse renseignée. Une fois confirmée, vous pourrez compléter les informations de votre entreprise et de votre première station.</p>
            {email && <p className="mt-3 break-all rounded-xl bg-white/70 px-3 py-2 text-xs font-semibold text-slate-700 dark:bg-white/[0.05] dark:text-slate-200">{email}</p>}
          </div>
          <button type="button" onClick={() => onChangeView('login')} className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-slate-200/80 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.04]">
            <ArrowLeft className="h-4 w-4" /> Retour à la connexion
          </button>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-5">
          {view === 'login' && <p className="text-sm leading-relaxed text-slate-500 dark:text-slate-400">Connectez-vous pour retrouver le suivi de vos stations et de vos opérations.</p>}
          {view === 'signup' && <p className="text-sm leading-relaxed text-slate-500 dark:text-slate-400">Créez votre compte administrateur. Vous configurerez votre entreprise juste après la confirmation par e-mail.</p>}
          {view === 'recover' && <p className="text-sm leading-relaxed text-slate-500 dark:text-slate-400">Saisissez l’adresse associée à votre compte. Si elle existe, nous vous enverrons un lien sécurisé.</p>}
          {view === 'reset-password' && (
            <div className="flex items-start gap-3 rounded-2xl border border-emerald-500/15 bg-emerald-500/[0.06] p-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-300" />
              Le lien de récupération a été vérifié. Choisissez un mot de passe que vous n’utilisez pas ailleurs.
            </div>
          )}

          {view === 'signup' && (
            <label className={labelClassName}>
              Nom complet
              <input autoComplete="name" required minLength={2} maxLength={120} value={fullName} onChange={(e) => onFullNameChange(e.target.value)} placeholder="Ex. Awa Koné" className={inputClassName} />
            </label>
          )}
          {(view === 'login' || view === 'signup' || view === 'recover') && (
            <label className={labelClassName}>
              Adresse e-mail
              <input type="email" autoComplete="email" required maxLength={254} value={email} onChange={(e) => onEmailChange(e.target.value)} placeholder="vous@entreprise.ci" className={inputClassName} />
            </label>
          )}
          {showPasswordFields && (
            <>
              <label className={labelClassName}>
                {view === 'reset-password' ? 'Nouveau mot de passe' : 'Mot de passe'}
                <input type="password" autoComplete={view === 'login' ? 'current-password' : 'new-password'} required minLength={view === 'login' ? 1 : 5} maxLength={256} value={password} onChange={(e) => onPasswordChange(e.target.value)} className={inputClassName} />
                {view !== 'login' && <span className="mt-2 block text-xs font-normal text-slate-500 dark:text-slate-400">5 caractères minimum.</span>}
              </label>
              {(view === 'signup' || view === 'reset-password') && (
                <label className={labelClassName}>
                  Confirmer le mot de passe
                  <input type="password" autoComplete="new-password" required minLength={5} maxLength={256} value={passwordConfirmation} onChange={(e) => onPasswordConfirmationChange(e.target.value)} className={inputClassName} />
                </label>
              )}
            </>
          )}
          {error && <p role="alert" className="rounded-2xl border border-rose-500/20 bg-rose-500/10 p-4 text-sm leading-relaxed text-rose-600 dark:text-rose-300">{error}</p>}
          {showSubmit && (
            <button
              type="submit"
              disabled={busy || !configured || (view === 'signup' && (!emailActionsReady || !signupReady)) || (view === 'recover' && !emailActionsReady)}
              className={`group flex w-full min-h-[50px] items-center justify-center gap-2 rounded-2xl ${isAdmin ? 'bg-rose-500 hover:bg-rose-400' : 'bg-cyan-400 hover:bg-cyan-300'} px-5 text-sm font-bold text-slate-950 shadow-lg shadow-cyan-950/10 transition hover:-translate-y-0.5 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-45`}
            >
              {busy ? <><Loader2 className="h-4 w-4 animate-spin" />Veuillez patienter…</> : view === 'signup' ? <><UserRoundPlus className="h-4 w-4" />{submitLabel}</> : view === 'recover' ? <><Mail className="h-4 w-4" />{submitLabel}</> : view === 'reset-password' ? <><KeyRound className="h-4 w-4" />{submitLabel}</> : <><LogIn className="h-4 w-4" />{submitLabel}</>}
            </button>
          )}
          {view === 'login' && !isAdmin && (
            <div className="flex items-center justify-between gap-3 border-t border-slate-200/80 pt-4 text-sm dark:border-white/10">
              <button type="button" onClick={() => onChangeView('signup')} className="font-semibold text-cyan-700 hover:text-cyan-600 hover:underline dark:text-cyan-300">Créer un compte</button>
              {emailActionsReady && <button type="button" onClick={() => onChangeView('recover')} className="text-slate-500 hover:text-slate-800 hover:underline dark:text-slate-400 dark:hover:text-white">Mot de passe oublié ?</button>}
            </div>
          )}
          {view === 'login' && isAdmin && emailActionsReady && (
            <div className="text-right text-sm">
              <button type="button" onClick={() => onChangeView('recover')} className="text-slate-500 hover:underline dark:text-slate-400">Mot de passe oublié ?</button>
            </div>
          )}
          {(view === 'signup' || view === 'recover') && (
            <button type="button" onClick={() => onChangeView('login')} className="flex w-full min-h-[40px] items-center justify-center gap-2 text-sm text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white">
              <ArrowLeft className="h-4 w-4" /> Retour à la connexion
            </button>
          )}
        </form>
      )}

      <div className="mt-7 flex items-center justify-center gap-2 border-t border-slate-200/80 pt-5 text-[11px] text-slate-400 dark:border-white/10 dark:text-slate-500">
        <ShieldCheck className="h-3.5 w-3.5" /> Accès sécurisé par authentification
      </div>
    </>
  );
}
