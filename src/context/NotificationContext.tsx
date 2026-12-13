import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { JobNotification, WorkerJobAlertPreferences } from '../types/index.ts';
import { useAuth } from './AuthContext.tsx';
import {
  fetchNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  fetchWorkerPreferences,
  updateWorkerPreferences,
  simulateMatchingJobPost,
} from '../services/api.ts';

interface NotificationContextType {
  notifications: JobNotification[];
  unreadCount: number;
  preferences: WorkerJobAlertPreferences | null;
  loading: boolean;
  connected: boolean;
  isDrawerOpen: boolean;
  setIsDrawerOpen: (open: boolean) => void;
  activeToast: JobNotification | null;
  dismissToast: () => void;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  updatePrefs: (data: Partial<WorkerJobAlertPreferences>) => Promise<void>;
  triggerSimulation: (trade?: string, wage?: number, area?: string) => Promise<void>;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

function playNotificationChime() {
  try {
    const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc1.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.15);

    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(880, ctx.currentTime + 0.1);
    osc2.frequency.exponentialRampToValueAtTime(1174.66, ctx.currentTime + 0.3);

    gain.gain.setValueAtTime(0.2, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.45);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(ctx.destination);

    osc1.start(ctx.currentTime);
    osc2.start(ctx.currentTime + 0.1);
    osc1.stop(ctx.currentTime + 0.3);
    osc2.stop(ctx.currentTime + 0.45);
  } catch {
    // Audio autoplay restrictions gracefully handled
  }
}

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, accessToken } = useAuth();

  const [notifications, setNotifications] = useState<JobNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [preferences, setPreferences] = useState<WorkerJobAlertPreferences | null>(null);
  const [loading, setLoading] = useState(false);
  const [connected, setConnected] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [activeToast, setActiveToast] = useState<JobNotification | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<any>(null);

  const loadInitialData = useCallback(async () => {
    if (!user?.id || !accessToken) {
      setNotifications([]);
      setUnreadCount(0);
      setPreferences(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const notifsData = await fetchNotifications();
      setNotifications(notifsData.notifications);
      setUnreadCount(notifsData.unreadCount);

      if (user.role === 'worker' || user.role === 'admin') {
        const prefsData = await fetchWorkerPreferences();
        setPreferences(prefsData.preferences);
      } else {
        setPreferences(null);
      }
    } catch (err) {
      console.warn('Initial notifications load error:', err);
    } finally {
      setLoading(false);
    }
  }, [user?.id, user?.role, accessToken]);

  const connectWebSocket = useCallback(() => {
    if (typeof window === 'undefined' || !user?.id || !accessToken) return;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;

    try {
      const ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        setConnected(true);
        ws.send(JSON.stringify({ type: 'IDENTIFY', token: accessToken }));
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);

          if (msg.type === 'INIT_STATE') {
            if (Array.isArray(msg.notifications)) {
              setNotifications(msg.notifications);
              setUnreadCount(msg.unreadCount ?? msg.notifications.filter((n: any) => !n.read).length);
            }
            if (msg.preferences) {
              setPreferences(msg.preferences);
            }
          } else if (msg.type === 'NEW_JOB_ALERT' && msg.notification) {
            const newNotif: JobNotification = msg.notification;
            setNotifications((prev) => {
              if (prev.some((n) => n.id === newNotif.id)) return prev;
              return [newNotif, ...prev];
            });
            setUnreadCount((prev) => prev + 1);
            setActiveToast(newNotif);
            playNotificationChime();
          } else if (msg.type === 'AUTH_ERROR') {
            setConnected(false);
          }
        } catch (e) {
          console.warn('WS parse error:', e);
        }
      };

      ws.onclose = () => {
        setConnected(false);
        clearTimeout(reconnectTimeoutRef.current);
        if (user?.id && accessToken) {
          reconnectTimeoutRef.current = setTimeout(() => {
            connectWebSocket();
          }, 4000);
        }
      };

      ws.onerror = () => {
        ws.close();
      };

      wsRef.current = ws;
    } catch (err) {
      console.warn('Failed to initialize WebSocket:', err);
    }
  }, [user?.id, accessToken]);

  useEffect(() => {
    loadInitialData();

    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    clearTimeout(reconnectTimeoutRef.current);

    if (user?.id && accessToken) {
      connectWebSocket();
    } else {
      setConnected(false);
    }

    return () => {
      clearTimeout(reconnectTimeoutRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [user?.id, accessToken, loadInitialData, connectWebSocket]);

  const markAsRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    setUnreadCount((prev) => Math.max(0, prev - 1));
    try {
      await markNotificationRead(id);
    } catch (err) {
      console.error('Failed to mark read on server:', err);
    }
  };

  const markAllAsRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnreadCount(0);
    try {
      await markAllNotificationsRead();
    } catch (err) {
      console.error('Failed to mark all read:', err);
    }
  };

  const updatePrefs = async (data: Partial<WorkerJobAlertPreferences>) => {
    try {
      const res = await updateWorkerPreferences(data);
      setPreferences(res.preferences);
    } catch (err) {
      console.error('Failed to update alert preferences:', err);
    }
  };

  const triggerSimulation = async (trade?: string, wage?: number, area?: string) => {
    try {
      await simulateMatchingJobPost({ trade, wage, area });
    } catch (err) {
      console.error('Failed to trigger simulated job match:', err);
    }
  };

  const dismissToast = () => {
    setActiveToast(null);
  };

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        preferences,
        loading,
        connected,
        isDrawerOpen,
        setIsDrawerOpen,
        activeToast,
        dismissToast,
        markAsRead,
        markAllAsRead,
        updatePrefs,
        triggerSimulation,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
};

export const useNotifications = () => {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error('useNotifications must be used within NotificationProvider');
  return ctx;
};
