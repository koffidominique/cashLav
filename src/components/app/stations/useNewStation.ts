import { useState, type FormEvent } from 'react';
import { createStation, type SessionContext } from '../../../lib/api.ts';
import type { WorkspaceSnapshot } from '../../../types/erp.ts';

type RunMutation = (fn: () => Promise<WorkspaceSnapshot>) => Promise<void>;

export function useNewStation(sessionCtx: SessionContext, runMutation: RunMutation) {
  const [showNewStationModal, setShowNewStationModal] = useState(false);
  const [newStationName, setNewStationName] = useState('');
  const [newStationCommune, setNewStationCommune] = useState('');

  const handleCreateStation = async (e: FormEvent) => {
    e.preventDefault();
    if (!newStationName.trim() || !newStationCommune.trim()) return;
    try {
      await runMutation(() => createStation(sessionCtx, {
        name: newStationName.trim(),
        commune: newStationCommune.trim(),
      }));
      setNewStationName('');
      setNewStationCommune('');
      setShowNewStationModal(false);
    } catch {
      // L'erreur est déjà présentée par runMutation ; conserver la saisie.
    }
  };

  return { showNewStationModal, setShowNewStationModal, newStationName, setNewStationName,
    newStationCommune, setNewStationCommune, handleCreateStation };
}
