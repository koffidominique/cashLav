import { Building2, CheckCircle2, Store } from 'lucide-react';
import type { AuthSession } from '../types.ts';

export type LoginViewMode = 'login' | 'signup' | 'recover' | 'confirmation' | 'onboarding' | 'reset-password';
export type OnboardingStep = 0 | 1 | 2;

export interface LoginViewProps {
  configured: boolean;
  emailActionsReady?: boolean;
  signupReady?: boolean;
  configError?: string;
  onLogin: (session: AuthSession) => void;
  space?: 'app' | 'admin' | null;
}

export function isSignupPath(pathname: string): boolean {
  return pathname === '/inscription' || pathname === '/signup';
}

export const inputClassName =
  'mt-2 w-full min-h-[48px] rounded-2xl border border-slate-200/90 bg-white/90 px-4 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-cyan-400 focus:ring-4 focus:ring-cyan-400/15 dark:border-white/10 dark:bg-[#0B1220]/80 dark:text-white dark:placeholder:text-slate-500';
export const labelClassName = 'block text-[13px] font-semibold text-slate-700 dark:text-slate-200';

export const onboardingSteps = [
  {
    title: 'Créer votre entreprise',
    short: 'Entreprise',
    description: 'Donnez un nom à votre espace de gestion.',
    actionLabel: 'Continuer',
    icon: Building2,
  },
  {
    title: 'Ajouter votre première station',
    short: 'Station',
    description: 'Renseignez le lieu où démarre votre activité.',
    actionLabel: 'Continuer',
    icon: Store,
  },
  {
    title: 'Vérifier et créer',
    short: 'Récapitulatif',
    description: 'Contrôlez les informations avant de finaliser.',
    actionLabel: 'Créer mon espace',
    icon: CheckCircle2,
  },
] as const;

export function getViewTitle(view: LoginViewMode, isAdmin: boolean): string {
  if (isAdmin) return 'WashPilot SuperAdmin';
  if (view === 'signup') return 'Créer un compte';
  if (view === 'recover') return 'Récupérer votre compte';
  if (view === 'reset-password') return 'Choisir un nouveau mot de passe';
  if (view === 'confirmation') return 'Vérifiez votre boîte e-mail';
  return 'Bon retour';
}

export function getSubmitLabel(view: LoginViewMode, onboardingStep: OnboardingStep): string {
  if (view === 'signup') return 'Créer mon compte';
  if (view === 'recover') return 'Envoyer le lien de récupération';
  if (view === 'onboarding') return onboardingStep === 2 ? 'Créer mon espace' : 'Continuer';
  if (view === 'reset-password') return 'Enregistrer le nouveau mot de passe';
  return 'Accéder à mon espace';
}

export function getMarketingCopy(view: LoginViewMode, isAdmin: boolean, isOnboarding: boolean) {
  if (isAdmin) {
    return {
      badge: 'Console de la plateforme',
      title: 'Gardez une vue claire sur votre activité.',
      body: 'Un accès dédié pour superviser la plateforme et accompagner les équipes de vos stations.',
    };
  }
  if (isOnboarding) {
    return {
      badge: 'Votre espace · étape par étape',
      title: 'Un bon départ, sans complexité.',
      body: 'Définissez votre entreprise et votre première station. Votre espace de gestion prend forme en quelques étapes guidées.',
    };
  }
  if (view === 'signup') {
    return {
      badge: 'Bienvenue chez WashPilot',
      title: 'Votre activité mérite un espace à sa mesure.',
      body: 'Créez votre compte, puis configurez votre entreprise et votre première station dans un parcours guidé.',
    };
  }
  if (view === 'recover' || view === 'reset-password') {
    return {
      badge: 'Accès sécurisé',
      title: 'Retrouvez votre espace en toute confiance.',
      body: 'Quelques étapes simples pour récupérer l’accès et reprendre le suivi de votre activité.',
    };
  }
  if (view === 'confirmation') {
    return {
      badge: 'Vérification de votre adresse',
      title: 'Votre prochaine étape est dans votre boîte e-mail.',
      body: 'Confirmez votre adresse pour continuer la création de votre espace professionnel.',
    };
  }
  return {
    badge: 'Stations de lavage · Côte d’Ivoire',
    title: 'Votre station brille, votre gestion aussi.',
    body: 'Retrouvez tickets, équipes et caisse au même endroit, et pilotez chaque journée en toute clarté.',
  };
}
