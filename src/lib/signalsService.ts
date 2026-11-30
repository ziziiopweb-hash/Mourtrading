import { detectAutoSignalOpportunity, roundSignalPrice } from './autoSignalScanner.ts';
import { fetchDirectBinanceKlines } from './binancePublic.ts';
import {
  computeSignalResultPercent,
  evaluateSignalAgainstPrice,
  isSignalMonitoringTerminal,
} from './signalEvaluator.ts';
import { supabase } from './supabase.ts';
import type {
  AutoSignalsConfig,
  MarketTicker,
  SignalAccessTier,
  SignalDirection,
  SignalEvent,
  SignalSource,
  SignalStatus,
  SignalTradeType,
  Timeframe,
  TradingSignal,
} from '../types/trading.ts';

const LS_SIGNALS_KEY = 'mourtrading_signals_v1';
const LS_EVENTS_KEY = 'mourtrading_signal_events_v1';
const LS_AUTO_CFG_KEY = 'mourtrading_auto_signals_cfg_v1';
const LS_MONITOR_ENABLED_KEY = 'mourtrading_price_monitor_enabled_v1';
const LS_TP_ALLOC_KEY = 'mourtrading_tp_alloc_v1';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SignalWithLive = TradingSignal & { livePrice?: number | null };

export interface CreateSignalPayload {
  symbol: string;
  tradeType: SignalTradeType;
  direction: SignalDirection;
  accessTier?: SignalAccessTier;
  timeframe: Timeframe;
  entryLow: number;
  entryHigh?: number;
  tp1: number;
  tp2?: number;
  tp3?: number;
  tpAllocations?: [number, number, number];
  stopLoss: number;
  explanation?: string;
  source?: SignalSource;
}

export interface UpdateSignalPayload {
  symbol?: string;
  tradeType?: SignalTradeType;
  direction?: SignalDirection;
  accessTier?: SignalAccessTier;
  timeframe?: Timeframe;
  entryLow?: number;
  entryHigh?: number;
  tp1?: number;
  tp2?: number;
  tp3?: number;
  tpAllocations?: [number, number, number];
  stopLoss?: number;
  explanation?: string;
  status?: SignalStatus;
}

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocalJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota or sandboxed storage errors
  }
}

function getSavedTpAllocations(signalId: string): [number, number, number] {
  const map = readLocalJson<Record<string, [number, number, number]>>(LS_TP_ALLOC_KEY, {});
  const val = map[signalId];
  if (Array.isArray(val) && val.length === 3) {
    return [Number(val[0]) || 30, Number(val[1]) || 40, Number(val[2]) || 30];
  }
  return [30, 40, 30];
}

function saveTpAllocations(signalId: string, alloc?: [number, number, number]): [number, number, number] {
  const normalized: [number, number, number] =
    Array.isArray(alloc) && alloc.length === 3
      ? [Number(alloc[0]) || 30, Number(alloc[1]) || 40, Number(alloc[2]) || 30]
      : [30, 40, 30];
  const map = readLocalJson<Record<string, [number, number, number]>>(LS_TP_ALLOC_KEY, {});
  map[signalId] = normalized;
  writeLocalJson(LS_TP_ALLOC_KEY, map);
  return normalized;
}

export function getPriceMonitoringEnabled(): boolean {
  try {
    const raw = localStorage.getItem(LS_MONITOR_ENABLED_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

export function setPriceMonitoringEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(LS_MONITOR_ENABLED_KEY, String(enabled));
  } catch {
    // Ignore storage error
  }
}

function defaultAutoConfig(): AutoSignalsConfig {
  return {
    enabled: false,
    timeframe: '1h',
    cooldownMinutes: 120,
    maxActiveSignals: 6,
    minQuoteVolumeUsdt: 10_000_000,
    lastScanAt: null,
    lastScanSummary: '',
    updatedAt: new Date().toISOString(),
  };
}

export function normalizeSymbolInput(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!cleaned) return '';
  if (
    cleaned.endsWith('USDT') ||
    cleaned.endsWith('USDC') ||
    cleaned.endsWith('FDUSD') ||
    cleaned.endsWith('BTC') ||
    cleaned.endsWith('ETH')
  ) {
    return cleaned;
  }
  return `${cleaned}USDT`;
}

function normalizeCreatePayload(input: CreateSignalPayload) {
  const symbol = normalizeSymbolInput(input.symbol);
  if (!symbol || symbol.length < 4) {
    throw new Error('يرجى إدخال رمز زوج صالح مثل BTCUSDT');
  }

  const rawLow = Number(input.entryLow);
  const rawHigh = Number(input.entryHigh || input.entryLow);
  const entryLow = Math.min(rawLow, rawHigh);
  const entryHigh = Math.max(rawLow, rawHigh);
  const stopLoss = Number(input.stopLoss);
  const tp1 = Number(input.tp1);
  const refEntry = (entryLow + entryHigh) / 2;
  const direction: SignalDirection =
    input.direction === 'SHORT' || stopLoss > entryHigh ? 'SHORT' : 'LONG';

  if (
    !Number.isFinite(entryLow) ||
    entryLow <= 0 ||
    !Number.isFinite(stopLoss) ||
    stopLoss <= 0 ||
    !Number.isFinite(tp1) ||
    tp1 <= 0
  ) {
    throw new Error('يرجى إدخال أسعار صالحة للدخول والهدف ووقف الخسارة');
  }

  let tp2: number;
  let tp3: number;

  if (direction === 'SHORT') {
    const risk = Math.max(stopLoss - refEntry, refEntry * 0.01);
    tp2 =
      input.tp2 && Number(input.tp2) > 0
        ? Number(input.tp2)
        : roundSignalPrice(Math.max(tp1 - risk * 0.9, tp1 * 0.985));
    tp3 =
      input.tp3 && Number(input.tp3) > 0
        ? Number(input.tp3)
        : roundSignalPrice(Math.max(tp2 - risk * 1.1, tp2 * 0.98));

    if (stopLoss <= entryHigh || tp1 >= entryLow || tp2 >= tp1 || tp3 >= tp2 || tp3 <= 0) {
      throw new Error(
        'في صفقات البيع (SHORT): يجب أن يكون وقف الخسارة أعلى من الدخول، والأهداف أقل من الدخول بالترتيب (TP3 < TP2 < TP1).',
      );
    }
  } else {
    const risk = Math.max(refEntry - stopLoss, refEntry * 0.01);
    tp2 =
      input.tp2 && Number(input.tp2) > 0
        ? Number(input.tp2)
        : roundSignalPrice(tp1 + risk * 0.9);
    tp3 =
      input.tp3 && Number(input.tp3) > 0
        ? Number(input.tp3)
        : roundSignalPrice(tp2 + risk * 1.1);

    if (stopLoss >= entryLow || tp1 <= entryHigh || tp2 <= tp1 || tp3 <= tp2) {
      throw new Error(
        'في صفقات الشراء (Spot/LONG): يجب أن يكون وقف الخسارة أقل من الدخول، والأهداف أعلى من الدخول بالترتيب (TP1 < TP2 < TP3).',
      );
    }
  }

  const risk = direction === 'SHORT' ? stopLoss - refEntry : refEntry - stopLoss;
  const reward = direction === 'SHORT' ? refEntry - tp2 : tp2 - refEntry;
  const riskRewardRatio = risk > 0 ? Number((Math.abs(reward) / risk).toFixed(2)) : 1;

  return {
    symbol,
    tradeType: input.tradeType || 'SPOT_BUY',
    direction,
    timeframe: input.timeframe || '4h',
    entryLow,
    entryHigh,
    tp1,
    tp2,
    tp3,
    stopLoss,
    riskRewardRatio,
    refEntry,
    explanation:
      (input.explanation || '').trim() ||
      `صفقة ${direction === 'SHORT' ? 'بيع (Short)' : 'شراء فوري (Spot)'} على ${symbol}`,
    source: input.source || ('ADMIN' as const),
    accessTier: input.accessTier === 'PRO' ? ('PRO' as const) : ('FREE' as const),
  };
}

function mapSupabaseSignalRow(sig: Record<string, unknown>): SignalWithLive {
  const entryLow = Number(sig.entry_low);
  const entryHigh = Number(sig.entry_high);
  const stopLoss = Number(sig.stop_loss);
  const rawSrc = String(sig.source || 'ADMIN').toUpperCase();
  const source: SignalSource = rawSrc === 'AUTO' ? 'AUTO' : rawSrc === 'AI' ? 'AI' : 'ADMIN';
  const rawDir = String(sig.direction || '').toUpperCase();
  const direction: SignalDirection =
    rawDir === 'SHORT' || stopLoss > entryHigh ? 'SHORT' : 'LONG';
  const rawTrade = String(sig.trade_type || 'SPOT_BUY').toUpperCase();
  const tradeType: SignalTradeType =
    rawTrade === 'SPOT_SCALP' || rawTrade === 'SPOT_SWING' ? rawTrade : 'SPOT_BUY';
  const accessTier: SignalAccessTier =
    String(sig.access_tier || 'FREE').toUpperCase() === 'PRO' ? 'PRO' : 'FREE';

  return {
    id: String(sig.id),
    symbol: String(sig.symbol || ''),
    source,
    tradeType,
    direction,
    accessTier,
    timeframe: String(sig.timeframe || '4h') as Timeframe,
    status: String(sig.status || 'ACTIVE') as SignalStatus,
    entryLow,
    entryHigh,
    tp1: Number(sig.tp1),
    tp2: Number(sig.tp2),
    tp3: Number(sig.tp3),
    tpAllocations: getSavedTpAllocations(String(sig.id)),
    stopLoss,
    riskRewardRatio: Number(sig.risk_reward_ratio || 1),
    entryReferencePrice:
      sig.entry_reference_price !== null && sig.entry_reference_price !== undefined
        ? Number(sig.entry_reference_price)
        : undefined,
    actualResultPercent:
      sig.actual_result_percent !== null && sig.actual_result_percent !== undefined
        ? Number(sig.actual_result_percent)
        : undefined,
    closePrice:
      sig.close_price !== null && sig.close_price !== undefined
        ? Number(sig.close_price)
        : undefined,
    closedAt: sig.closed_at ? String(sig.closed_at) : undefined,
    ambiguityNote: sig.ambiguity_note ? String(sig.ambiguity_note) : undefined,
    explanation: String(sig.explanation || ''),
    createdBy: String(sig.created_by || ''),
    createdAt: String(sig.created_at || new Date().toISOString()),
    updatedAt: String(sig.updated_at || new Date().toISOString()),
  };
}

function mapSupabaseEventRow(ev: Record<string, unknown>): SignalEvent {
  return {
    id: String(ev.id),
    signalId: String(ev.signal_id),
    symbol: String(ev.symbol || ''),
    eventType: String(ev.event_type || 'CREATED') as SignalEvent['eventType'],
    triggerPrice: Number(ev.trigger_price || 0),
    resultPercent: Number(ev.result_percent || 0),
    note: ev.note ? String(ev.note) : undefined,
    occurredAt: String(ev.occurred_at || new Date().toISOString()),
  };
}

function isSchemaColumnMismatch(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  return (
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    err.code === '23514' ||
    msg.includes('column') ||
    msg.includes('schema cache') ||
    msg.includes('signals_source_check')
  );
}

async function insertSignalToSupabase(sig: SignalWithLive): Promise<boolean> {
  const safeCreatedBy = sig.createdBy && UUID_RE.test(sig.createdBy) ? sig.createdBy : null;
  const fullRow = {
    id: sig.id,
    symbol: sig.symbol,
    source: sig.source,
    trade_type: sig.tradeType || 'SPOT_BUY',
    direction: sig.direction || 'LONG',
    access_tier: sig.accessTier || 'FREE',
    timeframe: sig.timeframe,
    status: sig.status,
    entry_low: sig.entryLow,
    entry_high: sig.entryHigh,
    tp1: sig.tp1,
    tp2: sig.tp2,
    tp3: sig.tp3,
    stop_loss: sig.stopLoss,
    risk_reward_ratio: sig.riskRewardRatio,
    entry_reference_price: sig.entryReferencePrice ?? null,
    actual_result_percent: sig.actualResultPercent ?? null,
    close_price: sig.closePrice ?? null,
    closed_at: sig.closedAt ?? null,
    ambiguity_note: sig.ambiguityNote ?? null,
    explanation: sig.explanation,
    created_by: safeCreatedBy,
    created_at: sig.createdAt,
    updated_at: sig.updatedAt,
  };

  const { error } = await supabase.from('signals').insert(fullRow);
  if (!error) return true;

  if (isSchemaColumnMismatch(error)) {
    const coreRow = {
      id: sig.id,
      symbol: sig.symbol,
      source: sig.source === 'AUTO' ? 'AI' : sig.source,
      timeframe: sig.timeframe,
      status: sig.status,
      entry_low: sig.entryLow,
      entry_high: sig.entryHigh,
      tp1: sig.tp1,
      tp2: sig.tp2,
      tp3: sig.tp3,
      stop_loss: sig.stopLoss,
      risk_reward_ratio: sig.riskRewardRatio,
      entry_reference_price: sig.entryReferencePrice ?? null,
      actual_result_percent: sig.actualResultPercent ?? null,
      ambiguity_note: sig.ambiguityNote ?? null,
      explanation: sig.explanation,
      created_by: safeCreatedBy,
      created_at: sig.createdAt,
      updated_at: sig.updatedAt,
    };
    const retry = await supabase.from('signals').insert(coreRow);
    return !retry.error;
  }

  return false;
}

async function updateSignalInSupabase(
  signalId: string,
  sig: SignalWithLive,
): Promise<boolean> {
  const fullPatch = {
    symbol: sig.symbol,
    trade_type: sig.tradeType || 'SPOT_BUY',
    direction: sig.direction || 'LONG',
    access_tier: sig.accessTier || 'FREE',
    timeframe: sig.timeframe,
    status: sig.status,
    entry_low: sig.entryLow,
    entry_high: sig.entryHigh,
    tp1: sig.tp1,
    tp2: sig.tp2,
    tp3: sig.tp3,
    stop_loss: sig.stopLoss,
    risk_reward_ratio: sig.riskRewardRatio,
    entry_reference_price: sig.entryReferencePrice ?? null,
    actual_result_percent: sig.actualResultPercent ?? null,
    close_price: sig.closePrice ?? null,
    closed_at: sig.closedAt ?? null,
    ambiguity_note: sig.ambiguityNote ?? null,
    explanation: sig.explanation,
    updated_at: sig.updatedAt,
  };

  const { error } = await supabase.from('signals').update(fullPatch).eq('id', signalId);
  if (!error) return true;

  if (isSchemaColumnMismatch(error)) {
    const corePatch = {
      symbol: sig.symbol,
      timeframe: sig.timeframe,
      status: sig.status,
      entry_low: sig.entryLow,
      entry_high: sig.entryHigh,
      tp1: sig.tp1,
      tp2: sig.tp2,
      tp3: sig.tp3,
      stop_loss: sig.stopLoss,
      risk_reward_ratio: sig.riskRewardRatio,
      entry_reference_price: sig.entryReferencePrice ?? null,
      actual_result_percent: sig.actualResultPercent ?? null,
      ambiguity_note: sig.ambiguityNote ?? null,
      explanation: sig.explanation,
      updated_at: sig.updatedAt,
    };
    const retry = await supabase.from('signals').update(corePatch).eq('id', signalId);
    return !retry.error;
  }

  return false;
}

async function insertEventToSupabase(ev: SignalEvent): Promise<void> {
  try {
    await supabase.from('signal_events').upsert(
      {
        id: ev.id,
        signal_id: ev.signalId,
        symbol: ev.symbol,
        event_type: ev.eventType,
        trigger_price: ev.triggerPrice,
        result_percent: ev.resultPercent,
        note: ev.note ?? null,
        occurred_at: ev.occurredAt,
      },
      { onConflict: 'id' },
    );
  } catch {
    // Ignore event insert error if offline
  }
}

export function subscribeToSignalsRealtime(onChange: () => void): () => void {
  const channel = supabase
    .channel(`signals_live_${Math.random().toString(36).slice(2, 8)}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'signals' },
      () => onChange(),
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'signal_events' },
      () => onChange(),
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

export async function fetchAllSignals(): Promise<{
  signals: SignalWithLive[];
  events: SignalEvent[];
  autoSignalsEnabled: boolean;
  lastEvaluatedAt: string | null;
  backendAvailable: boolean;
  supabaseConnected: boolean;
}> {
  const localCfg = readLocalJson<AutoSignalsConfig>(LS_AUTO_CFG_KEY, defaultAutoConfig());

  try {
    const [sigRes, evRes] = await Promise.all([
      supabase
        .from('signals')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(150),
      supabase
        .from('signal_events')
        .select('*')
        .order('occurred_at', { ascending: false })
        .limit(80),
    ]);

    if (!sigRes.error && Array.isArray(sigRes.data)) {
      const mappedSignals = sigRes.data.map((row) =>
        mapSupabaseSignalRow(row as Record<string, unknown>),
      );
      const mappedEvents =
        !evRes.error && Array.isArray(evRes.data)
          ? evRes.data.map((row) => mapSupabaseEventRow(row as Record<string, unknown>))
          : readLocalJson<SignalEvent[]>(LS_EVENTS_KEY, []);

      writeLocalJson(LS_SIGNALS_KEY, mappedSignals);
      writeLocalJson(LS_EVENTS_KEY, mappedEvents);

      return {
        signals: mappedSignals,
        events: mappedEvents,
        autoSignalsEnabled: localCfg.enabled,
        lastEvaluatedAt: new Date().toISOString(),
        backendAvailable: false,
        supabaseConnected: true,
      };
    }
  } catch {
    // Fall back to local cache when Supabase is unreachable
  }

  return {
    signals: readLocalJson<SignalWithLive[]>(LS_SIGNALS_KEY, []),
    events: readLocalJson<SignalEvent[]>(LS_EVENTS_KEY, []),
    autoSignalsEnabled: localCfg.enabled,
    lastEvaluatedAt: null,
    backendAvailable: false,
    supabaseConnected: false,
  };
}

export async function publishManualSignal(
  payload: CreateSignalPayload,
  livePrice: number | null,
  adminUid = 'admin',
): Promise<SignalWithLive> {
  const norm = normalizeCreatePayload(payload);
  const nowIso = new Date().toISOString();
  const id = `sig_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;

  const tpAllocations = saveTpAllocations(id, payload.tpAllocations);

  const created: SignalWithLive = {
    id,
    symbol: norm.symbol,
    source: norm.source,
    tradeType: norm.tradeType,
    direction: norm.direction,
    accessTier: norm.accessTier,
    timeframe: norm.timeframe,
    status: 'ACTIVE',
    entryLow: norm.entryLow,
    entryHigh: norm.entryHigh,
    tp1: norm.tp1,
    tp2: norm.tp2,
    tp3: norm.tp3,
    tpAllocations,
    stopLoss: norm.stopLoss,
    riskRewardRatio: norm.riskRewardRatio,
    entryReferencePrice: norm.refEntry,
    explanation: norm.explanation,
    createdBy: adminUid,
    createdAt: nowIso,
    updatedAt: nowIso,
    livePrice: livePrice ?? norm.refEntry,
  };

  const createdEvent: SignalEvent = {
    id: `${id}_CREATED`,
    signalId: id,
    symbol: norm.symbol,
    eventType: 'CREATED',
    triggerPrice: livePrice ?? norm.refEntry,
    resultPercent: 0,
    occurredAt: nowIso,
  };

  await insertSignalToSupabase(created);
  await insertEventToSupabase(createdEvent);

  const current = readLocalJson<SignalWithLive[]>(LS_SIGNALS_KEY, []);
  writeLocalJson(LS_SIGNALS_KEY, [created, ...current.filter((s) => s.id !== created.id)]);

  const events = readLocalJson<SignalEvent[]>(LS_EVENTS_KEY, []);
  writeLocalJson(LS_EVENTS_KEY, [createdEvent, ...events].slice(0, 50));

  return created;
}

export async function updateSignalById(
  signalId: string,
  patch: UpdateSignalPayload,
): Promise<SignalWithLive | null> {
  let existing: SignalWithLive | undefined;

  const { data: sbRow } = await supabase
    .from('signals')
    .select('*')
    .eq('id', signalId)
    .maybeSingle();

  if (sbRow) {
    existing = mapSupabaseSignalRow(sbRow as Record<string, unknown>);
  } else {
    const current = readLocalJson<SignalWithLive[]>(LS_SIGNALS_KEY, []);
    existing = current.find((s) => s.id === signalId);
  }

  if (!existing) return null;

  const entryLow = patch.entryLow ?? existing.entryLow;
  const entryHigh = patch.entryHigh ?? existing.entryHigh;
  const stopLoss = patch.stopLoss ?? existing.stopLoss;
  const tp1 = patch.tp1 ?? existing.tp1;
  const tp2 = patch.tp2 ?? existing.tp2;
  const tp3 = patch.tp3 ?? existing.tp3;
  const direction: SignalDirection =
    patch.direction ?? (stopLoss > entryHigh ? 'SHORT' : 'LONG');
  const refEntry = (entryLow + entryHigh) / 2;
  const risk = direction === 'SHORT' ? stopLoss - refEntry : refEntry - stopLoss;
  const reward = direction === 'SHORT' ? refEntry - tp2 : tp2 - refEntry;
  const nextStatus = patch.status ?? existing.status;

  const tpAllocations = patch.tpAllocations
    ? saveTpAllocations(signalId, patch.tpAllocations)
    : existing.tpAllocations || getSavedTpAllocations(signalId);

  const updated: SignalWithLive = {
    ...existing,
    ...patch,
    symbol: patch.symbol ? normalizeSymbolInput(patch.symbol) : existing.symbol,
    entryLow: Math.min(entryLow, entryHigh),
    entryHigh: Math.max(entryLow, entryHigh),
    tp1,
    tp2,
    tp3,
    tpAllocations,
    stopLoss,
    direction,
    accessTier: patch.accessTier ?? existing.accessTier ?? 'FREE',
    entryReferencePrice: refEntry,
    riskRewardRatio:
      risk > 0 ? Number((Math.abs(reward) / risk).toFixed(2)) : existing.riskRewardRatio,
    status: nextStatus,
    ...(nextStatus === 'ACTIVE'
      ? { closedAt: undefined, closePrice: undefined, actualResultPercent: undefined }
      : {}),
    updatedAt: new Date().toISOString(),
  };

  await updateSignalInSupabase(signalId, updated);

  const current = readLocalJson<SignalWithLive[]>(LS_SIGNALS_KEY, []);
  const nextList = current.some((s) => s.id === signalId)
    ? current.map((s) => (s.id === signalId ? updated : s))
    : [updated, ...current];
  writeLocalJson(LS_SIGNALS_KEY, nextList);

  return updated;
}

export async function updateSignalStatusById(
  signalId: string,
  nextStatus: SignalStatus,
  livePrice?: number | null,
): Promise<SignalWithLive | null> {
  let sig: SignalWithLive | undefined;

  const { data: sbRow } = await supabase
    .from('signals')
    .select('*')
    .eq('id', signalId)
    .maybeSingle();

  if (sbRow) {
    sig = mapSupabaseSignalRow(sbRow as Record<string, unknown>);
  } else {
    const current = readLocalJson<SignalWithLive[]>(LS_SIGNALS_KEY, []);
    sig = current.find((s) => s.id === signalId);
  }

  if (!sig) return null;

  const nowIso = new Date().toISOString();
  const refEntry = sig.entryReferencePrice || (sig.entryLow + sig.entryHigh) / 2;
  const dir: SignalDirection =
    sig.direction === 'SHORT' || sig.stopLoss > sig.entryHigh ? 'SHORT' : 'LONG';

  const closePrice =
    livePrice && livePrice > 0
      ? livePrice
      : nextStatus === 'TP1_HIT'
        ? sig.tp1
        : nextStatus === 'TP2_HIT'
          ? sig.tp2
          : nextStatus === 'TP3_HIT'
            ? sig.tp3
            : nextStatus === 'STOP_LOSS_HIT'
              ? sig.stopLoss
              : refEntry;

  const resultPercent =
    nextStatus === 'ACTIVE' ? undefined : computeSignalResultPercent(dir, refEntry, closePrice);

  const updated: SignalWithLive = {
    ...sig,
    status: nextStatus,
    actualResultPercent: resultPercent,
    closePrice: nextStatus === 'ACTIVE' ? undefined : closePrice,
    closedAt: nextStatus === 'ACTIVE' ? undefined : nowIso,
    updatedAt: nowIso,
  };

  await updateSignalInSupabase(signalId, updated);

  const current = readLocalJson<SignalWithLive[]>(LS_SIGNALS_KEY, []);
  const nextList = current.some((s) => s.id === signalId)
    ? current.map((s) => (s.id === signalId ? updated : s))
    : [updated, ...current];
  writeLocalJson(LS_SIGNALS_KEY, nextList);

  if (nextStatus !== 'ACTIVE') {
    const newEv: SignalEvent = {
      id: `${signalId}_${nextStatus}`,
      signalId,
      symbol: sig.symbol,
      eventType: nextStatus,
      triggerPrice: closePrice,
      resultPercent: resultPercent ?? 0,
      occurredAt: nowIso,
    };
    await insertEventToSupabase(newEv);

    const events = readLocalJson<SignalEvent[]>(LS_EVENTS_KEY, []);
    if (!events.some((e) => e.id === newEv.id)) {
      events.unshift(newEv);
      writeLocalJson(LS_EVENTS_KEY, events.slice(0, 50));
    }
  }

  return updated;
}

export async function deleteSignalById(signalId: string): Promise<void> {
  try {
    await supabase.from('signal_events').delete().eq('signal_id', signalId);
    await supabase.from('signals').delete().eq('id', signalId);
  } catch {
    // Ignore Supabase delete error when offline
  }

  const current = readLocalJson<SignalWithLive[]>(LS_SIGNALS_KEY, []);
  writeLocalJson(
    LS_SIGNALS_KEY,
    current.filter((s) => s.id !== signalId),
  );
  const events = readLocalJson<SignalEvent[]>(LS_EVENTS_KEY, []);
  writeLocalJson(
    LS_EVENTS_KEY,
    events.filter((e) => e.signalId !== signalId),
  );
}

export async function fetchAutoSignalsConfig(): Promise<AutoSignalsConfig> {
  return readLocalJson<AutoSignalsConfig>(LS_AUTO_CFG_KEY, defaultAutoConfig());
}

export async function saveAutoSignalsConfig(
  patch: Partial<
    Pick<
      AutoSignalsConfig,
      'enabled' | 'timeframe' | 'cooldownMinutes' | 'maxActiveSignals' | 'minQuoteVolumeUsdt'
    >
  >,
): Promise<AutoSignalsConfig> {
  const current = readLocalJson<AutoSignalsConfig>(LS_AUTO_CFG_KEY, defaultAutoConfig());
  const next: AutoSignalsConfig = {
    ...current,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  writeLocalJson(LS_AUTO_CFG_KEY, next);
  return next;
}

export async function runAutoSignalsScanNow(
  tickers: MarketTicker[],
): Promise<{
  created: SignalWithLive[];
  scannedCount: number;
  skippedCooldown: number;
  config: AutoSignalsConfig;
}> {
  const cfg = readLocalJson<AutoSignalsConfig>(LS_AUTO_CFG_KEY, defaultAutoConfig());
  const { signals: currentSignals } = await fetchAllSignals();
  const cutoffIso = new Date(Date.now() - cfg.cooldownMinutes * 60 * 1000).toISOString();

  const blocked = new Set<string>();
  let activeAutoCount = 0;

  for (const s of currentSignals) {
    if (!isSignalMonitoringTerminal(s.status)) {
      blocked.add(s.symbol.toUpperCase());
      if (s.source === 'AUTO' || s.source === 'AI') activeAutoCount++;
    } else if (s.createdAt >= cutoffIso) {
      blocked.add(s.symbol.toUpperCase());
    }
  }

  const candidates = tickers
    .filter((tk) => tk.quoteVolume >= cfg.minQuoteVolumeUsdt && tk.lastPrice > 0)
    .sort((a, b) => b.quoteVolume - a.quoteVolume)
    .slice(0, 12);

  const created: SignalWithLive[] = [];
  let skippedCooldown = 0;

  for (const tk of candidates) {
    if (activeAutoCount + created.length >= cfg.maxActiveSignals) break;
    if (blocked.has(tk.symbol.toUpperCase())) {
      skippedCooldown++;
      continue;
    }

    const klines = await fetchDirectBinanceKlines(tk.symbol, cfg.timeframe, 120).catch(() => []);
    if (klines.length < 40) continue;

    const live = klines[klines.length - 1].close;
    const opportunity = detectAutoSignalOpportunity(
      tk.symbol,
      cfg.timeframe,
      klines,
      tk.quoteVolume,
    );
    if (!opportunity) continue;

    const saved = await publishManualSignal(
      {
        symbol: opportunity.symbol,
        tradeType: opportunity.tradeType,
        direction: 'LONG',
        timeframe: opportunity.timeframe,
        entryLow: opportunity.entryLow,
        entryHigh: opportunity.entryHigh,
        tp1: opportunity.tp1,
        tp2: opportunity.tp2,
        tp3: opportunity.tp3,
        stopLoss: opportunity.stopLoss,
        explanation: opportunity.explanation,
        source: 'AUTO',
      },
      live,
      'system_auto',
    );
    created.push(saved);
  }

  const nextCfg: AutoSignalsConfig = {
    ...cfg,
    lastScanAt: new Date().toISOString(),
    lastScanSummary: `Scanned ${candidates.length} Spot pairs · Published ${created.length} auto signal(s).`,
    updatedAt: new Date().toISOString(),
  };
  writeLocalJson(LS_AUTO_CFG_KEY, nextCfg);

  return {
    created,
    scannedCount: candidates.length,
    skippedCooldown,
    config: nextCfg,
  };
}

/**
 * Evaluates active signals against live Binance market prices and persists
 * any TP/SL hits directly to Supabase (and local cache).
 */
export async function evaluateActiveSignalsNow(
  currentSignals: SignalWithLive[],
  tickerMap: Map<string, MarketTicker>,
  _backendAvailable = false,
): Promise<{
  signals: SignalWithLive[];
  events: SignalEvent[];
  changedIds: string[];
  checkedAt: string;
}> {
  const checkedAt = new Date().toISOString();
  const activeSignals = currentSignals.filter((s) => !isSignalMonitoringTerminal(s.status));
  if (activeSignals.length === 0) {
    return {
      signals: currentSignals,
      events: readLocalJson<SignalEvent[]>(LS_EVENTS_KEY, []),
      changedIds: [],
      checkedAt,
    };
  }

  const missingSymbols = Array.from(
    new Set(
      activeSignals
        .map((s) => s.symbol.toUpperCase())
        .filter((sym) => !tickerMap.get(sym)?.lastPrice),
    ),
  );

  const extraPrices = new Map<string, number>();
  await Promise.all(
    missingSymbols.slice(0, 10).map(async (sym) => {
      for (const base of [
        'https://api.binance.com/api/v3',
        'https://data-api.binance.vision/api/v3',
      ]) {
        try {
          const res = await fetch(`${base}/ticker/price?symbol=${encodeURIComponent(sym)}`);
          if (res.ok) {
            const data = (await res.json()) as { price?: string };
            const p = Number(data.price);
            if (Number.isFinite(p) && p > 0) {
              extraPrices.set(sym, p);
              break;
            }
          }
        } catch {
          // Try next Binance public mirror
        }
      }
    }),
  );

  const events = readLocalJson<SignalEvent[]>(LS_EVENTS_KEY, []);
  const changedIds: string[] = [];
  const changedSignals: SignalWithLive[] = [];
  const newEvents: SignalEvent[] = [];

  const nextSignals = currentSignals.map((sig) => {
    if (isSignalMonitoringTerminal(sig.status)) return sig;
    const livePrice =
      tickerMap.get(sig.symbol.toUpperCase())?.lastPrice ??
      extraPrices.get(sig.symbol.toUpperCase()) ??
      sig.livePrice ??
      null;
    if (!livePrice || livePrice <= 0) return sig;

    const evalRes = evaluateSignalAgainstPrice(sig, livePrice);
    if (!evalRes) {
      return { ...sig, livePrice };
    }

    changedIds.push(sig.id);
    const updatedSig: SignalWithLive = {
      ...sig,
      status: evalRes.nextStatus,
      actualResultPercent: evalRes.resultPercent,
      closePrice: evalRes.triggerPrice,
      closedAt: checkedAt,
      ambiguityNote: evalRes.ambiguityNote || sig.ambiguityNote,
      updatedAt: checkedAt,
      livePrice,
    };
    changedSignals.push(updatedSig);

    const eventId = `${sig.id}_${evalRes.nextStatus}`;
    if (evalRes.nextStatus !== 'ACTIVE' && !events.some((e) => e.id === eventId)) {
      const ev: SignalEvent = {
        id: eventId,
        signalId: sig.id,
        symbol: sig.symbol,
        eventType: evalRes.nextStatus,
        triggerPrice: evalRes.triggerPrice,
        resultPercent: evalRes.resultPercent,
        note: evalRes.ambiguityNote,
        occurredAt: checkedAt,
      };
      events.unshift(ev);
      newEvents.push(ev);
    }

    return updatedSig;
  });

  if (changedIds.length > 0) {
    writeLocalJson(LS_SIGNALS_KEY, nextSignals);
    writeLocalJson(LS_EVENTS_KEY, events.slice(0, 50));
    await Promise.all([
      ...changedSignals.map((s) => updateSignalInSupabase(s.id, s)),
      ...newEvents.map((ev) => insertEventToSupabase(ev)),
    ]);
  }

  return {
    signals: nextSignals,
    events,
    changedIds,
    checkedAt,
  };
}
