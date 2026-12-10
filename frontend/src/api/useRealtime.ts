import { useEffect, useState } from 'react';
import { getApiOrigin, getStoredToken } from './client';

export interface RealtimeMessage {
  type: string;
  timestamp: string;
  incidentId?: string;
  payload?: Record<string, unknown>;
}

export function useRealtime(onEvent: (msg: RealtimeMessage) => void, enabled: boolean) {
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!enabled) {
      setConnected(false);
      return;
    }

    const token = getStoredToken();
    if (!token) return;

    const apiOrigin = getApiOrigin();
    const wsUrl = apiOrigin
      ? `${apiOrigin.replace(/^http/, 'ws')}/ws?token=${encodeURIComponent(token)}`
      : `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws?token=${encodeURIComponent(token)}`;

    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(wsUrl);
      ws.onopen = () => setConnected(true);
      ws.onclose = () => setConnected(false);
      ws.onerror = () => setConnected(false);
      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data) as RealtimeMessage;
          onEvent(parsed);
        } catch {
          // Ignore malformed frame
        }
      };
    } catch {
      setConnected(false);
    }

    // Fallback polling when WebSockets are unavailable (e.g. serverless deployment on Vercel)
    const pollTimer = window.setInterval(() => {
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        onEvent({ type: 'POLL_REFRESH', timestamp: new Date().toISOString() });
      }
    }, 12_000);

    return () => {
      window.clearInterval(pollTimer);
      if (ws) ws.close();
    };
  }, [enabled, onEvent]);

  return { connected };
}
