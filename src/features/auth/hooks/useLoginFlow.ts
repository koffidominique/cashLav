import type React from 'react';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  completeOnboarding,
  login,
  logout,
  requestPasswordReset,
  resetPassword,
  signUp,
  updatePassword,
  type AuthSession,
  type PendingAuthTokens,
} from '../../../lib/auth.ts';
import { parseAuthCallbackFromLocation } from '../utils/authCallbackParser.ts';
import { isSignupPath, type LoginViewMode, type OnboardingStep } from '../utils/loginViewConfig.ts';
import {
  clearPendingAuthTokens,
  clearPendingRecoveryToken,
  readPendingAuthTokens,
  readPendingRecoveryToken,
  storePendingAuthTokens,
  storePendingRecoveryToken,
} from '../utils/pendingAuthStorage.ts';

interface UseLoginFlowParams {
  configured: boolean;
  signupReady: boolean;
  isAdmin: boolean;
  onLogin: (session: AuthSession) => void;
}

export function useLoginFlow({ configured, signupReady, isAdmin, onLogin }: UseLoginFlowParams) {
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

  useEffect(() => {
    if (isSignupPath(location.pathname) && view === 'login') setView('signup');
    else if (location.pathname === '/' && (view === 'signup' || view === 'confirmation')) setView('login');
  }, [location.pathname, view]);

  useEffect(() => {
    const callback = parseAuthCallbackFromLocation(window.location.hash, window.location.search);
    if (callback.kind !== 'none') {
      if (callback.kind === 'error') {
        clearPendingAuthTokens();
        clearPendingRecoveryToken();
        setError(callback.message);
      } else if (callback.kind === 'recovery') {
        clearPendingAuthTokens();
        setPendingTokens(null);
        setRecoveryAccessToken(callback.accessToken);
        storePendingRecoveryToken(callback.accessToken);
        setView('reset-password');
        setNotice('Choisissez un nouveau mot de passe pour sécuriser votre compte.');
      } else if (callback.kind === 'signup') {
        clearPendingRecoveryToken();
        setRecoveryAccessToken('');
        setPendingTokens(callback.tokens);
        storePendingAuthTokens(callback.tokens);
        setOnboardingStep(0);
        setView('onboarding');
        setNotice('Adresse confirmée. Quelques informations suffisent pour préparer votre espace.');
      }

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
        await resetPassword(recoveryAccessToken, password);
        clearPendingRecoveryToken();
        setRecoveryAccessToken('');
        setPassword('');
        setPasswordConfirmation('');
        setView('login');
        setNotice('Mot de passe modifié. Vous pouvez maintenant vous connecter.');
      }
    } catch (requestError) {
      setError(requestError instanceof TypeError
        ? 'API indisponible : le serveur ne répond pas. Vérifiez le proxy /api puis réessayez.'
        : requestError instanceof Error ? requestError.message : 'Une erreur est survenue. Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  return {
    view, email, setEmail, password, setPassword, passwordConfirmation, setPasswordConfirmation,
    fullName, setFullName, companyName, setCompanyName, stationName, setStationName,
    commune, setCommune, stationAddress, setStationAddress, stationPhone, setStationPhone,
    onboardingStep, setOnboardingStep, pendingTokens, busy, error, notice,
    changeView, handleSubmit,
  };
}
