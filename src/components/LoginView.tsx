import React from 'react';
import { AuthCredentialsForm } from '../features/auth/components/AuthCredentialsForm.tsx';
import { AuthHeroAside } from '../features/auth/components/AuthHeroAside.tsx';
import { LoginStatusBanners } from '../features/auth/components/LoginStatusBanners.tsx';
import { OnboardingStepperForm } from '../features/auth/components/OnboardingStepperForm.tsx';
import { useLoginFlow } from '../features/auth/hooks/useLoginFlow.ts';
import {
  getMarketingCopy,
  getSubmitLabel,
  getViewTitle,
  type LoginViewProps,
} from '../features/auth/utils/loginViewConfig.ts';

export function LoginView({
  configured,
  emailActionsReady = false,
  signupReady = false,
  configError = '',
  onLogin,
  space,
}: LoginViewProps) {
  const isAdmin = space === 'admin';
  const flow = useLoginFlow({ configured, signupReady, isAdmin, onLogin });
  const isOnboarding = flow.view === 'onboarding';
  const title = getViewTitle(flow.view, isAdmin);
  const submitLabel = getSubmitLabel(flow.view, flow.onboardingStep);
  const marketingCopy = getMarketingCopy(flow.view, isAdmin, isOnboarding);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#080D16] lg:grid lg:grid-cols-[minmax(0,0.95fr)_minmax(420px,1.05fr)] xl:grid-cols-[minmax(0,1.05fr)_minmax(520px,0.95fr)]">
      <AuthHeroAside isOnboarding={isOnboarding} marketingCopy={marketingCopy} />

      <main className="relative flex min-h-[70vh] items-center justify-center px-4 py-7 sm:px-8 sm:py-10 lg:min-h-screen lg:px-8 xl:px-12">
        <div className={`auth-rainbow-frame w-full ${isOnboarding ? 'max-w-[700px]' : 'max-w-[470px]'}`}>
          <section className={`auth-rainbow-card rounded-[28px] bg-white/95 shadow-[0_26px_80px_-38px_rgba(15,23,42,0.28)] backdrop-blur-xl dark:bg-[#111925]/95 dark:shadow-[0_32px_90px_-38px_rgba(0,0,0,0.85)] ${isOnboarding ? 'p-5 sm:p-8 xl:p-9' : 'p-6 sm:p-9'}`}>
            <LoginStatusBanners
              configured={configured}
              emailActionsReady={emailActionsReady}
              signupReady={signupReady}
              configError={configError}
              view={flow.view}
              isAdmin={isAdmin}
              notice={flow.notice}
            />

            {isOnboarding ? (
              <OnboardingStepperForm
                onboardingStep={flow.onboardingStep}
                companyName={flow.companyName}
                stationName={flow.stationName}
                commune={flow.commune}
                stationAddress={flow.stationAddress}
                stationPhone={flow.stationPhone}
                busy={flow.busy}
                configured={configured}
                signupReady={signupReady}
                pendingTokens={flow.pendingTokens}
                error={flow.error}
                onCompanyNameChange={flow.setCompanyName}
                onStationNameChange={flow.setStationName}
                onCommuneChange={flow.setCommune}
                onStationAddressChange={flow.setStationAddress}
                onStationPhoneChange={flow.setStationPhone}
                onStepChange={flow.setOnboardingStep}
                onSubmit={flow.handleSubmit}
              />
            ) : (
              <AuthCredentialsForm
                view={flow.view}
                title={title}
                submitLabel={submitLabel}
                isAdmin={isAdmin}
                configured={configured}
                emailActionsReady={emailActionsReady}
                signupReady={signupReady}
                busy={flow.busy}
                error={flow.error}
                email={flow.email}
                password={flow.password}
                passwordConfirmation={flow.passwordConfirmation}
                fullName={flow.fullName}
                onEmailChange={flow.setEmail}
                onPasswordChange={flow.setPassword}
                onPasswordConfirmationChange={flow.setPasswordConfirmation}
                onFullNameChange={flow.setFullName}
                onChangeView={flow.changeView}
                onSubmit={flow.handleSubmit}
              />
            )}
          </section>
          {!isOnboarding && <p className="mt-5 text-center text-xs text-slate-400 dark:text-slate-500">WashPilot · Gestion opérationnelle des stations de lavage</p>}
        </div>
      </main>
    </div>
  );
}