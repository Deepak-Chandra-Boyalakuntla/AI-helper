import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { apiRequest, getStoredToken, setStoredToken } from '../services/api';
import {
  listOfflineReports,
  loadUserPreferences,
  OfflineEmergencyReport,
  saveUserPreferences,
} from '../services/offlineDb';
import { saveOperationalSnapshot } from '../services/offlineSafetyCache';
import { probeBackendConnectivity, syncQueuedOfflineReports } from '../services/offlineSync';
import { LanguageCode, TRANSLATIONS } from '../translations';

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  phone?: string;
  role: string;
  preferred_language: string;
}

export interface ToastItem {
  id: number;
  type: 'success' | 'error' | 'info' | 'warning';
  message: string;
}

interface AppContextValue {
  user: AuthUser | null;
  authLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    email: string;
    full_name: string;
    password: string;
    phone?: string;
    role_name?: string;
    preferred_language?: string;
  }) => Promise<void>;
  logout: () => void;
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  t: (key: string) => string;
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  autoSyncOnReconnect: boolean;
  setAutoSyncOnReconnect: (val: boolean) => void;
  toasts: ToastItem[];
  addToast: (message: string, type?: ToastItem['type']) => void;
  wsConnected: boolean;
  lastEventTick: number;
  health: any;
  isOnline: boolean;
  simulatedOffline: boolean;
  setSimulatedOffline: (val: boolean) => void;
  offlineReports: OfflineEmergencyReport[];
  pendingOfflineCount: number;
  isSyncingOffline: boolean;
  refreshOfflineQueue: () => Promise<void>;
  syncOfflineNow: (manual?: boolean) => Promise<void>;
  swRegistered: boolean;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialPrefs = useRef(loadUserPreferences());
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [language, setLanguageState] = useState<LanguageCode>(initialPrefs.current.language);
  const [theme, setTheme] = useState<'dark' | 'light'>(initialPrefs.current.theme);
  const [autoSyncOnReconnect, setAutoSyncState] = useState<boolean>(initialPrefs.current.autoSyncOnReconnect);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [lastEventTick, setLastEventTick] = useState(0);
  const [health, setHealth] = useState<any>(null);

  const [simulatedOffline, setSimulatedOffline] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [offlineReports, setOfflineReports] = useState<OfflineEmergencyReport[]>([]);
  const [isSyncingOffline, setIsSyncingOffline] = useState(false);
  const [swRegistered, setSwRegistered] = useState(false);

  const addToast = useCallback((message: string, type: ToastItem['type'] = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 5000);
  }, []);

  const refreshOfflineQueue = useCallback(async () => {
    const items = await listOfflineReports();
    setOfflineReports(items);
  }, []);

  const syncOfflineNow = useCallback(
    async (manual = false) => {
      setIsSyncingOffline(true);
      try {
        const res = await syncQueuedOfflineReports(simulatedOffline);
        await refreshOfflineQueue();
        if (res.attempted > 0) {
          if (res.synced > 0) {
            addToast(
              `Synchronized ${res.synced} offline report(s) with ResQNet backend${
                res.deduplicated > 0 ? ` (${res.deduplicated} deduplicated)` : ''
              }.`,
              'success'
            );
            setLastEventTick((n) => n + 1);
          }
          if (res.failed > 0) {
            addToast(
              `${res.failed} offline report(s) failed to synchronize and remain preserved in IndexedDB.`,
              'error'
            );
          }
        } else if (manual) {
          addToast(
            simulatedOffline || !navigator.onLine
              ? 'Still offline — queued reports remain safely preserved on your device.'
              : 'No pending offline reports to synchronize.',
            'info'
          );
        }
      } finally {
        setIsSyncingOffline(false);
      }
    },
    [simulatedOffline, refreshOfflineQueue, addToast]
  );

  // Persist user preferences in localStorage
  useEffect(() => {
    saveUserPreferences({ language, theme, autoSyncOnReconnect });
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [language, theme, autoSyncOnReconnect]);

  const setLanguage = (lang: LanguageCode) => setLanguageState(lang);
  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  const setAutoSyncOnReconnect = (val: boolean) => setAutoSyncState(val);

  // Check Service Worker registration & load IndexedDB queue on mount
  useEffect(() => {
    refreshOfflineQueue();
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistration().then((reg) => {
        setSwRegistered(Boolean(reg));
      });
    }
  }, [refreshOfflineQueue]);

  // Boot health, auth, and snapshot cache
  useEffect(() => {
    const boot = async () => {
      const reachable = await probeBackendConnectivity(simulatedOffline);
      setIsOnline(reachable);
      if (reachable) {
        try {
          const [h, al, sh] = await Promise.all([
            apiRequest('/api/health'),
            apiRequest('/api/alerts'),
            apiRequest('/api/shelters'),
          ]);
          setHealth(h);
          saveOperationalSnapshot(al.items || [], sh.items || []);
        } catch {
          // ignore
        }
        if (getStoredToken()) {
          try {
            const me = await apiRequest<AuthUser>('/api/auth/me');
            setUser(me);
          } catch {
            setStoredToken(null);
          }
        }
      }
      setAuthLoading(false);
    };
    boot();
  }, [simulatedOffline]);

  // Connectivity detection + auto-sync when internet returns
  useEffect(() => {
    const handleOnline = async () => {
      const reachable = await probeBackendConnectivity(simulatedOffline);
      setIsOnline(reachable);
      if (reachable) {
        addToast('Connectivity restored. Checking offline queue...', 'info');
        if (autoSyncOnReconnect) {
          await syncOfflineNow(false);
        }
      }
    };

    const handleOffline = () => {
      setIsOnline(false);
      addToast('OFFLINE MODE active — reports will save locally in IndexedDB.', 'warning');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const timer = setInterval(async () => {
      const reachable = await probeBackendConnectivity(simulatedOffline);
      setIsOnline((prev) => {
        if (!prev && reachable && autoSyncOnReconnect) {
          syncOfflineNow(false);
        }
        return reachable;
      });
    }, 12000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearInterval(timer);
    };
  }, [simulatedOffline, autoSyncOnReconnect, syncOfflineNow, addToast]);

  // Also trigger sync automatically when simulatedOffline switches back to false
  useEffect(() => {
    if (!simulatedOffline && navigator.onLine) {
      probeBackendConnectivity(false).then((reachable) => {
        setIsOnline(reachable);
        if (reachable && autoSyncOnReconnect) {
          syncOfflineNow(false);
        }
      });
    } else if (simulatedOffline) {
      setIsOnline(false);
    }
  }, [simulatedOffline, autoSyncOnReconnect, syncOfflineNow]);

  useEffect(() => {
    if (!isOnline) {
      setWsConnected(false);
      return;
    }
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const wsUrl = `${proto}://${window.location.host}/ws/events`;
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(wsUrl);
      ws.onopen = () => setWsConnected(true);
      ws.onclose = () => setWsConnected(false);
      ws.onmessage = () => setLastEventTick((n) => n + 1);
    } catch {
      setWsConnected(false);
    }
    return () => {
      if (ws) ws.close();
    };
  }, [isOnline]);

  const login = async (email: string, password: string) => {
    const res = await apiRequest<{ access_token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setStoredToken(res.access_token);
    setUser(res.user);
    addToast(`Signed in as ${res.user.full_name} (${res.user.role})`, 'success');
  };

  const register = async (payload: {
    email: string;
    full_name: string;
    password: string;
    phone?: string;
    role_name?: string;
    preferred_language?: string;
  }) => {
    const res = await apiRequest<{ access_token: string; user: AuthUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setStoredToken(res.access_token);
    setUser(res.user);
    addToast(`Registered & signed in as ${res.user.full_name}`, 'success');
  };

  const logout = () => {
    setStoredToken(null);
    setUser(null);
    addToast('Signed out', 'info');
  };

  const t = useCallback(
    (key: string) => TRANSLATIONS[language]?.[key] || TRANSLATIONS.en[key] || key,
    [language]
  );

  const pendingOfflineCount = offlineReports.filter(
    (r) => r.sync_status === 'PENDING SYNC' || r.sync_status === 'SYNC FAILED' || r.sync_status === 'SYNCING'
  ).length;

  return (
    <AppContext.Provider
      value={{
        user,
        authLoading,
        login,
        register,
        logout,
        language,
        setLanguage,
        t,
        theme,
        toggleTheme,
        autoSyncOnReconnect,
        setAutoSyncOnReconnect,
        toasts,
        addToast,
        wsConnected,
        lastEventTick,
        health,
        isOnline,
        simulatedOffline,
        setSimulatedOffline,
        offlineReports,
        pendingOfflineCount,
        isSyncingOffline,
        refreshOfflineQueue,
        syncOfflineNow,
        swRegistered,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
