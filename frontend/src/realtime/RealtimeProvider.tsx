import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import { useAuth, useOrgId } from '../auth/AuthProvider';
import { useToast } from '../components/Toasts';
import { session } from '../lib/session';
import type { Notification } from '../types';

export type ConnectionState = 'connecting' | 'online' | 'reconnecting' | 'offline';

interface RealtimeState {
  socket: Socket | null;
  status: ConnectionState;
}

const RealtimeContext = createContext<RealtimeState>({ socket: null, status: 'offline' });

/**
 * One socket per signed-in session. Two recovery paths:
 *  - short drops: the server replays missed events (connectionStateRecovery) and
 *    `socket.recovered` is true, nothing else to do
 *  - longer drops or a server restart: we can't know what we missed, so every cached
 *    query is invalidated and refetched in the background
 */
export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const orgId = useOrgId();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [status, setStatus] = useState<ConnectionState>('offline');

  useEffect(() => {
    const token = session.token();
    if (!user || !token || !orgId) return;

    const s = io({ path: '/socket.io', auth: { token, orgId }, transports: ['websocket', 'polling'] });
    let everConnected = false;
    setStatus('connecting');

    s.on('connect', () => {
      setStatus('online');
      if (everConnected && !s.recovered) {
        queryClient.invalidateQueries();
      }
      everConnected = true;
    });
    s.on('disconnect', (reason) => {
      // server-side kick (e.g. token revoked) won't auto-reconnect
      setStatus(reason === 'io server disconnect' ? 'offline' : 'reconnecting');
    });
    s.io.on('reconnect_attempt', () => setStatus('reconnecting'));
    s.on('connect_error', () => setStatus(navigator.onLine ? 'reconnecting' : 'offline'));

    s.on('notification:new', (n: Notification) => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      toast.info(n.title, n.body);
    });
    s.on('inventory:updated', () => queryClient.invalidateQueries({ queryKey: ['materials'] }));
    s.on('approval:updated', () => {
      queryClient.invalidateQueries({ queryKey: ['approvals'] });
      queryClient.invalidateQueries({ queryKey: ['material-requests'] });
    });
    s.on('invoice:updated', () => queryClient.invalidateQueries({ queryKey: ['contractor-me'] }));

    setSocket(s);
    return () => {
      s.removeAllListeners();
      s.disconnect();
      setSocket(null);
      setStatus('offline');
    };
    // reconnect only when the identity or the organization changes
  }, [user?.id, orgId]);

  return <RealtimeContext.Provider value={{ socket, status }}>{children}</RealtimeContext.Provider>;
}

export const useRealtime = () => useContext(RealtimeContext);
