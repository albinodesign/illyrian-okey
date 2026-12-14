'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { MotionConfig } from 'motion/react';
import { CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';
import type { OnlineStats } from '../../shared/protocol';
import { translate, type Language, type Translator } from '../../lib/i18n';
import {
  DEFAULT_PREFERENCES,
  loadPreferences,
  loadProfile,
  savePreferences,
  saveProfile,
  type LocalProfile,
  type Preferences,
} from '../../lib/preferences';
import { gameSocket, type AppSocket } from '../../lib/socket';
import { soundEngine, type SoundName } from '../../lib/sound';

export type ConnectionStatus = 'connecting' | 'online' | 'offline';
export type ToastTone = 'info' | 'success' | 'error';

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface AppContextValue {
  prefs: Preferences;
  updatePrefs: (patch: Partial<Preferences>) => void;
  lang: Language;
  t: Translator;
  profile: LocalProfile;
  updateProfile: (profile: LocalProfile) => void;
  connection: ConnectionStatus;
  stats: OnlineStats | null;
  toast: (message: string, tone?: ToastTone) => void;
  playSound: (name: SoundName) => void;
  haptic: (pattern?: number | number[]) => void;
  reducedMotion: boolean;
  canInstall: boolean;
  isStandalone: boolean;
  isIos: boolean;
  promptInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Preferences>(DEFAULT_PREFERENCES);
  const [profile, setProfile] = useState<LocalProfile>({ name: '', avatarId: 0 });
  const [connection, setConnection] = useState<ConnectionStatus>('connecting');
  const [stats, setStats] = useState<OnlineStats | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [systemReduced, setSystemReduced] = useState(false);
  const [canInstall, setCanInstall] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const installEventRef = useRef<BeforeInstallPromptEvent | null>(null);
  const toastSeq = useRef(0);

  // Load local preferences and profile after hydration.
  useEffect(() => {
    setPrefs(loadPreferences());
    setProfile(loadProfile());
  }, []);

  // Reflect preferences on <html> and audio engine.
  useEffect(() => {
    soundEngine.setEnabled(prefs.sound);
    savePreferences(prefs);
    document.documentElement.lang = prefs.language;
  }, [prefs]);

  // System reduced-motion preference.
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setSystemReduced(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const reducedMotion =
    prefs.motion === 'reduced' || (prefs.motion === 'system' && systemReduced);

  useEffect(() => {
    document.documentElement.dataset.motion = reducedMotion ? 'reduced' : 'full';
  }, [reducedMotion]);

  // Unlock audio on the first user gesture (iOS requires a gesture).
  useEffect(() => {
    const unlock = () => soundEngine.unlock();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Socket connection lifecycle.
  useEffect(() => {
    const socket: AppSocket = gameSocket.getSocket();
    const onConnect = () => {
      setConnection('online');
      void gameSocket.getStats().then((s) => {
        if (s) setStats(s);
      });
    };
    const onDisconnect = (reason: string) => {
      if (reason === 'io client disconnect') return;
      setConnection('offline');
    };
    const onConnectError = () => {
      setConnection((prev) => (prev === 'online' ? 'offline' : prev));
    };
    const onStats = (next: OnlineStats) => setStats(next);

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);
    socket.on('stats:update', onStats);

    let cancelled = false;
    (async () => {
      try {
        await gameSocket.connect();
        if (cancelled) return;
        setConnection('online');
        const s = await gameSocket.getStats();
        if (!cancelled && s) setStats(s);
      } catch {
        if (!cancelled) setConnection('offline');
      }
    })();

    // Gentle retry loop while the app stays open (covers initial connection
    // failures that never fire an `online` event, e.g. flaky mobile networks).
    const retryTimer = window.setInterval(() => {
      const s = gameSocket.getSocket();
      if (!s.connected) void gameSocket.reconnect();
    }, 3500);

    const onOnline = () => {
      if (!gameSocket.getSocket().connected) {
        setConnection('connecting');
        void gameSocket.reconnect();
      }
    };
    const onOffline = () => setConnection('offline');
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      const s = gameSocket.getSocket();
      if (!s.connected) {
        setConnection('connecting');
        void gameSocket.reconnect();
      } else {
        setStats((prev) => prev);
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      window.clearInterval(retryTimer);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
      socket.off('stats:update', onStats);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // PWA: service worker registration + install prompt capture.
  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    setIsStandalone(standalone);
    const ua = navigator.userAgent || '';
    const ios =
      /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    setIsIos(ios);

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      installEventRef.current = event as BeforeInstallPromptEvent;
      setCanInstall(true);
    };
    const onInstalled = () => {
      installEventRef.current = null;
      setCanInstall(false);
      setIsStandalone(true);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);

    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      const register = () => {
        navigator.serviceWorker.register('/sw.js').catch(() => undefined);
      };
      if (document.readyState === 'complete') register();
      else window.addEventListener('load', register, { once: true });
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const updatePrefs = useCallback((patch: Partial<Preferences>) => {
    setPrefs((prev) => ({ ...prev, ...patch }));
  }, []);

  const updateProfile = useCallback((next: LocalProfile) => {
    setProfile(next);
    saveProfile(next);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);

  const toast = useCallback(
    (message: string, tone: ToastTone = 'info') => {
      toastSeq.current += 1;
      const id = toastSeq.current;
      setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
      window.setTimeout(() => dismissToast(id), tone === 'error' ? 4200 : 3000);
    },
    [dismissToast],
  );

  const playSound = useCallback(
    (name: SoundName) => {
      soundEngine.play(name);
    },
    [],
  );

  const haptic = useCallback(
    (pattern: number | number[] = 8) => {
      if (!prefs.haptics) return;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(pattern);
        } catch {
          // ignore
        }
      }
    },
    [prefs.haptics],
  );

  const promptInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const evt = installEventRef.current;
    if (!evt) return 'unavailable';
    try {
      await evt.prompt();
      const choice = await evt.userChoice;
      installEventRef.current = null;
      setCanInstall(false);
      return choice.outcome;
    } catch {
      return 'unavailable';
    }
  }, []);

  const lang = prefs.language;
  const t = useCallback<Translator>((key, vars) => translate(lang, key, vars), [lang]);

  const value = useMemo<AppContextValue>(
    () => ({
      prefs,
      updatePrefs,
      lang,
      t,
      profile,
      updateProfile,
      connection,
      stats,
      toast,
      playSound,
      haptic,
      reducedMotion,
      canInstall,
      isStandalone,
      isIos,
      promptInstall,
    }),
    [
      prefs,
      updatePrefs,
      lang,
      t,
      profile,
      updateProfile,
      connection,
      stats,
      toast,
      playSound,
      haptic,
      reducedMotion,
      canInstall,
      isStandalone,
      isIos,
      promptInstall,
    ],
  );

  return (
    <AppContext.Provider value={value}>
      <MotionConfig reducedMotion={reducedMotion ? 'always' : 'never'}>{children}</MotionConfig>
      <div className="toast-viewport" role="status" aria-live="polite">
        {toasts.map((item) => (
          <div key={item.id} className="toast-item" data-tone={item.tone}>
            {item.tone === 'error' ? (
              <TriangleAlert size={16} className="shrink-0 text-red-300" />
            ) : item.tone === 'success' ? (
              <CheckCircle2 size={16} className="shrink-0 text-emerald-300" />
            ) : (
              <Info size={16} className="shrink-0 text-[#e6cc93]" />
            )}
            <span className="min-w-0 flex-1">{item.message}</span>
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => dismissToast(item.id)}
              className="ml-1 opacity-60 hover:opacity-100"
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}
