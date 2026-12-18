import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AnimatePresence } from 'framer-motion';
import { WorkspaceNotices } from '../components/app/feedback/WorkspaceNotices.tsx';
import { WorkspaceLoading, WorkspaceLoadError } from '../components/app/feedback/WorkspaceLoadState.tsx';

afterEach(cleanup);

describe('retours de l’espace de travail', () => {
  it('affiche et ferme séparément erreur et notification SMS', () => {
    const onCloseError = vi.fn();
    const onCloseSms = vi.fn();
    render(<WorkspaceNotices showSuspended errorMsg="Erreur opérationnelle" smsNotice={{ failed: true, message: 'SMS non livré' }} onCloseError={onCloseError} onCloseSms={onCloseSms} />);
    expect(screen.getByText(/Compte entreprise suspendu/)).toBeTruthy();
    fireEvent.click(within(screen.getByText('Erreur opérationnelle').parentElement!).getByText('Fermer'));
    fireEvent.click(within(screen.getByRole('status')).getByText('Fermer'));
    expect(onCloseError).toHaveBeenCalledOnce();
    expect(onCloseSms).toHaveBeenCalledOnce();
  });

  it('conserve la transition entre chargement et erreur et transmet Réessayer', async () => {
    const onRetry = vi.fn();
    const { rerender } = render(<AnimatePresence mode="wait"><WorkspaceLoading key="loading" tabDirection={1} /></AnimatePresence>);
    expect(screen.getByRole('status', { name: 'Chargement des données' })).toBeTruthy();
    rerender(<AnimatePresence mode="wait"><WorkspaceLoadError key="error" tabDirection={1} workspaceLoadError="" onRetry={onRetry} /></AnimatePresence>);
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(screen.getByText(/Le serveur de données ne répond pas/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
