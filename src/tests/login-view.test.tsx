import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LoginView } from '../components/LoginView.tsx';

const authMock = vi.hoisted(() => ({
  login: vi.fn(),
  logout: vi.fn().mockResolvedValue(undefined),
  signUp: vi.fn(),
  completeOnboarding: vi.fn(),
  requestPasswordReset: vi.fn(),
  updatePassword: vi.fn(),
}));

vi.mock('../lib/auth.ts', () => authMock);

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.clearAllMocks();
});

describe('LoginView', () => {
  it('connecte un exploitant et appelle onLogin', async () => {
    const session = {
      accessToken: 'acc-1',
      refreshToken: 'ref-1',
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
      email: 'patron@station.ci',
      tenantId: 'tenant-1',
      stationId: 'station-1',
      actorRole: 'TENANT_ADMIN' as const,
    };
    authMock.login.mockResolvedValue(session);
    const onLogin = vi.fn();

    render(
      <MemoryRouter>
        <LoginView configured signupReady emailActionsReady onLogin={onLogin} />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText(/Adresse e-mail/i), {
      target: { value: 'patron@station.ci' },
    });
    fireEvent.change(screen.getByLabelText(/^Mot de passe/i), {
      target: { value: 'secret123' },
    });
    fireEvent.submit(screen.getByRole('button', { name: /Accéder à mon espace/i }).closest('form')!);

    await waitFor(() => expect(onLogin).toHaveBeenCalledWith(session));
  });

  it('refuse un compte non SuperAdmin sur la console plateforme', async () => {
    authMock.login.mockResolvedValue({
      accessToken: 'acc-2',
      refreshToken: 'ref-2',
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
      email: 'caissier@station.ci',
      tenantId: 'tenant-1',
      stationId: 'station-1',
      actorRole: 'CASHIER',
    });
    const onLogin = vi.fn();

    render(
      <MemoryRouter>
        <LoginView configured space="admin" onLogin={onLogin} />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText(/Adresse e-mail/i), {
      target: { value: 'caissier@station.ci' },
    });
    fireEvent.change(screen.getByLabelText(/^Mot de passe/i), {
      target: { value: 'secret123' },
    });
    fireEvent.submit(screen.getByRole('button', { name: /Accéder à mon espace/i }).closest('form')!);

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('SuperAdmin');
    });
    expect(authMock.logout).toHaveBeenCalledOnce();
    expect(onLogin).not.toHaveBeenCalled();
  });

  it('enchaine inscription puis onboarding en 3 étapes', async () => {
    authMock.signUp.mockResolvedValue({
      message: 'Compte créé',
      pendingEmailConfirmation: false,
      accessToken: 'pending-acc',
      refreshToken: 'pending-ref',
    });
    const finalSession = {
      accessToken: 'final-acc',
      refreshToken: 'final-ref',
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
      email: 'nouveau@station.ci',
      tenantId: 'tenant-new',
      stationId: 'station-new',
      actorRole: 'TENANT_ADMIN' as const,
    };
    authMock.completeOnboarding.mockResolvedValue(finalSession);
    const onLogin = vi.fn();

    render(
      <MemoryRouter initialEntries={['/inscription']}>
        <LoginView configured signupReady emailActionsReady onLogin={onLogin} />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText(/Nom complet/i), {
      target: { value: 'Awa Koné' },
    });
    fireEvent.change(screen.getByLabelText(/Adresse e-mail/i), {
      target: { value: 'nouveau@station.ci' },
    });
    fireEvent.change(screen.getByLabelText(/^Mot de passe/i), {
      target: { value: 'secret123' },
    });
    fireEvent.change(screen.getByLabelText(/Confirmer le mot de passe/i), {
      target: { value: 'secret123' },
    });
    fireEvent.submit(screen.getByRole('button', { name: /Créer mon compte/i }).closest('form')!);

    await waitFor(() => {
      expect(screen.getByLabelText(/Nom de l’entreprise/i)).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText(/Nom de l’entreprise/i), {
      target: { value: 'Lagunes Wash' },
    });
    fireEvent.submit(screen.getByRole('button', { name: /Continuer/i }).closest('form')!);

    await waitFor(() => {
      expect(screen.getByLabelText(/Nom de la station/i)).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText(/Nom de la station/i), {
      target: { value: 'Station Angré' },
    });
    fireEvent.change(screen.getByLabelText(/^Commune/i), {
      target: { value: 'Cocody' },
    });
    fireEvent.submit(screen.getByRole('button', { name: /Continuer/i }).closest('form')!);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Créer mon espace/i })).toBeTruthy();
    });

    fireEvent.submit(screen.getByRole('button', { name: /Créer mon espace/i }).closest('form')!);
    await waitFor(() => expect(onLogin).toHaveBeenCalledWith(finalSession));
  });
});
