import type { ClassifiedMarketNews } from './marketNews.ts';
import type { AppNotification, Language } from '../types/trading.ts';

export const NEWS_NOTIFICATION_TITLE = 'News · أبرز تطورات السوق';
export const NOTIFICATIONS_UPDATED_EVENT = 'mourtrading:notifications-updated';

const LS_SEEN_NEWS_KEY = 'mourtrading_seen_news_v1';
const MAX_STORED_NOTIFICATIONS = 60;
const MAX_SEEN_IDS = 200;

export function resolveNotificationScope(uid?: string | null): string {
  return uid && uid.trim() ? uid.trim() : 'guest';
}

export function notificationsStorageKey(uid?: string | null): string {
  return `mourtrading_notifications_v1:${resolveNotificationScope(uid)}`;
}

export function prefsStorageKey(uid?: string | null): string {
  return `mourtrading_notif_prefs_v1:${resolveNotificationScope(uid)}`;
}

export function readNewsNotificationsEnabled(uid?: string | null): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const scopedRaw = localStorage.getItem(prefsStorageKey(uid));
    if (scopedRaw) {
      const parsed = JSON.parse(scopedRaw) as Record<string, unknown>;
      if (typeof parsed.newsNotificationsEnabled === 'boolean') {
        return parsed.newsNotificationsEnabled;
      }
    }
    if (uid) {
      const guestRaw = localStorage.getItem(prefsStorageKey(null));
      if (guestRaw) {
        const parsed = JSON.parse(guestRaw) as Record<string, unknown>;
        if (typeof parsed.newsNotificationsEnabled === 'boolean') {
          return parsed.newsNotificationsEnabled;
        }
      }
    }
  } catch {
    // ignore storage restriction
  }
  return true;
}

export function saveNewsNotificationsEnabled(enabled: boolean, uid?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const key = prefsStorageKey(uid);
    const prevRaw = localStorage.getItem(key);
    const prev = prevRaw ? (JSON.parse(prevRaw) as Record<string, unknown>) : {};
    localStorage.setItem(
      key,
      JSON.stringify({
        ...prev,
        newsNotificationsEnabled: enabled,
        updatedAt: new Date().toISOString(),
      }),
    );
    window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT));
  } catch {
    // ignore
  }
}

export function loadStoredNotifications(uid?: string | null): AppNotification[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(notificationsStorageKey(uid));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as AppNotification[];
    }
  } catch {
    // ignore
  }
  return [];
}

export function persistStoredNotifications(items: AppNotification[], uid?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      notificationsStorageKey(uid),
      JSON.stringify(items.slice(0, MAX_STORED_NOTIFICATIONS)),
    );
    window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT));
  } catch {
    // ignore
  }
}

export function markStoredNotificationRead(id: string, uid?: string | null): void {
  const list = loadStoredNotifications(uid);
  const next = list.map((n) => (n.id === id ? { ...n, read: true } : n));
  persistStoredNotifications(next, uid);
}

export function markAllStoredNotificationsRead(uid?: string | null): void {
  const list = loadStoredNotifications(uid);
  const next = list.map((n) => ({ ...n, read: true }));
  persistStoredNotifications(next, uid);
}

function readSeenNewsIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LS_SEEN_NEWS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function writeSeenNewsIds(ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LS_SEEN_NEWS_KEY, JSON.stringify(ids.slice(0, MAX_SEEN_IDS)));
  } catch {
    // ignore
  }
}

function formatImpactTag(impact: ClassifiedMarketNews['impact'], lang: Language): string {
  if (impact === 'POSITIVE') return lang === 'ar' ? 'إيجابي 🟢' : 'Positive 🟢';
  if (impact === 'NEGATIVE') return lang === 'ar' ? 'سلبي 🔴' : 'Negative 🔴';
  return lang === 'ar' ? 'محايد ⚪' : 'Neutral ⚪';
}

function formatAssetsSummary(assets: string[], lang: Language): string {
  const mapped = assets.slice(0, 3).map((a) => {
    if (a === 'MARKET') return lang === 'ar' ? 'السوق العام' : 'Overall Market';
    if (a === 'MACRO') return lang === 'ar' ? 'الاقتصاد الكلي' : 'Macro';
    if (a === 'REGULATION') return lang === 'ar' ? 'التنظيم' : 'Regulation';
    if (a === 'ALTCOINS') return lang === 'ar' ? 'العملات البديلة' : 'Altcoins';
    return a;
  });
  return mapped.join(' · ');
}

function triggerBrowserNotification(title: string, body: string): void {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
  if (Notification.permission !== 'granted') return;
  try {
    new Notification(title, {
      body,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: 'mouritrading-market-news',
    });
  } catch {
    // Some embedded iframe environments restrict Notification constructor
  }
}

export interface DispatchedNewsAlerts {
  created: AppNotification[];
  latestToast: AppNotification | null;
}

export function evaluateAndDispatchNewsNotifications(
  items: ClassifiedMarketNews[],
  options: {
    uid?: string | null;
    language: Language;
  },
): DispatchedNewsAlerts {
  if (!Array.isArray(items) || items.length === 0) {
    return { created: [], latestToast: null };
  }

  const enabled = readNewsNotificationsEnabled(options.uid);
  const seenPrev = readSeenNewsIds();
  const seenSet = new Set(seenPrev);
  const isFirstVisit = seenPrev.length === 0;

  const unseenItems = items.filter((it) => !seenSet.has(it.id));
  if (unseenItems.length === 0) {
    return { created: [], latestToast: null };
  }

  // Always record all fetched IDs as seen so we don't repeatedly notify on the same item
  const mergedSeen = Array.from(new Set([...items.map((it) => it.id), ...seenPrev]));
  writeSeenNewsIds(mergedSeen);

  if (!enabled) {
    return { created: [], latestToast: null };
  }

  // Prioritize HIGH importance & market-wide/macro news, then newest unseen stories
  const rankedUnseen = [...unseenItems].sort((a, b) => {
    const score = (x: ClassifiedMarketNews) =>
      (x.importance === 'HIGH' ? 10 : x.importance === 'MEDIUM' ? 4 : 0) +
      (x.scope !== 'SECTOR_COIN' ? 3 : 0) +
      (x.impact !== 'NEUTRAL' ? 2 : 0);
    const diff = score(b) - score(a);
    if (diff !== 0) return diff;
    return b.publishedOn - a.publishedOn;
  });

  // On initial visit notify for the single top breaking/important market item;
  // on subsequent updates notify up to 2 newly arrived or important items.
  const toNotify = isFirstVisit
    ? rankedUnseen.slice(0, 1)
    : rankedUnseen
        .filter((it) => !it.isFallback && (it.importance === 'HIGH' || it.importance === 'MEDIUM' || unseenItems.length <= 3))
        .slice(0, 2);

  const selected = toNotify.length > 0 ? toNotify : rankedUnseen.slice(0, 1);

  const existingNotifs = loadStoredNotifications(options.uid);
  const existingIds = new Set(existingNotifs.map((n) => n.id));
  const scopeUid = resolveNotificationScope(options.uid);
  const created: AppNotification[] = [];

  for (const item of selected) {
    const notifId = `news_${item.id}`;
    if (existingIds.has(notifId)) continue;

    const impactLabel = formatImpactTag(item.impact, options.language);
    const assetsLabel = formatAssetsSummary(item.affectedAssets, options.language);
    const effectText =
      options.language === 'ar' ? item.marketEffectSummaryAr : item.marketEffectSummaryEn;

    const notif: AppNotification = {
      id: notifId,
      userId: scopeUid,
      type: 'MARKET_NEWS',
      title: NEWS_NOTIFICATION_TITLE,
      badgeLabel: NEWS_NOTIFICATION_TITLE,
      message: `${impactLabel} · ${assetsLabel} — ${item.title} (${effectText})`,
      targetPath: '/news',
      importance: item.importance,
      impact: item.impact,
      read: false,
      createdAt: new Date().toISOString(),
    };

    created.push(notif);
  }

  if (created.length > 0) {
    const mergedNotifs = [...created, ...existingNotifs].slice(0, MAX_STORED_NOTIFICATIONS);
    persistStoredNotifications(mergedNotifs, options.uid);
    const lead = created[0];
    triggerBrowserNotification(NEWS_NOTIFICATION_TITLE, lead.message);
    return { created, latestToast: lead };
  }

  return { created: [], latestToast: null };
}
