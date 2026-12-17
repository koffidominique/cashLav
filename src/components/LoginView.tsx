import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ChevronLeft,
  Droplets,
  KeyRound,
  LockKeyhole,
  LogIn,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Sparkles,
  Store,
  Sun,
  UserRoundPlus,
  Loader2,
} from 'lucide-react';
import {
  completeOnboarding,
  login,
  logout,
  requestPasswordReset,
  signUp,
  updatePassword,
  type AuthSession,
  type PendingAuthTokens,
} from '../lib/auth.ts';

type LoginViewMode = 'login' | 'signup' | 'recover' | 'confirmation' | 'onboarding' | 'reset-password';
type OnboardingStep = 0 | 1 | 2;

interface LoginViewProps {
  configured: boolean;
  emailActionsReady?: boolean;
  signupReady?: boolean;
  configError?: string;
  onLogin: (session: AuthSession) => void;
  onDemoMode?: () => void;
  space?: 'app' | 'admin' | null;
}

const PENDING_SIGNUP_KEY = 'ivoirewash_pending_signup_tokens_v1';
const PENDING_RECOVERY_KEY = 'ivoirewash_pending_recovery_token_v1';

function isSignupPath(pathname: string): boolean {
  return pathname === '/inscription' || pathname === '/signup';
}

const inputClassName =
  'mt-2 w-full min-h-[48px] rounded-2xl border border-slate-200/90 bg-white/90 px-4 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-cyan-400 focus:ring-4 focus:ring-cyan-400/15 dark:border-white/10 dark:bg-[#0B1220]/80 dark:text-white dark:placeholder:text-slate-500';
const labelClassName = 'block text-[13px] font-semibold text-slate-700 dark:text-slate-200';

const onboardingSteps = [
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

function isPendingAuthTokens(value: unknown): value is PendingAuthTokens {
  return (
    typeof value === 'object' && value !== null &&
    typeof (value as PendingAuthTokens).accessToken === 'string' &&
    (value as PendingAuthTokens).accessToken.length > 0 &&
    (value as PendingAuthTokens).accessToken.length <= 8192 &&
    typeof (value as PendingAuthTokens).refreshToken === 'string' &&
    (value as PendingAuthTokens).refreshToken.length > 0 &&
    (value as PendingAuthTokens).refreshToken.length <= 4096
  );
}

function readPendingAuthTokens(): PendingAuthTokens | null {
  try {
    const raw = sessionStorage.getItem(PENDING_SIGNUP_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (isPendingAuthTokens(parsed)) return parsed;
    sessionStorage.removeItem(PENDING_SIGNUP_KEY);
  } catch {
    // Session storage may be unavailable in a strict privacy context.
  }
  return null;
}

function storePendingAuthTokens(tokens: PendingAuthTokens): void {
  try {
    sessionStorage.setItem(PENDING_SIGNUP_KEY, JSON.stringify(tokens));
  } catch {
    // The in-memory flow still works when browser storage is disabled.
  }
}

function clearPendingAuthTokens(): void {
  try {
    sessionStorage.removeItem(PENDING_SIGNUP_KEY);
  } catch {
    // Ignore storage failures while clearing short-lived credentials.
  }
}

function storePendingRecoveryToken(token: string): void {
  try {
    sessionStorage.setItem(PENDING_RECOVERY_KEY, token);
  } catch {
    // The in-memory flow still works when browser storage is disabled.
  }
}

function readPendingRecoveryToken(): string {
  try {
    const token = sessionStorage.getItem(PENDING_RECOVERY_KEY) ?? '';
    return token.length <= 8192 ? token : '';
  } catch {
    return '';
  }
}

function clearPendingRecoveryToken(): void {
  try {
    sessionStorage.removeItem(PENDING_RECOVERY_KEY);
  } catch {
    // Ignore storage failures while clearing short-lived credentials.
  }
}

export function LoginView({
  configured,
  emailActionsReady = false,
  signupReady = false,
  configError = '',
  onLogin,
  onDemoMode,
  space,
}: LoginViewProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const [view, setView] = useState<LoginViewMode>(() => isSignupPath(location.pathname) ? 'signup' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [fullName, setFullName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [stationName, setStationName] = useState('');
  const [commune, setCommune] = useState('');
  const [stationAddress, setStationAddress] = useState('');
  const [stationPhone, setStationPhone] = useState('');
  const [onboardingStep, setOnboardingStep] = useState<OnboardingStep>(0);
  const [pendingTokens, setPendingTokens] = useState<PendingAuthTokens | null>(null);
  const [recoveryAccessToken, setRecoveryAccessToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const isAdmin = space === 'admin';
  const isOnboarding = view === 'onboarding';

  useEffect(() => {
    if (isSignupPath(location.pathname) && view === 'login') setView('signup');
    else if (location.pathname === '/' && (view === 'signup' || view === 'confirmation')) setView('login');
  }, [location.pathname, view]);

  useEffect(() => {
    const hash = window.location.hash;
    const query = new URLSearchParams(window.location.search);
    const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
    const callbackKeys = ['access_token', 'refresh_token', 'error', 'error_description', 'type'];
    const hasCallback = callbackKeys.some((key) => params.has(key) || query.has(key));

    if (hasCallback) {
      const authError = params.get('error_description') || query.get('error_description');
      const accessToken = params.get('access_token') || query.get('access_token') || '';
      const refreshToken = params.get('refresh_token') || query.get('refresh_token') || '';
      const authType = params.get('type') || query.get('type');

      if (authError || params.get('error') || query.get('error')) {
        clearPendingAuthTokens();
        clearPendingRecoveryToken();
        setError('Le lien e-mail est invalide ou a expiré. Demandez un nouveau lien puis réessayez.');
      } else if (authType === 'recovery' && accessToken) {
        clearPendingAuthTokens();
        setPendingTokens(null);
        setRecoveryAccessToken(accessToken);
        storePendingRecoveryToken(accessToken);
        setView('reset-password');
        setNotice('Choisissez un nouveau mot de passe pour sécuriser votre compte.');
      } else if (authType === 'signup' && accessToken && refreshToken) {
        clearPendingRecoveryToken();
        setRecoveryAccessToken('');
        const tokens = { accessToken, refreshToken };
        setPendingTokens(tokens);
        storePendingAuthTokens(tokens);
        setOnboardingStep(0);
        setView('onboarding');
        setNotice('Adresse confirmée. Quelques informations suffisent pour préparer votre espace.');
      }

      // Les jetons d'authentification sont stockés uniquement dans
      // le stockage d'onglet pendant le flux, puis retirés de l'historique.
      window.history.replaceState({}, document.title, window.location.pathname);
      return;
    }

    const savedRecoveryToken = readPendingRecoveryToken();
    if (savedRecoveryToken) {
      setRecoveryAccessToken(savedRecoveryToken);
      setView('reset-password');
      return;
    }

    const savedSignupTokens = readPendingAuthTokens();
    if (savedSignupTokens) {
      setPendingTokens(savedSignupTokens);
      setView('onboarding');
      setNotice('Reprenez les informations de votre entreprise et de votre première station.');
    }
  }, []);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!configured || (view === 'onboarding' && onboardingStep === 2 && !signupReady)) return;

    setError('');
    setNotice('');

    if (view === 'onboarding' && onboardingStep < 2) {
      setOnboardingStep((step) => (step === 0 ? 1 : 2));
      return;
    }

    setBusy(true);
    try {
      if (view === 'login') {
        const session = await login(email, password);
        if (isAdmin && session.actorRole !== 'SUPERADMIN') {
          await logout();
          throw new Error('Ce compte ne dispose pas des droits SuperAdmin.');
        }
        onLogin(session);
        navigate(isAdmin ? '/console' : '/', { replace: true });
      } else if (view === 'signup') {
        if (password !== passwordConfirmation) throw new Error('Les mots de passe ne correspondent pas.');
        const result = await signUp(email, password, fullName);
        if (result.accessToken && result.refreshToken) {
          const tokens = { accessToken: result.accessToken, refreshToken: result.refreshToken };
          setPendingTokens(tokens);
          storePendingAuthTokens(tokens);
          setOnboardingStep(0);
          setView('onboarding');
          setNotice('Compte créé. Complétez les informations de votre entreprise pour continuer.');
        } else {
          clearPendingAuthTokens();
          setPendingTokens(null);
          setView('confirmation');
          setNotice(result.message);
        }
      } else if (view === 'recover') {
        setNotice(await requestPasswordReset(email));
        setView('login');
      } else if (view === 'onboarding') {
        if (!pendingTokens) throw new Error('Session d’inscription absente. Recommencez depuis le lien de confirmation.');
        const session = await completeOnboarding(pendingTokens, {
          companyName: companyName.trim(),
          stationName: stationName.trim(),
          commune: commune.trim(),
          stationAddress: stationAddress.trim() || undefined,
          stationPhone: stationPhone.trim() || undefined,
          fullName: fullName.trim() || undefined,
        });
        clearPendingAuthTokens();
        setPendingTokens(null);
        onLogin(session);
        navigate('/', { replace: true });
      } else if (view === 'reset-password') {
        if (!recoveryAccessToken) throw new Error('Lien de récupération invalide ou expiré.');
        if (password !== passwordConfirmation) throw new Error('Les mots de passe ne correspondent pas.');
        await updatePassword(recoveryAccessToken, password);
        clearPendingRecoveryToken();
        setRecoveryAccessToken('');
        setPassword('');
        setPasswordConfirmation('');
        setView('login');
        setNotice('Mot de passe modifié. Vous pouvez maintenant vous connecter.');
      }
    } catch (requestError) {
      setError(requestError instanceof TypeError
        ? 'API indisponible : le backend Go ne répond pas. Vérifiez le proxy /api puis réessayez.'
        : requestError instanceof Error ? requestError.message : 'Une erreur est survenue. Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  const changeView = (next: LoginViewMode) => {
    setView(next);
    if (next === 'signup') navigate('/inscription');
    else if (next === 'login' && isSignupPath(location.pathname)) navigate('/', { replace: true });
    setError('');
    setNotice('');
    setPassword('');
    setPasswordConfirmation('');
    if (next !== 'reset-password') {
      setRecoveryAccessToken('');
      clearPendingRecoveryToken();
    }
  };

  const title = isAdmin
    ? 'WashPilot SuperAdmin'
    : view === 'signup'
      ? 'Créer un compte'
      : view === 'recover'
        ? 'Récupérer votre compte'
        : view === 'reset-password'
          ? 'Choisir un nouveau mot de passe'
          : view === 'confirmation'
            ? 'Vérifiez votre boîte e-mail'
            : 'Bon retour';

  const submitLabel =
    view === 'signup'
      ? 'Créer mon compte'
      : view === 'recover'
        ? 'Envoyer le lien de récupération'
        : view === 'onboarding'
          ? onboardingStep === 2 ? 'Créer mon espace' : 'Continuer'
          : view === 'reset-password'
            ? 'Enregistrer le nouveau mot de passe'
            : 'Accéder à mon espace';

  const showPasswordFields = view === 'login' || view === 'signup' || view === 'reset-password';
  const showSubmit = view !== 'confirmation';
  const marketingCopy = isAdmin
    ? {
        badge: 'Console de la plateforme',
        title: 'Gardez une vue claire sur votre activité.',
        body: 'Un accès dédié pour superviser la plateforme et accompagner les équipes de vos stations.',
      }
    : isOnboarding
      ? {
          badge: 'Votre espace · étape par étape',
          title: 'Un bon départ, sans complexité.',
          body: 'Définissez votre entreprise et votre première station. Votre espace de gestion prend forme en quelques étapes guidées.',
        }
      : view === 'signup'
        ? {
            badge: 'Bienvenue chez WashPilot',
            title: 'Votre activité mérite un espace à sa mesure.',
            body: 'Créez votre compte, puis configurez votre entreprise et votre première station dans un parcours guidé.',
          }
        : view === 'recover' || view === 'reset-password'
          ? {
              badge: 'Accès sécurisé',
              title: 'Retrouvez votre espace en toute confiance.',
              body: 'Quelques étapes simples pour récupérer l’accès et reprendre le suivi de votre activité.',
            }
          : view === 'confirmation'
            ? {
                badge: 'Vérification de votre adresse',
                title: 'Votre prochaine étape est dans votre boîte e-mail.',
                body: 'Confirmez votre adresse pour continuer la création de votre espace professionnel.',
              }
            : {
                badge: 'Stations de lavage · Côte d’Ivoire',
                title: 'Votre station brille, votre gestion aussi.',
                body: 'Retrouvez tickets, équipes et caisse au même endroit, et pilotez chaque journée en toute clarté.',
              };

  const statusContent = (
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
      {onDemoMode && (
        <button
          type="button"
          onClick={onDemoMode}
          role="status"
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-cyan-500/30 bg-cyan-500/10 px-4 py-3 text-sm font-semibold text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/20 transition"
        >
          <Sun className="w-4 h-4" /> Continuer en mode démo hors ligne
        </button>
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

  const passwordFields = showPasswordFields ? (
    <>
      <label className={labelClassName}>
        {view === 'reset-password' ? 'Nouveau mot de passe' : 'Mot de passe'}
        <input
          type="password"
          autoComplete={view === 'login' ? 'current-password' : 'new-password'}
          required
          minLength={view === 'login' ? 1 : 5}
          maxLength={256}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className={inputClassName}
        />
        {view !== 'login' && <span className="mt-2 block text-xs font-normal text-slate-500 dark:text-slate-400">5 caractères minimum.</span>}
      </label>
      {(view === 'signup' || view === 'reset-password') && (
        <label className={labelClassName}>
          Confirmer le mot de passe
          <input
            type="password"
            autoComplete="new-password"
            required
            minLength={5}
            maxLength={256}
            value={passwordConfirmation}
            onChange={(event) => setPasswordConfirmation(event.target.value)}
            className={inputClassName}
          />
        </label>
      )}
    </>
  ) : null;

  const authFields = (
    <>
      {view === 'signup' && (
        <label className={labelClassName}>
          Nom complet
          <input
            autoComplete="name"
            required
            minLength={2}
            maxLength={120}
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            placeholder="Ex. Awa Koné"
            className={inputClassName}
          />
        </label>
      )}
      {(view === 'login' || view === 'signup' || view === 'recover') && (
        <label className={labelClassName}>
          Adresse e-mail
          <input
            type="email"
            autoComplete="email"
            required
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="vous@entreprise.ci"
            className={inputClassName}
          />
        </label>
      )}
      {passwordFields}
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
          <button type="button" onClick={() => changeView('signup')} className="font-semibold text-cyan-700 hover:text-cyan-600 hover:underline dark:text-cyan-300">Créer un compte</button>
          {emailActionsReady && <button type="button" onClick={() => changeView('recover')} className="text-slate-500 hover:text-slate-800 hover:underline dark:text-slate-400 dark:hover:text-white">Mot de passe oublié ?</button>}
        </div>
      )}
      {view === 'login' && isAdmin && emailActionsReady && (
        <div className="text-right text-sm">
          <button type="button" onClick={() => changeView('recover')} className="text-slate-500 hover:underline dark:text-slate-400">Mot de passe oublié ?</button>
        </div>
      )}
      {(view === 'signup' || view === 'recover') && (
        <button type="button" onClick={() => changeView('login')} className="flex w-full min-h-[40px] items-center justify-center gap-2 text-sm text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Retour à la connexion
        </button>
      )}
    </>
  );

  const onboardingStepContent = (
    <>
      {onboardingStep === 0 && (
        <div className="space-y-5">
          <label className={labelClassName}>
            Nom de l’entreprise
            <input
              autoComplete="organization"
              required
              minLength={2}
              maxLength={120}
              value={companyName}
              onChange={(event) => setCompanyName(event.target.value)}
              placeholder="Ex. Ivoire Auto Wash"
              className={inputClassName}
            />
          </label>
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 px-4 py-3 text-xs leading-relaxed text-slate-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-400">
            Votre compte sera créé comme administrateur de cette entreprise.
          </div>
        </div>
      )}

      {onboardingStep === 1 && (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={labelClassName}>
              Nom de la station
              <input
                autoComplete="organization-title"
                required
                minLength={2}
                maxLength={120}
                value={stationName}
                onChange={(event) => setStationName(event.target.value)}
                placeholder="Ex. Cocody Centre"
                className={inputClassName}
              />
            </label>
            <label className={labelClassName}>
              Commune
              <input
                autoComplete="address-level2"
                required
                minLength={2}
                maxLength={100}
                value={commune}
                onChange={(event) => setCommune(event.target.value)}
                placeholder="Ex. Cocody"
                className={inputClassName}
              />
            </label>
          </div>
          <label className={labelClassName}>
            Adresse précise <span className="font-normal text-slate-400">(facultatif)</span>
            <input
              autoComplete="street-address"
              maxLength={200}
              value={stationAddress}
              onChange={(event) => setStationAddress(event.target.value)}
              placeholder="Rue, quartier ou repère"
              className={inputClassName}
            />
          </label>
          <label className={labelClassName}>
            Téléphone de la station <span className="font-normal text-slate-400">(facultatif)</span>
            <input
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              maxLength={32}
              value={stationPhone}
              onChange={(event) => setStationPhone(event.target.value)}
              placeholder="+225 07 00 00 00 00"
              className={inputClassName}
            />
          </label>
        </div>
      )}

      {onboardingStep === 2 && (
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
                <button type="button" onClick={() => setOnboardingStep(0)} className="min-h-8 text-xs font-semibold text-cyan-700 hover:underline dark:text-cyan-300">Modifier</button>
              </div>
              <p className="mt-4 break-words text-base font-bold text-slate-900 dark:text-white">{companyName.trim() || '—'}</p>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 dark:border-white/10 dark:bg-white/[0.03]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400"><Store className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />Première station</div>
                <button type="button" onClick={() => setOnboardingStep(1)} className="min-h-8 text-xs font-semibold text-cyan-700 hover:underline dark:text-cyan-300">Modifier</button>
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
      )}
    </>
  );

  const onboardingForm = (
    <form onSubmit={handleSubmit} className="mt-7">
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
          <div
            className="h-full rounded-full bg-emerald-500 transition-all duration-500"
            style={{ width: `${(onboardingStep / onboardingSteps.length) * 100}%` }}
          />
        </div>
      </div>

      <div className="space-y-3">
        {onboardingSteps.map((step, index) => {
          const completed = index < onboardingStep;
          const active = index === onboardingStep;
          const StepIcon = step.icon;
          const completedSummary = index === 0
            ? companyName.trim()
            : [stationName.trim(), commune.trim()].filter(Boolean).join(' · ');

          return (
            <section
              key={step.title}
              className={`rounded-2xl border p-4 transition-colors duration-200 ${
                active
                  ? 'border-cyan-500/35 bg-cyan-500/[0.06] dark:bg-cyan-400/[0.07]'
                  : completed
                    ? 'border-emerald-500/20 bg-emerald-500/[0.03] dark:bg-emerald-400/[0.04]'
                    : 'border-slate-200/80 bg-white/70 dark:border-white/10 dark:bg-white/[0.02]'
              }`}
            >
              <div className="flex gap-3">
                <div className="mt-0.5 shrink-0">
                  <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold ${
                    completed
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
                      <p className={`font-semibold leading-6 ${
                        completed
                          ? 'text-slate-500 line-through dark:text-slate-400'
                          : active
                            ? 'text-slate-900 dark:text-white'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}>
                        {step.title}
                      </p>
                      <p className={`mt-0.5 text-sm leading-5 ${active ? 'text-slate-600 dark:text-slate-400' : 'text-slate-500/70 dark:text-slate-500'}`}>
                        {step.description}
                      </p>
                    </div>
                    <StepIcon
                      aria-hidden="true"
                      className={`mt-0.5 h-5 w-5 shrink-0 ${
                        completed
                          ? 'text-emerald-500/60'
                          : active
                            ? 'text-cyan-600 dark:text-cyan-300'
                            : 'text-slate-400/60 dark:text-slate-500/60'
                      }`}
                    />
                  </div>

                  {completed && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-3 dark:border-white/10">
                      <p className="min-w-0 flex-1 truncate text-sm font-medium text-slate-600 dark:text-slate-300">
                        {completedSummary || 'Informations renseignées'}
                      </p>
                      <button
                        type="button"
                        onClick={() => setOnboardingStep(index as OnboardingStep)}
                        disabled={busy}
                        aria-label={`Modifier ${step.short.toLowerCase()}`}
                        className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-cyan-700 transition hover:bg-cyan-500/10 disabled:cursor-not-allowed disabled:opacity-50 dark:text-cyan-300"
                      >
                        Modifier <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  {active && (
                    <div aria-live="polite" className="mt-4 border-t border-slate-200/80 pt-4 dark:border-white/10">
                      {onboardingStepContent}
                      {error && <p role="alert" className="mt-5 rounded-2xl border border-rose-500/20 bg-rose-500/10 p-4 text-sm leading-relaxed text-rose-600 dark:text-rose-300">{error}</p>}
                      <button
                        type="submit"
                        disabled={busy || !configured || (index === 2 && (!signupReady || !pendingTokens))}
                        className="group mt-5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-cyan-400 px-4 text-sm font-bold text-slate-950 shadow-lg shadow-cyan-950/10 transition hover:-translate-y-0.5 hover:bg-cyan-300 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto"
                      >
                        {busy ? (
                          <><Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />Création en cours…</>
                        ) : (
                          <>
                            <StepIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
                            {step.actionLabel}
                            {index === 2
                              ? <Check aria-hidden="true" className="h-4 w-4" />
                              : <ArrowRight aria-hidden="true" className="h-4 w-4 transition group-hover:translate-x-0.5" />}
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
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#080D16] lg:grid lg:grid-cols-[minmax(0,0.95fr)_minmax(420px,1.05fr)] xl:grid-cols-[minmax(0,1.05fr)_minmax(520px,0.95fr)]">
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

      <main className="relative flex min-h-[70vh] items-center justify-center px-4 py-7 sm:px-8 sm:py-10 lg:min-h-screen lg:px-8 xl:px-12">
        <div className={`auth-rainbow-frame w-full ${isOnboarding ? 'max-w-[700px]' : 'max-w-[470px]'}`}>
          <section className={`auth-rainbow-card rounded-[28px] bg-white/95 shadow-[0_26px_80px_-38px_rgba(15,23,42,0.28)] backdrop-blur-xl dark:bg-[#111925]/95 dark:shadow-[0_32px_90px_-38px_rgba(0,0,0,0.85)] ${isOnboarding ? 'p-5 sm:p-8 xl:p-9' : 'p-6 sm:p-9'}`}>
            {statusContent}

            {isOnboarding ? (
              <>
                <div className="mt-5">
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-cyan-700 dark:text-cyan-300">Configuration guidée</p>
                  <h1 className="mt-2 font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-3xl">Créons votre espace</h1>
                  <p className="mt-2 text-sm leading-relaxed text-slate-500 dark:text-slate-400">Complétez ces étapes pour démarrer sereinement avec votre première station.</p>
                </div>
                {onboardingForm}
              </>
            ) : (
              <>
                <div className="mb-7 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className={`flex h-12 w-12 items-center justify-center rounded-2xl overflow-hidden ${isAdmin ? 'bg-rose-500/15 text-rose-500' : 'bg-white border border-slate-200 dark:border-white/10'}`}>
                      {isAdmin ? (
                        <ShieldCheck className="h-6 w-6" />
                      ) : view === 'recover' || view === 'reset-password' ? (
                        <LockKeyhole className="h-6 w-6 text-cyan-700 dark:text-cyan-300" />
                      ) : (
                        <img src="/images/washpilot-mark.png" alt="" className="h-full w-full object-contain p-0.5" />
                      )}
                    </div>
                    <div>
                      <p className="font-display text-xs font-extrabold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">{isAdmin ? 'Console plateforme' : 'WashPilot ERP'}</p>
                      <h1 className="mt-1 font-display text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">{title}</h1>
                    </div>
                  </div>
                  {view !== 'login' && view !== 'confirmation' && (
                    <button type="button" onClick={() => changeView('login')} aria-label="Retour à la connexion" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/[0.06]">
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
                    <button type="button" onClick={() => changeView('login')} className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-slate-200/80 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.04]">
                      <ArrowLeft className="h-4 w-4" /> Retour à la connexion
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="space-y-5">
                    {view === 'login' && (
                      <p className="text-sm leading-relaxed text-slate-500 dark:text-slate-400">Connectez-vous pour retrouver le suivi de vos stations et de vos opérations.</p>
                    )}
                    {view === 'signup' && (
                      <p className="text-sm leading-relaxed text-slate-500 dark:text-slate-400">Créez votre compte administrateur. Vous configurerez votre entreprise juste après la confirmation par e-mail.</p>
                    )}
                    {view === 'recover' && (
                      <p className="text-sm leading-relaxed text-slate-500 dark:text-slate-400">Saisissez l’adresse associée à votre compte. Si elle existe, nous vous enverrons un lien sécurisé.</p>
                    )}
                    {view === 'reset-password' && (
                      <div className="flex items-start gap-3 rounded-2xl border border-emerald-500/15 bg-emerald-500/[0.06] p-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-300" />
                        Le lien de récupération a été vérifié. Choisissez un mot de passe que vous n’utilisez pas ailleurs.
                      </div>
                    )}
                    {authFields}
                  </form>
                )}

                <div className="mt-7 flex items-center justify-center gap-2 border-t border-slate-200/80 pt-5 text-[11px] text-slate-400 dark:border-white/10 dark:text-slate-500">
                  <ShieldCheck className="h-3.5 w-3.5" /> Accès sécurisé par authentification
                </div>
              </>
            )}
          </section>
          {!isOnboarding && <p className="mt-5 text-center text-xs text-slate-400 dark:text-slate-500">WashPilot · Gestion opérationnelle des stations de lavage</p>}
        </div>
      </main>
    </div>
  );
}
