import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ClerkFailed, ClerkProvider, useAuth, useClerk, useUser } from '@clerk/react';
import { registerIdTokenGetter } from '../lib/api.ts';
import { isAdminClerkUser } from '../lib/adminAuth.ts';
import { SafeClerkStateProvider, type SafeClerkUser } from '../lib/safeClerk.tsx';
import {
  BINANCE_PUBLIC_WS_URLS,
  fetchDirectBinanceTickers,
  formatMarketFeedError,
} from '../lib/binancePublic.ts';
import {
  checkLocalProByEmail,
  fetchPlansConfig,
  fetchUserProStatus,
  resolveProFromClerkMetadata,
  subscribeToProRealtime,
} from '../lib/proService.ts';
import {
  buildFallbackMarketNews,
  normalizeRawNewsItem,
  type ClassifiedMarketNews,
} from '../lib/marketNews.ts';
import {
  evaluateAndDispatchNewsNotifications,
  loadStoredNotifications,
  markAllStoredNotificationsRead,
  markStoredNotificationRead,
  NOTIFICATIONS_UPDATED_EVENT,
  readNewsNotificationsEnabled,
  saveNewsNotificationsEnabled,
} from '../lib/newsNotifications.ts';
import { getT } from '../i18n/translations.ts';
import type {
  AppNotification,
  Language,
  MarketTicker,
  ProPlanCycle,
  ServiceReadiness,
  UserProfile,
} from '../types/trading.ts';

const DEFAULT_CLERK_PUBLISHABLE_KEY =
  'pk_test_dGFsZW50ZWQtcGhvZW5peC03NTU5LmNsZXJrLmFjY291bnRzLmRldiQ';

interface AppContextValue {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: ReturnType<typeof getT>;
  route: string;
  navigate: (path: string) => void;
  user: UserProfile | null;
  isAdmin: boolean;
  isPro: boolean;
  authLoading: boolean;
  clerkActive: boolean;
  clerkError: string | null;
  readiness: ServiceReadiness | null;
  announcement: string;
  refreshSession: () => Promise<void>;
  openClerkSignIn: () => void;
  openClerkSignUp: () => void;
  logout: () => Promise<void>;
  tickers: MarketTicker[];
  tickerMap: Map<string, MarketTicker>;
  wsConnected: boolean;
  lastTickAt: number | null;
  marketLoading: boolean;
  marketError: string | null;
  refreshMarkets: () => Promise<void>;
  watchlist: string[];
  toggleWatchlist: (symbol: string) => Promise<void>;
  notifications: AppNotification[];
  unreadCount: number;
  refreshNotifications: () => Promise<void>;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  newsNotificationsEnabled: boolean;
  setNewsNotificationsEnabled: (enabled: boolean) => void;
  activeNewsToast: AppNotification | null;
  dismissNewsToast: () => void;
  notifyNewOrImportantNews: (items: ClassifiedMarketNews[]) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

interface ClerkBridgeProps {
  clerkActive: boolean;
  clerkLoaded: boolean;
  clerkSignedIn: boolean;
  clerkUserId: string | null;
  clerkEmail: string | null;
  clerkDisplayName: string | null;
  clerkAdmin: boolean;
  clerkPublicMetadata: Record<string, unknown> | null;
  clerkError: string | null;
  clerkSignOut: (() => Promise<void>) | null;
  clerkOpenSignIn: (() => void) | null;
  clerkOpenSignUp: (() => void) | null;
  onClerkPublishableKey: (key: string) => void;
  children: React.ReactNode;
}

function isValidClerkPublishableKey(key: string): boolean {
  return /^pk_(test|live)_[A-Za-z0-9+/=_-]+$/.test(key.trim());
}

function AppStateCore({
  clerkActive,
  clerkLoaded,
  clerkSignedIn,
  clerkUserId,
  clerkEmail,
  clerkDisplayName,
  clerkAdmin,
  clerkPublicMetadata,
  clerkError,
  clerkSignOut,
  clerkOpenSignIn,
  clerkOpenSignUp,
  onClerkPublishableKey,
  children,
}: ClerkBridgeProps) {
  const [language, setLanguageState] = useState<Language>(() => {
    try {
      const saved = typeof window !== 'undefined' ? localStorage.getItem('mour_lang') : null;
      return saved === 'en' ? 'en' : 'ar';
    } catch {
      return 'ar';
    }
  });

  const [route, setRoute] = useState<string>(() => {
    if (typeof window === 'undefined') return '/';
    return window.location.pathname + window.location.search;
  });

  const [user, setUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [readiness, setReadiness] = useState<ServiceReadiness | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const [tickers, setTickers] = useState<MarketTicker[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [lastTickAt, setLastTickAt] = useState<number | null>(null);
  const [marketLoading, setMarketLoading] = useState(true);
  const [marketError, setMarketError] = useState<string | null>(null);

  const [watchlist, setWatchlist] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('mour_guest_watchlist');
      return saved ? (JSON.parse(saved) as string[]) : ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT'];
    } catch {
      return ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT'];
    }
  });

  const [notifications, setNotifications] = useState<AppNotification[]>(() =>
    loadStoredNotifications(null),
  );
  const [newsNotificationsEnabled, setNewsNotificationsEnabledState] = useState<boolean>(() =>
    readNewsNotificationsEnabled(null),
  );
  const [activeNewsToast, setActiveNewsToast] = useState<AppNotification | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const routeRef = useRef(route);
  routeRef.current = route;

  // Sync HTML dir/lang with Arabic RTL default
  useEffect(() => {
    const root = document.documentElement;
    root.lang = language;
    root.dir = language === 'ar' ? 'rtl' : 'ltr';
    try {
      localStorage.setItem('mour_lang', language);
    } catch {
      // Ignore sandboxed storage restriction
    }
  }, [language]);

  const setLanguage = useCallback((lang: Language) => {
    setLanguageState(lang);
  }, []);

  // SPA navigation
  const navigate = useCallback((path: string) => {
    if (typeof window === 'undefined') return;
    if (window.location.pathname + window.location.search !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute(path);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoute(window.location.pathname + window.location.search);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const refreshNotifications = useCallback(async () => {
    setNotifications(loadStoredNotifications(user?.uid));
    setNewsNotificationsEnabledState(readNewsNotificationsEnabled(user?.uid));
  }, [user]);

  const markNotificationRead = useCallback(
    (id: string) => {
      markStoredNotificationRead(id, user?.uid);
      setNotifications(loadStoredNotifications(user?.uid));
    },
    [user],
  );

  const markAllNotificationsRead = useCallback(() => {
    markAllStoredNotificationsRead(user?.uid);
    setNotifications(loadStoredNotifications(user?.uid));
  }, [user]);

  const setNewsNotificationsEnabled = useCallback(
    (enabled: boolean) => {
      saveNewsNotificationsEnabled(enabled, user?.uid);
      setNewsNotificationsEnabledState(enabled);
    },
    [user],
  );

  const dismissNewsToast = useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setActiveNewsToast(null);
  }, []);

  const showNewsToast = useCallback((notif: AppNotification) => {
    setActiveNewsToast(notif);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setActiveNewsToast(null);
    }, 9500);
  }, []);

  const notifyNewOrImportantNews = useCallback(
    (items: ClassifiedMarketNews[]) => {
      const { created, latestToast } = evaluateAndDispatchNewsNotifications(items, {
        uid: user?.uid,
        language,
      });
      if (created.length > 0) {
        setNotifications(loadStoredNotifications(user?.uid));
      }
      if (latestToast) {
        showNewsToast(latestToast);
      }
    },
    [user?.uid, language, showNewsToast],
  );

  useEffect(() => {
    const syncNotifs = () => {
      setNotifications(loadStoredNotifications(user?.uid));
      setNewsNotificationsEnabledState(readNewsNotificationsEnabled(user?.uid));
    };
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, syncNotifs);
    return () => window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, syncNotifs);
  }, [user?.uid]);

  const refreshSession = useCallback(async () => {
    setAuthLoading(true);
    try {
      const plansCfg = await fetchPlansConfig().catch(() => null);
      if (plansCfg?.announcement) {
        setAnnouncement(plansCfg.announcement);
      }

      if (clerkSignedIn && clerkUserId) {
        const now = new Date().toISOString();
        const fallbackEmail = (clerkEmail || '').trim().toLowerCase();
        const resolvedName =
          clerkDisplayName || (fallbackEmail ? fallbackEmail.split('@')[0] : 'Trader');

        const clerkMetaPro = resolveProFromClerkMetadata(clerkPublicMetadata);
        const localEmailPro = checkLocalProByEmail(fallbackEmail);
        const supabasePro = fallbackEmail
          ? await fetchUserProStatus(fallbackEmail).catch(() => null)
          : null;

        const effectiveIsPro = Boolean(
          clerkAdmin ||
            supabasePro?.isPro ||
            clerkMetaPro.isPro ||
            localEmailPro.isPro,
        );
        const effectiveCycle: ProPlanCycle | undefined =
          supabasePro?.cycle || clerkMetaPro.cycle || localEmailPro.cycle;
        const effectiveExpiresAt =
          supabasePro?.expiresAt ?? clerkMetaPro.expiresAt ?? localEmailPro.expiresAt ?? null;

        setUser({
          uid: clerkUserId,
          clerkUserId,
          email: fallbackEmail,
          displayName: resolvedName,
          role: clerkAdmin ? 'admin' : 'user',
          plan: effectiveIsPro ? 'pro' : 'free',
          isPro: effectiveIsPro,
          proCycle: effectiveCycle,
          proExpiresAt: effectiveExpiresAt,
          status: 'active',
          createdAt: now,
          updatedAt: now,
          lastLoginAt: now,
        });

        const currentPath = routeRef.current.split('?')[0];
        if (currentPath === '/login' || currentPath === '/register' || currentPath === '/verify-otp') {
          navigate('/dashboard');
        }

        try {
          const savedWl = localStorage.getItem(`mour_watchlist:${clerkUserId}`);
          if (savedWl) {
            const parsed = JSON.parse(savedWl);
            if (Array.isArray(parsed) && parsed.length > 0) {
              setWatchlist(parsed as string[]);
            }
          }
        } catch {
          // Ignore storage error
        }
      } else {
        setUser(null);
      }
    } catch {
      if (!clerkSignedIn) {
        setUser(null);
      }
    } finally {
      setAuthLoading(false);
    }
  }, [
    clerkAdmin,
    clerkDisplayName,
    clerkEmail,
    clerkPublicMetadata,
    clerkSignedIn,
    clerkUserId,
    navigate,
  ]);

  // Initial Clerk + Supabase Pro session hydration
  useEffect(() => {
    refreshSession();
  }, [clerkLoaded, clerkSignedIn, clerkUserId, clerkDisplayName, clerkAdmin, clerkPublicMetadata, refreshSession]);

  // Real-time Supabase listener for Pro subscription approvals/revocations
  useEffect(() => {
    if (!clerkSignedIn || !clerkEmail) return;
    const unsubscribe = subscribeToProRealtime(() => {
      void refreshSession();
    });
    return () => {
      unsubscribe();
    };
  }, [clerkSignedIn, clerkEmail, refreshSession]);

  useEffect(() => {
    void refreshNotifications();
  }, [user, refreshNotifications]);

  // Background Market News & Impact Monitor -> triggers 'News · أبرز تطورات السوق' alerts
  useEffect(() => {
    let active = true;

    const pollMarketNews = async () => {
      try {
        const res = await fetch('/api/market/news');
        if (res.ok) {
          const json = (await res.json()) as { items?: ClassifiedMarketNews[] };
          if (active && Array.isArray(json.items) && json.items.length > 0) {
            notifyNewOrImportantNews(json.items);
            return;
          }
        }
      } catch {
        // Fall through to direct CryptoCompare fetch
      }

      try {
        const directRes = await fetch('https://min-api.cryptocompare.com/data/v2/news/?lang=EN');
        if (directRes.ok) {
          const json = (await directRes.json()) as {
            Data?: Array<{
              id: string;
              title: string;
              body: string;
              url: string;
              source: string;
              published_on: number;
              categories?: string;
            }>;
          };
          const rawList = Array.isArray(json.Data) ? json.Data.slice(0, 24) : [];
          if (active && rawList.length > 0) {
            notifyNewOrImportantNews(rawList.map(normalizeRawNewsItem));
            return;
          }
        }
      } catch {
        // Fall back to curated market brief when offline
      }

      if (active) {
        notifyNewOrImportantNews(buildFallbackMarketNews());
      }
    };

    const initialTimer = setTimeout(() => {
      if (active) void pollMarketNews();
    }, 1800);
    const pollInterval = setInterval(() => {
      if (active) void pollMarketNews();
    }, 120_000);

    return () => {
      active = false;
      clearTimeout(initialTimer);
      clearInterval(pollInterval);
    };
  }, [notifyNewOrImportantNews]);

  const openClerkSignIn = useCallback(() => {
    if (clerkOpenSignIn) {
      clerkOpenSignIn();
    } else {
      navigate('/login');
    }
  }, [clerkOpenSignIn, navigate]);

  const openClerkSignUp = useCallback(() => {
    if (clerkOpenSignUp) {
      clerkOpenSignUp();
    } else {
      navigate('/register');
    }
  }, [clerkOpenSignUp, navigate]);

  const logout = useCallback(async () => {
    if (clerkSignOut) {
      await clerkSignOut().catch((err) => {
        console.error('[Clerk signOut error]', err);
      });
    }
    setUser(null);
    setNotifications(loadStoredNotifications(null));
    navigate('/');
  }, [clerkSignOut, navigate]);

  const refreshMarkets = useCallback(async () => {
    try {
      setMarketError(null);
      const res = await fetchDirectBinanceTickers(250);
      setTickers(res.tickers);
      setLastTickAt(res.fetchedAt || Date.now());
    } catch (err) {
      setMarketError(formatMarketFeedError(err, language));
    } finally {
      setMarketLoading(false);
    }
  }, [language]);

  useEffect(() => {
    refreshMarkets();
  }, [refreshMarkets]);

  // Direct Binance Public WebSocket stream with multi-endpoint & REST polling fallback
  useEffect(() => {
    let ws: WebSocket | null = null;
    let attempt = 0;
    let urlIdx = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let fallbackPollTimer: ReturnType<typeof setInterval> | null = null;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const wsUrl = BINANCE_PUBLIC_WS_URLS[urlIdx % BINANCE_PUBLIC_WS_URLS.length];
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        setWsConnected(false);
        return;
      }

      ws.onopen = () => {
        attempt = 0;
        setWsConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data as string) as Array<{
            s: string;
            c: string;
            o: string;
            h: string;
            l: string;
            v: string;
            q: string;
            E: number;
          }>;
          if (!Array.isArray(parsed)) return;

          const now = Date.now();
          setWsConnected(true);
          setLastTickAt(now);

          const patchMap = new Map<
            string,
            { price: number; open: number; high: number; low: number; vol: number; qVol: number; ts: number }
          >();
          for (const item of parsed) {
            if (!item?.s || !item.s.endsWith('USDT')) continue;
            const price = Number(item.c);
            if (!Number.isFinite(price) || price <= 0) continue;
            patchMap.set(item.s, {
              price,
              open: Number(item.o),
              high: Number(item.h),
              low: Number(item.l),
              vol: Number(item.v),
              qVol: Number(item.q),
              ts: item.E || now,
            });
          }

          if (patchMap.size === 0) return;

          setTickers((prev) =>
            prev.map((tk) => {
              const p = patchMap.get(tk.symbol);
              if (!p) return tk;
              const priceChange = p.open > 0 ? p.price - p.open : tk.priceChange;
              const priceChangePercent =
                p.open > 0 ? Number((((p.price - p.open) / p.open) * 100).toFixed(2)) : tk.priceChangePercent;
              return {
                ...tk,
                lastPrice: p.price,
                priceChange,
                priceChangePercent,
                highPrice: p.high || tk.highPrice,
                lowPrice: p.low || tk.lowPrice,
                volume: p.vol || tk.volume,
                quoteVolume: p.qVol || tk.quoteVolume,
                updatedAt: p.ts,
              };
            }),
          );
        } catch {
          // ignore malformed frame
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!disposed) {
          urlIdx++;
          const waitMs = Math.min(1000 * Math.pow(2, attempt), 25_000);
          attempt++;
          reconnectTimer = setTimeout(connect, waitMs);
        }
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();
    fallbackPollTimer = setInterval(() => {
      if (!disposed) {
        void fetchDirectBinanceTickers(250)
          .then((res) => {
            if (disposed) return;
            setTickers(res.tickers);
            setLastTickAt(res.fetchedAt || Date.now());
          })
          .catch(() => {});
      }
    }, 30_000);

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (fallbackPollTimer) clearInterval(fallbackPollTimer);
      ws?.close();
    };
  }, []);

  const toggleWatchlist = useCallback(
    async (symbol: string) => {
      const upper = symbol.toUpperCase();
      const next = watchlist.includes(upper)
        ? watchlist.filter((s) => s !== upper)
        : [upper, ...watchlist].slice(0, 50);
      setWatchlist(next);
      try {
        localStorage.setItem('mour_guest_watchlist', JSON.stringify(next));
        if (user) {
          localStorage.setItem(`mour_watchlist:${user.uid}`, JSON.stringify(next));
        }
      } catch {
        // Ignore sandboxed storage restriction
      }
    },
    [watchlist, user],
  );

  const tickerMap = useMemo(() => {
    const map = new Map<string, MarketTicker>();
    for (const t of tickers) map.set(t.symbol, t);
    return map;
  }, [tickers]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  const t = useMemo(() => getT(language), [language]);

  return (
    <AppContext.Provider
      value={{
        language,
        setLanguage,
        t,
        route,
        navigate,
        user,
        isAdmin: Boolean(clerkActive && clerkAdmin),
        isPro: Boolean(user?.isPro || user?.plan === 'pro' || (clerkActive && clerkAdmin)),
        authLoading,
        clerkActive,
        clerkError,
        readiness,
        announcement,
        refreshSession,
        openClerkSignIn,
        openClerkSignUp,
        logout,
        tickers,
        tickerMap,
        wsConnected,
        lastTickAt,
        marketLoading,
        marketError,
        refreshMarkets,
        watchlist,
        toggleWatchlist,
        notifications,
        unreadCount,
        refreshNotifications,
        markNotificationRead,
        markAllNotificationsRead,
        newsNotificationsEnabled,
        setNewsNotificationsEnabled,
        activeNewsToast,
        dismissNewsToast,
        notifyNewOrImportantNews,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

function ClerkRuntimeBridge({
  clerkError,
  onClerkPublishableKey,
  children,
}: {
  clerkError: string | null;
  onClerkPublishableKey: (key: string) => void;
  children: React.ReactNode;
}) {
  const { isLoaded, isSignedIn, userId, getToken, signOut } = useAuth();
  const { isLoaded: clerkUserLoaded, user: clerkUser } = useUser();
  const clerk = useClerk();
  const isClerkAdmin = Boolean(
    isLoaded && clerkUserLoaded && isAdminClerkUser(clerkUser, isSignedIn),
  );
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;

  registerIdTokenGetter(async () => {
    try {
      const clerkToken = await getTokenRef.current();
      return clerkToken || null;
    } catch (err) {
      console.error('[Clerk getToken error]', err);
      return null;
    }
  });

  const handleSignOut = useCallback(async () => {
    await signOut();
  }, [signOut]);

  const handleOpenSignIn = useCallback(() => {
    try {
      clerk.openSignIn({ fallbackRedirectUrl: '/dashboard' });
    } catch (err) {
      console.error('[Clerk openSignIn error]', err);
    }
  }, [clerk]);

  const handleOpenSignUp = useCallback(() => {
    try {
      clerk.openSignUp({ fallbackRedirectUrl: '/dashboard' });
    } catch (err) {
      console.error('[Clerk openSignUp error]', err);
    }
  }, [clerk]);

  const unsafeMeta = (clerkUser?.unsafeMetadata || {}) as Record<string, unknown>;
  const resolvedDisplayName =
    (typeof unsafeMeta.displayName === 'string' && unsafeMeta.displayName.trim()) ||
    clerkUser?.fullName ||
    clerkUser?.firstName ||
    clerkUser?.username ||
    null;

  const safeClerkUser: SafeClerkUser | null = clerkUser
    ? {
        id: clerkUser.id,
        fullName: clerkUser.fullName,
        firstName: clerkUser.firstName,
        username: clerkUser.username,
        imageUrl: clerkUser.imageUrl,
        primaryEmailAddress: clerkUser.primaryEmailAddress
          ? { emailAddress: clerkUser.primaryEmailAddress.emailAddress }
          : null,
        emailAddresses: clerkUser.emailAddresses?.map((e) => ({
          emailAddress: e.emailAddress,
        })),
        publicMetadata: clerkUser.publicMetadata as Record<string, unknown>,
        unsafeMetadata: clerkUser.unsafeMetadata as Record<string, unknown>,
      }
    : null;

  return (
    <SafeClerkStateProvider
      value={{
        clerkAvailable: !clerkError,
        isLoaded: isLoaded && clerkUserLoaded,
        isSignedIn: Boolean(isSignedIn),
        user: safeClerkUser,
        openSignIn: (opts?: Record<string, unknown>) => {
          try {
            clerk.openSignIn({ fallbackRedirectUrl: '/dashboard', ...opts });
          } catch (err) {
            console.error('[Clerk openSignIn error]', err);
          }
        },
        openSignUp: (opts?: Record<string, unknown>) => {
          try {
            clerk.openSignUp({ fallbackRedirectUrl: '/dashboard', ...opts });
          } catch (err) {
            console.error('[Clerk openSignUp error]', err);
          }
        },
        signOut: handleSignOut,
      }}
    >
      <AppStateCore
        clerkActive={!clerkError}
        clerkLoaded={isLoaded && clerkUserLoaded}
        clerkSignedIn={Boolean(isSignedIn)}
        clerkUserId={userId || null}
        clerkEmail={clerkUser?.primaryEmailAddress?.emailAddress || null}
        clerkDisplayName={resolvedDisplayName}
        clerkAdmin={isClerkAdmin}
        clerkPublicMetadata={(clerkUser?.publicMetadata || null) as Record<string, unknown> | null}
        clerkError={clerkError}
        clerkSignOut={handleSignOut}
        clerkOpenSignIn={handleOpenSignIn}
        clerkOpenSignUp={handleOpenSignUp}
        onClerkPublishableKey={onClerkPublishableKey}
      >
        {children}
      </AppStateCore>
    </SafeClerkStateProvider>
  );
}

class ClerkSafeBoundary extends React.Component<
  {
    fallback: (errorMsg: string) => React.ReactNode;
    children: React.ReactNode;
  },
  { hasError: boolean; errorMsg: string }
> {
  constructor(props: { fallback: (errorMsg: string) => React.ReactNode; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMsg: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, errorMsg: error.message || 'Clerk initialization failed' };
  }

  componentDidCatch(error: Error) {
    console.error('[ClerkSafeBoundary]', error);
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback(this.state.errorMsg);
    }
    return this.props.children;
  }
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [clerkPublishableKey, setClerkPublishableKey] = useState<string>(() => {
    const envKey = (import.meta.env?.VITE_CLERK_PUBLISHABLE_KEY || '').trim();
    if (isValidClerkPublishableKey(envKey)) return envKey;
    if (isValidClerkPublishableKey(DEFAULT_CLERK_PUBLISHABLE_KEY)) return DEFAULT_CLERK_PUBLISHABLE_KEY;
    return '';
  });
  const [clerkLoadError, setClerkLoadError] = useState<string | null>(null);

  const handleClerkKey = useCallback(
    (key: string) => {
      const trimmed = key.trim();
      if (isValidClerkPublishableKey(trimmed) && trimmed !== clerkPublishableKey) {
        setClerkPublishableKey(trimmed);
      }
    },
    [clerkPublishableKey],
  );

  const validKey = Boolean(clerkPublishableKey && isValidClerkPublishableKey(clerkPublishableKey));
  const keyFormatError =
    clerkPublishableKey && !validKey
      ? 'Invalid Clerk Publishable Key format (expected pk_test_... or pk_live_...).'
      : null;

  const renderFallbackShell = (errMsg: string | null) => {
    registerIdTokenGetter(async () => null);
    return (
      <SafeClerkStateProvider
        value={{
          clerkAvailable: false,
          isLoaded: true,
          isSignedIn: false,
          user: null,
          openSignIn: () => {},
          openSignUp: () => {},
          signOut: async () => {},
        }}
      >
        <AppStateCore
          clerkActive={false}
          clerkLoaded={true}
          clerkSignedIn={false}
          clerkUserId={null}
          clerkEmail={null}
          clerkDisplayName={null}
          clerkAdmin={false}
          clerkPublicMetadata={null}
          clerkError={errMsg}
          clerkSignOut={null}
          clerkOpenSignIn={null}
          clerkOpenSignUp={null}
          onClerkPublishableKey={handleClerkKey}
        >
          {children}
        </AppStateCore>
      </SafeClerkStateProvider>
    );
  };

  if (validKey) {
    return (
      <ClerkSafeBoundary fallback={(errMsg) => renderFallbackShell(errMsg)}>
        <ClerkProvider
          publishableKey={clerkPublishableKey}
          afterSignOutUrl="/"
          signInUrl="/login"
          signUpUrl="/register"
          signInFallbackRedirectUrl="/dashboard"
          signUpFallbackRedirectUrl="/dashboard"
        >
          <ClerkFailed>
            <ClerkFailureNotifier onFail={setClerkLoadError} />
          </ClerkFailed>
          <ClerkRuntimeBridge
            clerkError={clerkLoadError}
            onClerkPublishableKey={handleClerkKey}
          >
            {children}
          </ClerkRuntimeBridge>
        </ClerkProvider>
      </ClerkSafeBoundary>
    );
  }

  return renderFallbackShell(keyFormatError);
}

function ClerkFailureNotifier({ onFail }: { onFail: (msg: string) => void }) {
  useEffect(() => {
    const msg = 'Clerk JS could not load in this browser context. Check domain settings or network access.';
    console.error('[ClerkFailed]', msg);
    onFail(msg);
  }, [onFail]);
  return null;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
