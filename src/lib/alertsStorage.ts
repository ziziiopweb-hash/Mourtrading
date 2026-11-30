import type { MarketTicker, PriceAlert } from '../types/trading.ts';

export const ALERTS_UPDATED_EVENT = 'mourtrading:alerts-updated';

const MAX_ALERTS = 100;

export function resolveAlertsScopeUid(uid?: string | null): string {
  return uid && uid.trim() ? uid.trim() : 'guest';
}

export function alertsStorageKey(uid?: string | null): string {
  return `mourtrading_alerts_v1:${resolveAlertsScopeUid(uid)}`;
}

function emitAlertsUpdated(uid?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(
      new CustomEvent(ALERTS_UPDATED_EVENT, {
        detail: { uid: resolveAlertsScopeUid(uid) },
      }),
    );
  } catch {
    // Ignore CustomEvent issues
  }
}

export function readLocalAlerts(uid?: string | null): PriceAlert[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(alertsStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PriceAlert =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.symbol === 'string' &&
        typeof item.targetPrice === 'number' &&
        Number.isFinite(item.targetPrice),
    );
  } catch {
    return [];
  }
}

export function writeLocalAlerts(uid: string | null | undefined, alerts: PriceAlert[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(alertsStorageKey(uid), JSON.stringify(alerts.slice(0, MAX_ALERTS)));
    emitAlertsUpdated(uid);
  } catch {
    // Ignore storage quota errors
  }
}

function makeAlertId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `al_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  }
  return `al_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export interface CreateLocalAlertInput {
  uid?: string | null;
  symbol: string;
  condition: PriceAlert['condition'];
  targetPrice: number;
  targetPriceUpper?: number;
}

export interface CreateLocalAlertResult {
  alert?: PriceAlert;
  alerts: PriceAlert[];
  error?: 'INVALID_INPUT' | 'DUPLICATE';
}

export function createLocalAlert(input: CreateLocalAlertInput): CreateLocalAlertResult {
  const cleanSymbol = input.symbol.trim().toUpperCase();
  const numTarget = Number(input.targetPrice);
  const isEntryZone = input.condition === 'ENTRY_ZONE';
  const rawUpper = isEntryZone && input.targetPriceUpper !== undefined ? Number(input.targetPriceUpper) : undefined;

  const existing = readLocalAlerts(input.uid);

  if (
    !cleanSymbol ||
    !Number.isFinite(numTarget) ||
    numTarget <= 0 ||
    (isEntryZone && (rawUpper === undefined || !Number.isFinite(rawUpper) || rawUpper <= 0))
  ) {
    return { alerts: existing, error: 'INVALID_INPUT' };
  }

  const normalizedTarget = isEntryZone && rawUpper !== undefined ? Math.min(numTarget, rawUpper) : numTarget;
  const normalizedUpper = isEntryZone && rawUpper !== undefined ? Math.max(numTarget, rawUpper) : undefined;

  const duplicate = existing.some(
    (a) =>
      a.status === 'ACTIVE' &&
      a.symbol === cleanSymbol &&
      a.condition === input.condition &&
      a.targetPrice === normalizedTarget &&
      (input.condition !== 'ENTRY_ZONE' || a.targetPriceUpper === normalizedUpper),
  );

  if (duplicate) {
    return { alerts: existing, error: 'DUPLICATE' };
  }

  const newAlert: PriceAlert = {
    id: makeAlertId(),
    userId: resolveAlertsScopeUid(input.uid),
    symbol: cleanSymbol,
    condition: input.condition,
    targetPrice: normalizedTarget,
    targetPriceUpper: normalizedUpper,
    emailNotify: false,
    status: 'ACTIVE',
    createdAt: new Date().toISOString(),
  };

  const next = [newAlert, ...existing].slice(0, MAX_ALERTS);
  writeLocalAlerts(input.uid, next);
  return { alert: newAlert, alerts: next };
}

export function deleteLocalAlert(uid: string | null | undefined, id: string): PriceAlert[] {
  const existing = readLocalAlerts(uid);
  const next = existing.filter((a) => a.id !== id);
  writeLocalAlerts(uid, next);
  return next;
}

export function isAlertTriggeredByPrice(alert: PriceAlert, livePrice: number): boolean {
  if (!Number.isFinite(livePrice) || livePrice <= 0) return false;
  if (alert.condition === 'ABOVE' || alert.condition === 'TP_TARGET') {
    return livePrice >= alert.targetPrice;
  }
  if (alert.condition === 'BELOW' || alert.condition === 'SL_TARGET') {
    return livePrice <= alert.targetPrice;
  }
  if (alert.condition === 'ENTRY_ZONE') {
    const lo = Math.min(alert.targetPrice, alert.targetPriceUpper ?? alert.targetPrice);
    const hi = Math.max(alert.targetPrice, alert.targetPriceUpper ?? alert.targetPrice);
    return livePrice >= lo && livePrice <= hi;
  }
  return false;
}

export function evaluateAlertsAgainstTickers(
  uid: string | null | undefined,
  alerts: PriceAlert[],
  tickerMap: Map<string, MarketTicker>,
  fallbackPrices?: Record<string, number>,
): { alerts: PriceAlert[]; changed: boolean; newlyTriggered: PriceAlert[] } {
  if (alerts.length === 0) {
    return { alerts, changed: false, newlyTriggered: [] };
  }

  let changed = false;
  const newlyTriggered: PriceAlert[] = [];
  const nowIso = new Date().toISOString();

  const updated = alerts.map((al) => {
    if (al.status !== 'ACTIVE') return al;
    const live = tickerMap.get(al.symbol)?.lastPrice ?? fallbackPrices?.[al.symbol];
    if (typeof live !== 'number' || !Number.isFinite(live) || live <= 0) return al;
    if (!isAlertTriggeredByPrice(al, live)) return al;

    changed = true;
    const triggeredAlert: PriceAlert = {
      ...al,
      status: 'TRIGGERED',
      triggeredAt: nowIso,
    };
    newlyTriggered.push(triggeredAlert);
    return triggeredAlert;
  });

  if (changed) {
    writeLocalAlerts(uid, updated);
  }

  return { alerts: updated, changed, newlyTriggered };
}
