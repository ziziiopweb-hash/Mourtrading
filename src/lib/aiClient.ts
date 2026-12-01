import { ApiError, apiFetch } from './api.ts';
import { getPublicSupabaseConfigState } from './supabase.ts';
import type {
  AiAnalysisReport,
  ChartRecognizedInfo,
  Language,
  Timeframe,
} from '../types/trading.ts';

export type SpotTradingStyle = 'SPOT_SWING' | 'SPOT_SCALP' | 'SPOT_GENERAL';

export interface BrowserAiQuota {
  used24h: number;
  limit24h: number | null;
  remaining24h: number | null;
  unlimited: boolean;
}

const FREE_DAILY_AI_LIMIT = 3;
const VALID_TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '1h', '4h', '1d', '1w'];

const KNOWN_FILENAME_COINS = [
  'BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'ADA', 'DOGE', 'AVAX', 'LINK', 'DOT',
  'TRX', 'SUI', 'TON', 'PEPE', 'SHIB', 'LTC', 'NEAR', 'ARB', 'OP', 'APT',
  'INJ', 'UNI', 'ATOM', 'MATIC', 'POL', 'FET', 'RENDER', 'TAO', 'AAVE',
  'BCH', 'ETC', 'FIL', 'RUNE', 'SEI', 'WIF', 'FLOKI', 'BONK', 'ORDI', 'TIA',
] as const;

const COIN_NAME_ALIASES: Record<string, string> = {
  BITCOIN: 'BTC',
  ETHEREUM: 'ETH',
  SOLANA: 'SOL',
  RIPPLE: 'XRP',
  CARDANO: 'ADA',
  DOGECOIN: 'DOGE',
  AVALANCHE: 'AVAX',
  CHAINLINK: 'LINK',
  POLKADOT: 'DOT',
  TONCOIN: 'TON',
  LITECOIN: 'LTC',
  POLYGON: 'POL',
};

export function normalizeChartTimeframe(raw?: string): Timeframe | '' {
  if (!raw) return '';
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, '');
  if (cleaned === '1m' || cleaned === '1min') return '1m';
  if (cleaned === '5m' || cleaned === '5min') return '5m';
  if (cleaned === '15m' || cleaned === '15min') return '15m';
  if (cleaned === '1h' || cleaned === '60m' || cleaned === '1hr' || cleaned === '1hour') return '1h';
  if (cleaned === '4h' || cleaned === '240m' || cleaned === '4hr' || cleaned === '4hour') return '4h';
  if (cleaned === '1d' || cleaned === 'd' || cleaned === 'daily' || cleaned === '24h') return '1d';
  if (cleaned === '1w' || cleaned === 'w' || cleaned === 'weekly') return '1w';
  return VALID_TIMEFRAMES.includes(cleaned as Timeframe) ? (cleaned as Timeframe) : '';
}

export function normalizeUsdtPair(raw?: string): string {
  if (!raw) return '';
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[-/:_]/g, '')
    .replace(/\.P$/i, '')
    .replace(/PERP$/i, '');
  if (!cleaned || cleaned === 'UNKNOWN' || cleaned === 'NOTVISIBLE' || cleaned === 'NONE') {
    return '';
  }
  if (cleaned.endsWith('USDT') && cleaned.length > 4) return cleaned;
  if (
    cleaned.endsWith('USD') &&
    !cleaned.endsWith('FDUSD') &&
    !cleaned.endsWith('BUSD') &&
    cleaned.length > 3
  ) {
    return `${cleaned.slice(0, -3)}USDT`;
  }
  if (/^[A-Z0-9]{2,12}$/.test(cleaned)) {
    return `${cleaned}USDT`;
  }
  return '';
}

export function extractMetadataFromFileName(fileName?: string): {
  pair: string;
  timeframe: Timeframe | '';
} {
  if (!fileName) return { pair: '', timeframe: '' };
  const baseName = fileName.replace(/\.[a-z0-9]+$/i, '').toUpperCase();
  const tokens = baseName.split(/[^A-Z0-9]+/).filter(Boolean);

  let detectedPair = '';
  for (const tok of tokens) {
    if (tok.endsWith('USDT') && tok.length >= 6 && tok.length <= 14) {
      detectedPair = normalizeUsdtPair(tok);
      if (detectedPair) break;
    }
  }

  if (!detectedPair) {
    for (const tok of tokens) {
      if (COIN_NAME_ALIASES[tok]) {
        detectedPair = `${COIN_NAME_ALIASES[tok]}USDT`;
        break;
      }
      if ((KNOWN_FILENAME_COINS as readonly string[]).includes(tok)) {
        detectedPair = `${tok}USDT`;
        break;
      }
    }
  }

  if (!detectedPair) {
    const compact = baseName.replace(/[^A-Z0-9]/g, '');
    const explicitMatch = compact.match(/([A-Z]{2,8})USDT/);
    if (explicitMatch?.[1]) {
      detectedPair = normalizeUsdtPair(`${explicitMatch[1]}USDT`);
    }
  }

  let detectedTf: Timeframe | '' = '';
  for (const tok of tokens) {
    const normalized = normalizeChartTimeframe(tok);
    if (normalized) {
      detectedTf = normalized;
      break;
    }
  }
  if (!detectedTf) {
    const tfMatch = baseName.match(/(?:^|[^A-Z0-9])(1M|5M|15M|1H|4H|1D|1W)(?:$|[^A-Z0-9])/i);
    if (tfMatch?.[1]) {
      detectedTf = normalizeChartTimeframe(tfMatch[1]);
    }
  }

  return { pair: detectedPair, timeframe: detectedTf };
}

export function getBrowserAiQuota(userId: string | undefined, isPro: boolean): BrowserAiQuota {
  if (isPro) {
    return { used24h: 0, limit24h: null, remaining24h: null, unlimited: true };
  }
  if (!userId) {
    return {
      used24h: 0,
      limit24h: FREE_DAILY_AI_LIMIT,
      remaining24h: FREE_DAILY_AI_LIMIT,
      unlimited: false,
    };
  }
  try {
    const raw = localStorage.getItem(`mourtrading_ai_usage_v1:${userId}`);
    const parsed = raw ? (JSON.parse(raw) as number[]) : [];
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    const valid = Array.isArray(parsed)
      ? parsed.filter((ts) => typeof ts === 'number' && ts > cutoff)
      : [];
    const used24h = valid.length;
    return {
      used24h,
      limit24h: FREE_DAILY_AI_LIMIT,
      remaining24h: Math.max(0, FREE_DAILY_AI_LIMIT - used24h),
      unlimited: false,
    };
  } catch {
    return {
      used24h: 0,
      limit24h: FREE_DAILY_AI_LIMIT,
      remaining24h: FREE_DAILY_AI_LIMIT,
      unlimited: false,
    };
  }
}

export function recordBrowserAiUsage(userId: string | undefined, isPro: boolean): BrowserAiQuota {
  if (!userId || isPro) {
    return getBrowserAiQuota(userId, isPro);
  }
  try {
    const key = `mourtrading_ai_usage_v1:${userId}`;
    const raw = localStorage.getItem(key);
    const parsed = raw ? (JSON.parse(raw) as number[]) : [];
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    const next = [
      ...(Array.isArray(parsed) ? parsed.filter((ts) => typeof ts === 'number' && ts > cutoff) : []),
      Date.now(),
    ];
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // Ignore storage quota issues
  }
  return getBrowserAiQuota(userId, isPro);
}

/**
 * Translates technical/API errors into clean, user-friendly Arabic/English guidance.
 * Never surfaces raw HTTP status codes (404, 500), "Service endpoint unavailable",
 * "Internal Server Error", or stack traces to users.
 */
export function formatAiError(err: unknown, language: Language): string {
  const isAr = language === 'ar';

  if (err instanceof ApiError) {
    if (err.code === 'PRO_UPGRADE_REQUIRED') {
      return isAr
        ? 'لقد استنفدت الحد المجاني اليومي للتحليلات. قم بالترقية إلى خطة Pro للحصول على تحليلات غير محدودة.'
        : 'Daily free AI limit reached. Upgrade to Pro for unlimited analyses.';
    }
    if (err.code === 'SERVICE_NOT_CONFIGURED') {
      return isAr
        ? 'محرك التحليل الذكي غير مفعّل حالياً على الخادم. يرجى التواصل مع الإدارة أو التحقق من إعدادات الخدمة.'
        : 'The AI analysis engine is currently not activated on the server. Please check service configuration.';
    }
    if (err.code === 'AUTH_REQUIRED' || err.status === 401) {
      return isAr
        ? 'يرجى تسجيل الدخول للمتابعة وتشغيل التحليل الذكي.'
        : 'Please sign in to run AI analysis.';
    }
    if (err.code === 'INVALID_IMAGE' || err.code === 'UNSUPPORTED_IMAGE_FORMAT') {
      return isAr
        ? 'الصورة غير واضحة أو صيغتها غير مدعومة، يرجى رفع صورة PNG أو JPEG أو WebP بجودة أفضل.'
        : 'The uploaded image is unclear or unsupported. Please upload a clearer PNG, JPEG, or WebP chart screenshot.';
    }
    if (err.code === 'IMAGE_TOO_LARGE' || err.status === 413) {
      return isAr
        ? 'حجم صورة الشارت كبير جداً. يرجى رفع صورة بحجم أقل من 4.5 ميجابايت.'
        : 'The chart image file is too large. Please upload an image smaller than 4.5MB.';
    }
    if (err.code === 'PAIR_NOT_FOUND') {
      return isAr
        ? 'لم نتمكن من تحديد زوج التداول تلقائياً أو جلب بياناته. يرجى اختيار الزوج يدوياً والمحاولة مجدداً.'
        : 'Could not determine the trading pair automatically. Please select it manually and try again.';
    }
    if (err.code === 'AI_RATE_LIMITED' || err.status === 429) {
      return isAr
        ? 'محرك التحليل مشغول حالياً بكثرة الطلبات، يرجى الانتظار لحظات والمحاولة مجدداً.'
        : 'The analysis engine is experiencing high demand. Please wait a moment and retry.';
    }
    if (err.code === 'TIMEOUT' || err.code === 'AI_TIMEOUT' || err.status === 504) {
      return isAr
        ? 'استغرق التحليل وقتاً أطول من المعتاد. يرجى المحاولة مجدداً.'
        : 'Analysis took longer than expected. Please try again.';
    }
    if (
      err.code === 'ENDPOINT_UNAVAILABLE' ||
      err.code === 'ENDPOINT_NOT_FOUND' ||
      err.code === 'NETWORK_ERROR' ||
      err.code === 'AI_PROVIDER_ERROR' ||
      err.code === 'INTERNAL_SERVER_ERROR' ||
      err.code === 'SERVER_ERROR' ||
      err.status === 404 ||
      err.status >= 500 ||
      err.status === 0
    ) {
      return isAr
        ? 'تعذر الاتصال بمحرك التحليل، يرجى المحاولة مجدداً.'
        : 'Unable to connect to the analysis engine. Please try again.';
    }
  }

  return isAr
    ? 'تعذر الاتصال بمحرك التحليل، يرجى المحاولة مجدداً.'
    : 'Unable to connect to the analysis engine. Please try again.';
}

export async function detectChartMetadataViaServer(params: {
  imageBase64: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  language: Language;
}): Promise<ChartRecognizedInfo> {
  const res = await apiFetch<{ detected: ChartRecognizedInfo }>('/api/ai/detect-chart', {
    method: 'POST',
    body: JSON.stringify(params),
    timeoutMs: 20_000,
    retries: 0,
  });
  return res.detected;
}

async function invokeSupabaseAnalyzeFallback(
  payload: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<{ report: AiAnalysisReport; quota?: BrowserAiQuota } | null> {
  const cfg = getPublicSupabaseConfigState();
  if (!cfg.url || !cfg.publishableKey) return null;

  const edgeUrl = `${cfg.url.replace(/\/+$/, '')}/functions/v1/analyze-chart`;
  try {
    const res = await fetch(edgeUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.publishableKey,
      },
      body: JSON.stringify(payload),
      signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { report?: AiAnalysisReport; quota?: BrowserAiQuota };
    return json?.report ? { report: json.report, quota: json.quota } : null;
  } catch {
    return null;
  }
}

function shouldTryEdgeFallback(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false;
  return (
    err.code === 'SERVICE_NOT_CONFIGURED' ||
    err.code === 'ENDPOINT_UNAVAILABLE' ||
    err.code === 'ENDPOINT_NOT_FOUND' ||
    err.status === 404
  );
}

export async function runChartVisionAnalysisViaServer(params: {
  imageBase64: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  fileName?: string;
  confirmedSymbol?: string;
  confirmedTimeframe?: Timeframe | '';
  tradingStyle: SpotTradingStyle;
  language: Language;
  signal?: AbortSignal;
}): Promise<{ report: AiAnalysisReport; quota?: BrowserAiQuota }> {
  const payload = {
    imageBase64: params.imageBase64,
    mimeType: params.mimeType,
    fileName: params.fileName || undefined,
    confirmedSymbol: params.confirmedSymbol || undefined,
    confirmedTimeframe: params.confirmedTimeframe || undefined,
    tradingStyle: params.tradingStyle,
    language: params.language,
  };

  try {
    return await apiFetch<{ report: AiAnalysisReport; quota?: BrowserAiQuota }>('/api/ai/analyze-image', {
      method: 'POST',
      body: JSON.stringify(payload),
      timeoutMs: 45_000,
      retries: 0,
      signal: params.signal,
    });
  } catch (err) {
    if (shouldTryEdgeFallback(err)) {
      const edgeResult = await invokeSupabaseAnalyzeFallback(payload, params.signal);
      if (edgeResult) return edgeResult;
    }
    throw err;
  }
}

export async function runMarketAnalysisViaServer(params: {
  symbol?: string;
  timeframe: Timeframe;
  tradingStyle: SpotTradingStyle;
  language: Language;
  signal?: AbortSignal;
}): Promise<{ report: AiAnalysisReport; quota?: BrowserAiQuota }> {
  const payload = {
    symbol: params.symbol?.trim() || undefined,
    timeframe: params.timeframe,
    tradingStyle: params.tradingStyle,
    language: params.language,
  };

  try {
    return await apiFetch<{ report: AiAnalysisReport; quota?: BrowserAiQuota }>('/api/ai/analyze', {
      method: 'POST',
      body: JSON.stringify(payload),
      timeoutMs: 40_000,
      retries: 0,
      signal: params.signal,
    });
  } catch (err) {
    if (shouldTryEdgeFallback(err)) {
      const edgeResult = await invokeSupabaseAnalyzeFallback(payload, params.signal);
      if (edgeResult) return edgeResult;
    }
    throw err;
  }
}
