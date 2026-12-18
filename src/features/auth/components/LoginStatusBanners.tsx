import React from 'react';
import type { LoginViewMode } from '../utils/loginViewConfig.ts';

interface Props {
  configured: boolean;
  emailActionsReady: boolean;
  signupReady: boolean;
  configError: string;
  view: LoginViewMode;
  isAdmin: boolean;
  notice: string;
}

export function LoginStatusBanners({
  configured,
  emailActionsReady,
  signupReady,
  configError,
  view,
  isAdmin,
  notice,
}: Props) {
  return (
    <div className="space-y-3">
      {!configured && !configError && (
        <p role="status" className="rounded-2xl border border-amber-500/20 bg-amber-500/10 p-4 text-sm leading-relaxed text-amber-700 dark:text-amber-200">
          L’authentification n’est pas configurée côté serveur. Aucun espace de démonstration n’est disponible ; contactez l’administrateur.
        </p>
      )}
      {configError && (
        <p role="alert" className="rounded-2xl border border-rose-500/20 bg-rose-500/10 p-4 text-sm leading-relaxed text-rose-600 dark:text-rose-300">
          {configError}
        </p>
      )}
      {configured && !emailActionsReady && view === 'login' && !isAdmin && (
        <p role="status" className="rounded-2xl border border-amber-500/20 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-700 dark:text-amber-200">
          La connexion reste disponible, mais les e-mails d’inscription et de récupération attendent une URL de redirection valide.
        </p>
      )}
      {configured && !signupReady && (view === 'login' || view === 'onboarding') && !isAdmin && (
        <p role="status" className="rounded-2xl border border-amber-500/20 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-700 dark:text-amber-200">
          {emailActionsReady
            ? 'L’inscription est temporairement indisponible : l’URL de redirection, le schéma ERP et le forfait de démarrage doivent être vérifiés.'
            : 'La création de votre espace attend la configuration du callback e-mail, des migrations ERP et du forfait de démarrage.'}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-2xl border border-emerald-500/20 bg-emerald-500/10 p-4 text-sm leading-relaxed text-emerald-700 dark:text-emerald-200">
          {notice}
        </p>
      )}
    </div>
  );
}
