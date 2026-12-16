import { useEffect, useRef } from 'react';

/**
 * S'abonne au flux temps réel SSE `GET /api/v1/events` du backend Go.
 * Le serveur ne diffuse que les événements du tenant du jeton JWT (filtre serveur),
 * avec heartbeat tous les 15 s. Chaque événement déclenche un rafraîchissement
 * silencieux de l'analytique (et optionnellement de l'espace de travail).
 */
export function useAnalyticsEvents(
  sessionCtx: { tenantId: string; accessToken?: string } | null,
  enabled: boolean,
  onEvent: () => void
): void {
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    if (!enabled || !sessionCtx?.tenantId || !sessionCtx.accessToken) return;
    if (typeof window === 'undefined' || typeof EventSource === 'undefined') return;
    if (!window.navigator.onLine) return;

    let source: EventSource | null = null;
    let closed = false;
    let retryTimer: number | undefined;

    const connect = () => {
      if (closed) return;
      // EventSource ne peut pas envoyer d'en-tête Authorization : le jeton
      // est passé en query string (jeton court-lived, déjà filtré par tenant).
      const url = `/api/v1/events?access_token=${encodeURIComponent(sessionCtx.accessToken ?? '')}`;
      source = new EventSource(url, { withCredentials: false });
      source.addEventListener('analytics', () => onEventRef.current());
      source.addEventListener('workspace', () => onEventRef.current());
      source.onerror = () => {
        source?.close();
        source = null;
        if (!closed) {
          // Reconnexion progressive; l'interrogation de secours 30 s reste active.
          retryTimer = window.setTimeout(connect, 10_000);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      window.clearTimeout(retryTimer);
      source?.close();
    };
  }, [enabled, sessionCtx?.tenantId, sessionCtx?.accessToken]);
}
