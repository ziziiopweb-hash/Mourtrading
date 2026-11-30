import { GoogleGenAI, Type } from '@google/genai';
import {
  fetchDirectBinanceKlines,
  fetchDirectBinanceOrderBook,
  fetchDirectBinanceTickers,
} from './binancePublic.ts';
import { summarizeIndicators } from './indicators.ts';
import type {
  AiAnalysisReport,
  ChartDetectionStatus,
  ChartRecognizedInfo,
  Language,
  TechnicalIndicatorsSummary,
  Timeframe,
} from '../types/trading.ts';

declare const __MOUR_GEMINI_API_KEY__: string | undefined;

export type SpotTradingStyle = 'SPOT_SWING' | 'SPOT_SCALP' | 'SPOT_GENERAL';

export interface BrowserAiQuota {
  used24h: number;
  limit24h: number | null;
  remaining24h: number | null;
  unlimited: boolean;
}

const GEMINI_MODEL = 'gemini-2.5-flash';
const FREE_DAILY_AI_LIMIT = 3;
const VALID_TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '1h', '4h', '1d', '1w'];

const COIN_FULL_NAMES: Record<string, string> = {
  BTC: 'Bitcoin',
  ETH: 'Ethereum',
  SOL: 'Solana',
  BNB: 'BNB',
  XRP: 'Ripple XRP',
  ADA: 'Cardano',
  DOGE: 'Dogecoin',
  AVAX: 'Avalanche',
  LINK: 'Chainlink',
  DOT: 'Polkadot',
  TRX: 'TRON',
  SUI: 'Sui',
  TON: 'Toncoin',
  PEPE: 'Pepe',
  SHIB: 'Shiba Inu',
  LTC: 'Litecoin',
  NEAR: 'NEAR Protocol',
  ARB: 'Arbitrum',
  OP: 'Optimism',
  APT: 'Aptos',
  INJ: 'Injective',
  UNI: 'Uniswap',
  ATOM: 'Cosmos',
  MATIC: 'Polygon',
  POL: 'Polygon',
  FET: 'Artificial Superintelligence',
  RENDER: 'Render',
  TAO: 'Bittensor',
  AAVE: 'Aave',
};

export const GEMINI_LOCAL_STORAGE_KEY = 'mourtrading_gemini_api_key';
export const GEMINI_KEY_UPDATED_EVENT = 'mourtrading:gemini-key-updated';

export type GeminiKeySource =
  | 'localStorage'
  | 'import.meta.env.VITE_GEMINI_API_KEY'
  | 'import.meta.env.GEMINI_API_KEY'
  | 'process.env.GEMINI_API_KEY'
  | 'build_define'
  | 'none';

export function resolveBrowserGeminiApiKey(): { key: string; source: GeminiKeySource } {
  try {
    const fromLocalStorage =
      typeof localStorage !== 'undefined'
        ? (localStorage.getItem(GEMINI_LOCAL_STORAGE_KEY) || '').trim()
        : '';
    if (fromLocalStorage) {
      return { key: fromLocalStorage, source: 'localStorage' };
    }
  } catch {
    // ignore storage access issues
  }

  try {
    const fromVite =
      typeof import.meta !== 'undefined' && import.meta.env?.VITE_GEMINI_API_KEY
        ? String(import.meta.env.VITE_GEMINI_API_KEY).trim()
        : '';
    if (fromVite) {
      return { key: fromVite, source: 'import.meta.env.VITE_GEMINI_API_KEY' };
    }
  } catch {
    // ignore
  }

  try {
    const fromImportMetaPlain =
      typeof import.meta !== 'undefined' && import.meta.env?.GEMINI_API_KEY
        ? String(import.meta.env.GEMINI_API_KEY).trim()
        : '';
    if (fromImportMetaPlain) {
      return { key: fromImportMetaPlain, source: 'import.meta.env.GEMINI_API_KEY' };
    }
  } catch {
    // ignore
  }

  try {
    const fromProcess =
      typeof process !== 'undefined' && process?.env?.GEMINI_API_KEY
        ? String(process.env.GEMINI_API_KEY).trim()
        : '';
    if (fromProcess) {
      return { key: fromProcess, source: 'process.env.GEMINI_API_KEY' };
    }
  } catch {
    // ignore
  }

  if (typeof __MOUR_GEMINI_API_KEY__ === 'string' && __MOUR_GEMINI_API_KEY__.trim()) {
    return { key: __MOUR_GEMINI_API_KEY__.trim(), source: 'build_define' };
  }

  return { key: '', source: 'none' };
}

export function getBrowserGeminiApiKey(): string {
  return resolveBrowserGeminiApiKey().key;
}

export function hasBrowserGeminiKey(): boolean {
  return Boolean(getBrowserGeminiApiKey());
}

export function saveBrowserGeminiApiKey(rawKey: string): string {
  const cleaned = rawKey.trim();
  if (!cleaned) {
    throw new Error('EMPTY_KEY');
  }
  localStorage.setItem(GEMINI_LOCAL_STORAGE_KEY, cleaned);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(GEMINI_KEY_UPDATED_EVENT));
  }
  return cleaned;
}

export function clearBrowserGeminiApiKey(): void {
  try {
    localStorage.removeItem(GEMINI_LOCAL_STORAGE_KEY);
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(GEMINI_KEY_UPDATED_EVENT));
  }
}

export function formatGeminiApiError(err: unknown, language: Language): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : JSON.stringify(err);

  if (!raw) {
    return language === 'ar'
      ? 'حدث خطأ غير متوقع أثناء الاتصال بـ Gemini API.'
      : 'Unexpected error while calling Gemini API.';
  }

  if (raw === 'GEMINI_NOT_CONFIGURED') {
    return language === 'ar'
      ? 'لم يتم ضبط مفتاح Gemini بعد. يمكنك إدخاله وحفظه من إعدادات المفتاح أعلاه.'
      : 'Gemini key is not configured yet. Open key settings above to save it.';
  }

  try {
    const trimmed = raw.trim();
    if (trimmed.startsWith('{')) {
      const parsed = JSON.parse(trimmed) as { error?: { message?: string }; message?: string };
      const nestedMsg = parsed?.error?.message || parsed?.message;
      if (nestedMsg) return nestedMsg;
    }
  } catch {
    // keep raw string
  }

  return raw;
}

function getClient(): GoogleGenAI {
  const apiKey = getBrowserGeminiApiKey();
  if (!apiKey) {
    throw new Error('GEMINI_NOT_CONFIGURED');
  }
  return new GoogleGenAI({ apiKey });
}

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
  if (cleaned.endsWith('USD') && !cleaned.endsWith('FDUSD') && !cleaned.endsWith('BUSD') && cleaned.length > 3) {
    return `${cleaned.slice(0, -3)}USDT`;
  }
  if (/^[A-Z0-9]{2,12}$/.test(cleaned)) {
    return `${cleaned}USDT`;
  }
  return '';
}

export function getBrowserAiQuota(userId: string | undefined, isPro: boolean): BrowserAiQuota {
  if (isPro) {
    return { used24h: 0, limit24h: null, remaining24h: null, unlimited: true };
  }
  if (!userId) {
    return { used24h: 0, limit24h: FREE_DAILY_AI_LIMIT, remaining24h: FREE_DAILY_AI_LIMIT, unlimited: false };
  }
  try {
    const raw = localStorage.getItem(`mourtrading_ai_usage_v1:${userId}`);
    const parsed = raw ? (JSON.parse(raw) as number[]) : [];
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    const valid = Array.isArray(parsed) ? parsed.filter((ts) => typeof ts === 'number' && ts > cutoff) : [];
    const used24h = valid.length;
    return {
      used24h,
      limit24h: FREE_DAILY_AI_LIMIT,
      remaining24h: Math.max(0, FREE_DAILY_AI_LIMIT - used24h),
      unlimited: false,
    };
  } catch {
    return { used24h: 0, limit24h: FREE_DAILY_AI_LIMIT, remaining24h: FREE_DAILY_AI_LIMIT, unlimited: false };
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
    const next = [...(Array.isArray(parsed) ? parsed.filter((ts) => typeof ts === 'number' && ts > cutoff) : []), Date.now()];
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // Ignore storage quota issues
  }
  return getBrowserAiQuota(userId, isPro);
}

function getTradingStyleLabel(style: SpotTradingStyle, language: Language): string {
  if (language === 'ar') {
    if (style === 'SPOT_SCALP') return 'سبوت لحظي (مضاربة فورية قصيرة المدى)';
    if (style === 'SPOT_SWING') return 'سبوت سوينغ (تداول فوري متوسط المدى)';
    return 'سبوت عام (تداول فوري بدون رافعة مالية)';
  }
  if (style === 'SPOT_SCALP') return 'Spot Scalp (Short-Term Spot Intraday)';
  if (style === 'SPOT_SWING') return 'Spot Swing (Multi-Day Spot Structure)';
  return 'General Spot (No Leverage)';
}

function computeRiskMetrics(
  entryLow: number | null,
  entryHigh: number | null,
  tp1: number | null,
  tp2: number | null,
  tp3: number | null,
  stopLoss: number | null,
) {
  const refEntry =
    entryLow && entryHigh
      ? (entryLow + entryHigh) / 2
      : entryLow || entryHigh || null;
  if (!refEntry || refEntry <= 0) {
    return {
      riskRewardRatio: null,
      potentialProfitPercent: { tp1: null, tp2: null, tp3: null },
      potentialLossPercent: null,
    };
  }
  const pct = (target: number | null) =>
    target && target > 0 ? Number((((target - refEntry) / refEntry) * 100).toFixed(2)) : null;

  const potentialLossPercent =
    stopLoss && stopLoss > 0 && stopLoss < refEntry
      ? Number((((stopLoss - refEntry) / refEntry) * 100).toFixed(2))
      : null;

  let riskRewardRatio: number | null = null;
  if (stopLoss && stopLoss > 0 && stopLoss < refEntry) {
    const risk = refEntry - stopLoss;
    const rewardTarget = tp2 || tp1;
    if (rewardTarget && rewardTarget > refEntry && risk > 0) {
      riskRewardRatio = Number(((rewardTarget - refEntry) / risk).toFixed(2));
    }
  }

  return {
    riskRewardRatio,
    potentialProfitPercent: {
      tp1: pct(tp1),
      tp2: pct(tp2),
      tp3: pct(tp3),
    },
    potentialLossPercent,
  };
}

export async function detectChartMetadataBrowser(
  imageBase64: string,
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp',
  language: Language,
): Promise<ChartRecognizedInfo> {
  const ai = getClient();
  const langPrompt =
    language === 'ar'
      ? 'اكتب الملاحظات البصرية باللغة العربية.'
      : 'Write visualObservations in English.';

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: [
      {
        inlineData: {
          mimeType,
          data: imageBase64,
        },
      },
      {
        text: `Inspect ONLY the visible text, chart header, ticker watermark, and timeframe selector in this cryptocurrency chart image.
Rules:
1. Extract the exact trading pair (e.g. BTCUSDT, ETHUSDT, SOLUSDT, PEPEUSDT). Do NOT guess if no pair ticker is legible.
2. Extract the exact timeframe (e.g. 1m, 5m, 15m, 1h, 4h, 1D, 1W). Do NOT guess if the timeframe label is missing, cropped, or blurry.
3. Classify pairStatus and timeframeStatus strictly as "CONFIRMED" (clearly legible), "ESTIMATED" (partially visible/small), or "NOT_VISIBLE" (not visible or unreadable).
${langPrompt}`,
      },
    ],
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          coin: { type: Type.STRING },
          pair: { type: Type.STRING },
          pairStatus: { type: Type.STRING },
          timeframe: { type: Type.STRING },
          confidence: { type: Type.STRING },
          visualObservations: { type: Type.STRING },
        },
        required: ['pairStatus', 'timeframeStatus'],
      },
    },
  });

  const rawText = response.text || '{}';
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    parsed = {};
  }

  const normalizedPair = normalizeUsdtPair(String(parsed.pair || parsed.coin || ''));
  const rawTf = String(parsed.timeframe || '').trim();
  const normalizedTf = normalizeChartTimeframe(rawTf);

  const normalizeStatus = (val: unknown, hasValue: boolean): ChartDetectionStatus => {
    const upper = String(val || '').toUpperCase();
    if (!hasValue) return 'NOT_VISIBLE';
    if (upper === 'CONFIRMED' || upper === 'HIGH') return 'CONFIRMED';
    if (upper === 'ESTIMATED' || upper === 'MEDIUM') return 'ESTIMATED';
    return hasValue ? 'CONFIRMED' : 'NOT_VISIBLE';
  };

  return {
    coin: String(parsed.coin || normalizedPair.replace(/USDT$/, '') || '').trim(),
    pair: normalizedPair,
    pairStatus: normalizeStatus(parsed.pairStatus, Boolean(normalizedPair)),
    timeframe: rawTf,
    normalizedTimeframe: normalizedTf,
    timeframeStatus: normalizeStatus(parsed.timeframeStatus, Boolean(normalizedTf || rawTf)),
    confidence: String(parsed.confidence || (normalizedPair ? 'MEDIUM' : 'LOW')),
    visualObservations: String(parsed.visualObservations || ''),
  };
}

const MAJOR_PAIR_POOL = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT'] as const;

const KNOWN_FILENAME_COINS = [
  'BTC',
  'ETH',
  'SOL',
  'BNB',
  'XRP',
  'ADA',
  'DOGE',
  'AVAX',
  'LINK',
  'DOT',
  'TRX',
  'SUI',
  'TON',
  'PEPE',
  'SHIB',
  'LTC',
  'NEAR',
  'ARB',
  'OP',
  'APT',
  'INJ',
  'UNI',
  'ATOM',
  'MATIC',
  'POL',
  'FET',
  'RENDER',
  'TAO',
  'AAVE',
  'BCH',
  'ETC',
  'FIL',
  'RUNE',
  'SEI',
  'WIF',
  'FLOKI',
  'BONK',
  'ORDI',
  'TIA',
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

function roundLevel(val: number, referencePrice: number): number {
  if (!Number.isFinite(val) || val <= 0) return 0;
  const ref = Math.abs(referencePrice || val);
  if (ref >= 1000) return Number(val.toFixed(2));
  if (ref >= 1) return Number(val.toFixed(4));
  if (ref >= 0.01) return Number(val.toFixed(6));
  return Number(val.toFixed(8));
}

function formatCompactPrice(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '—';
  if (val >= 1000) return val.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (val >= 1) return val.toLocaleString('en-US', { maximumFractionDigits: 4 });
  if (val >= 0.01) return val.toFixed(5);
  return val.toFixed(8);
}

function formatCompactQuoteVol(vol: number): string {
  if (!Number.isFinite(vol) || vol <= 0) return 'N/A';
  if (vol >= 1e9) return `$${(vol / 1e9).toFixed(2)}B`;
  if (vol >= 1e6) return `$${(vol / 1e6).toFixed(1)}M`;
  return `$${Math.round(vol).toLocaleString('en-US')}`;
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

export async function selectActiveMajorPairFromMarket(
  language: Language,
): Promise<{
  symbol: string;
  reason: string;
}> {
  try {
    const tickersRes = await fetchDirectBinanceTickers(150);
    const majorTickers = tickersRes.tickers.filter((t) =>
      (MAJOR_PAIR_POOL as readonly string[]).includes(t.symbol),
    );

    if (majorTickers.length > 0) {
      const scored = majorTickers
        .map((t) => {
          const momentumScore = Math.abs(t.priceChangePercent || 0) * 1.6;
          const liquidityScore = Math.log10(Math.max(t.quoteVolume || 1, 1)) * 0.45;
          return { ticker: t, score: momentumScore + liquidityScore };
        })
        .sort((a, b) => b.score - a.score);

      const best = scored[0].ticker;
      const pctStr = `${best.priceChangePercent >= 0 ? '+' : ''}${best.priceChangePercent.toFixed(2)}%`;
      const volStr = formatCompactQuoteVol(best.quoteVolume);

      return {
        symbol: best.symbol,
        reason:
          language === 'ar'
            ? `تم اختيار ${best.symbol} تلقائياً من السوق الحي كأكثر الأزواج الرئيسية نشاطاً الآن (تغير 24س: ${pctStr} · حجم التداول: ${volStr}).`
            : `Auto-selected ${best.symbol} from live market as the most active major pair (24h: ${pctStr} · Volume: ${volStr}).`,
      };
    }
  } catch {
    // Fallback to BTCUSDT cleanly
  }

  return {
    symbol: 'BTCUSDT',
    reason:
      language === 'ar'
        ? 'تم اختيار BTCUSDT تلقائياً كزوج مرجعي رئيسي للسوق الفوري.'
        : 'Auto-selected BTCUSDT as the primary Spot market benchmark.',
  };
}

function translateTrendDirection(dir: TechnicalIndicatorsSummary['trendDirection'], language: Language): string {
  if (language === 'ar') {
    if (dir === 'BULLISH') return 'صاعد';
    if (dir === 'BEARISH') return 'هابط';
    return 'عرضي / متماسك';
  }
  if (dir === 'BULLISH') return 'Bullish';
  if (dir === 'BEARISH') return 'Bearish';
  return 'Sideways / Range';
}

function translateTrendStrength(str: TechnicalIndicatorsSummary['trendStrength'], language: Language): string {
  if (language === 'ar') {
    if (str === 'STRONG') return 'قوي';
    if (str === 'MODERATE') return 'متوسط';
    return 'ضعيف / متذبذب';
  }
  if (str === 'STRONG') return 'Strong';
  if (str === 'MODERATE') return 'Moderate';
  return 'Weak / Choppy';
}

function translateMarketStructure(structure: string, language: Language): string {
  if (language !== 'ar') return structure;
  if (structure.includes('Higher Highs & Higher Lows')) {
    return 'قمم صاعدة وقيعان صاعدة (بنية صاعدة)';
  }
  if (structure.includes('Lower Highs & Lower Lows')) {
    return 'قمم هابطة وقيعان هابطة (بنية هابطة)';
  }
  if (structure.includes('Expanding Volatility')) {
    return 'نطاق متوسع بتقلبات مرتفعة (Broadening Range)';
  }
  if (structure.includes('Tightening Consolidation')) {
    return 'تضييق سعري وتماسك عرضي قرب منطقة حسم';
  }
  return 'حركة عرضية داخل نطاق أفقي محدد';
}

function buildDirectTechnicalReport(params: {
  symbol: string;
  timeframe: Timeframe;
  tradingStyle: SpotTradingStyle;
  language: Language;
  analysisType: 'vision' | 'market';
  resolutionMethod: 'manual' | 'image_ocr' | 'filename' | 'live_market_auto';
  selectionReason: string;
  fallbackReason?: string;
  verifiedPrice: number;
  tickerChange24h?: number;
  tickerHigh24h?: number;
  tickerLow24h?: number;
  tickerQuoteVol?: number;
  dataSourceLabel: string;
  summary: TechnicalIndicatorsSummary | null;
  orderBookImbalance?: { imbalanceRatio: number; spreadPercent: number } | null;
  recognizedChartInfo?: ChartRecognizedInfo;
}): AiAnalysisReport {
  const {
    symbol,
    timeframe,
    tradingStyle,
    language,
    analysisType,
    resolutionMethod,
    selectionReason,
    fallbackReason,
    verifiedPrice,
    tickerChange24h,
    tickerHigh24h,
    tickerLow24h,
    tickerQuoteVol,
    dataSourceLabel,
    summary,
    orderBookImbalance,
    recognizedChartInfo,
  } = params;

  const isAr = language === 'ar';
  const baseAsset = symbol.replace(/USDT$/, '');
  const coinName = COIN_FULL_NAMES[baseAsset] || baseAsset;
  const nowIso = new Date().toISOString();

  const refPrice = verifiedPrice > 0 ? verifiedPrice : summary?.lastPrice || 0;
  const atr =
    summary?.atr14 && summary.atr14 > 0
      ? summary.atr14
      : refPrice > 0
        ? refPrice * (tradingStyle === 'SPOT_SCALP' ? 0.012 : tradingStyle === 'SPOT_SWING' ? 0.025 : 0.018)
        : 0;

  let supports = (summary?.supportLevels || []).filter((n) => n > 0 && (refPrice <= 0 || n < refPrice));
  let resistances = (summary?.resistanceLevels || []).filter((n) => n > 0 && (refPrice <= 0 || n > refPrice));

  if (supports.length === 0 && refPrice > 0) {
    const fallbackLow = tickerLow24h && tickerLow24h < refPrice ? tickerLow24h : refPrice - atr * 1.4;
    supports = [
      roundLevel(Math.max(refPrice - atr * 1.1, fallbackLow), refPrice),
      roundLevel(refPrice - atr * 2.2, refPrice),
    ].filter((n) => n > 0);
  }
  if (resistances.length === 0 && refPrice > 0) {
    const fallbackHigh = tickerHigh24h && tickerHigh24h > refPrice ? tickerHigh24h : refPrice + atr * 1.6;
    resistances = [
      roundLevel(Math.min(refPrice + atr * 1.3, fallbackHigh), refPrice),
      roundLevel(refPrice + atr * 2.6, refPrice),
    ].filter((n) => n > 0);
  }

  const s1 = supports[0] || (refPrice > 0 ? roundLevel(refPrice * 0.975, refPrice) : null);
  const r1 = resistances[0] || (refPrice > 0 ? roundLevel(refPrice * 1.03, refPrice) : null);
  const r2 = resistances[1] || (refPrice > 0 ? roundLevel(refPrice * 1.06, refPrice) : null);

  const rsi = summary?.rsi14 ?? null;
  const ema20 = summary?.ema20 ?? null;
  const ema50 = summary?.ema50 ?? null;
  const ema200 = summary?.ema200 ?? null;
  const macdHist = summary?.macd.histogram ?? null;
  const volRatio = summary?.volumeRatio ?? null;
  const trendDir = summary?.trendDirection ?? (tickerChange24h && tickerChange24h > 1.5 ? 'BULLISH' : tickerChange24h && tickerChange24h < -1.5 ? 'BEARISH' : 'SIDEWAYS');
  const trendStr = summary?.trendStrength ?? 'MODERATE';
  const rawStructure = summary?.marketStructure || 'Range-bound price action';
  const localizedStructure = translateMarketStructure(rawStructure, language);

  // Determine Spot setup verdict
  let verdict: AiAnalysisReport['verdict'] = 'WAIT';
  if (trendDir === 'BEARISH' && (rsi === null || rsi < 42)) {
    verdict = 'AVOID';
  } else if (rsi !== null && rsi > 76) {
    verdict = 'WAIT';
  } else if (
    trendDir === 'BULLISH' &&
    (rsi === null || (rsi >= 42 && rsi <= 68)) &&
    refPrice > 0
  ) {
    verdict = 'BUY';
  } else if (rsi !== null && rsi <= 36 && refPrice > 0) {
    verdict = 'BUY';
  }

  // Compute realistic Spot entry, SL, TP1/TP2/TP3 aligned to tradingStyle
  const styleFactor =
    tradingStyle === 'SPOT_SCALP' ? 0.75 : tradingStyle === 'SPOT_SWING' ? 1.45 : 1.1;

  let entryLow: number | null = null;
  let entryHigh: number | null = null;
  let stopLoss: number | null = null;
  let tp1: number | null = null;
  let tp2: number | null = null;
  let tp3: number | null = null;

  if (refPrice > 0) {
    const anchorLow = s1 && s1 > refPrice * 0.94 ? s1 : refPrice - atr * 0.75 * styleFactor;
    entryLow = roundLevel(Math.min(anchorLow, refPrice * 0.996), refPrice);
    entryHigh = roundLevel(Math.max(entryLow * 1.003, refPrice * 0.999), refPrice);
    if (entryLow >= entryHigh) {
      entryLow = roundLevel(entryHigh * 0.993, refPrice);
    }

    const slRaw = entryLow - Math.max(atr * 1.05 * styleFactor, entryLow * 0.012);
    stopLoss = roundLevel(Math.max(slRaw, refPrice * 0.85), refPrice);
    if (stopLoss >= entryLow) {
      stopLoss = roundLevel(entryLow * 0.98, refPrice);
    }

    const risk = Math.max(entryHigh - stopLoss, refPrice * 0.012);
    const tp1Floor = roundLevel(entryHigh + risk * 1.35, refPrice);
    const tp2Floor = roundLevel(entryHigh + risk * 2.25, refPrice);
    const tp3Floor = roundLevel(entryHigh + risk * 3.3, refPrice);

    tp1 = r1 && r1 > entryHigh * 1.006 ? roundLevel(Math.max(r1, tp1Floor), refPrice) : tp1Floor;
    tp2 = r2 && r2 > tp1 * 1.006 ? roundLevel(Math.max(r2, tp2Floor), refPrice) : roundLevel(Math.max(tp1 * 1.018, tp2Floor), refPrice);
    tp3 = roundLevel(Math.max(tp2 * 1.022, tp3Floor), refPrice);
  }

  const metrics = computeRiskMetrics(entryLow, entryHigh, tp1, tp2, tp3, stopLoss);
  const styleLabel = getTradingStyleLabel(tradingStyle, language);

  const supportingReasons: string[] = [];
  const opposingReasons: string[] = [];
  const technicalReasons: string[] = [];

  if (ema20 && ema50 && refPrice > 0) {
    if (refPrice > ema20 && ema20 > ema50) {
      supportingReasons.push(
        isAr
          ? `السعر يتداول فوق EMA20 (${formatCompactPrice(ema20)}) و EMA50 (${formatCompactPrice(ema50)}) مما يدعم الزخم الصاعد.`
          : `Price trades above EMA20 (${formatCompactPrice(ema20)}) and EMA50 (${formatCompactPrice(ema50)}), supporting bullish momentum.`,
      );
    } else if (refPrice < ema20 && ema20 < ema50) {
      opposingReasons.push(
        isAr
          ? `السعر دون المتوسطين EMA20 (${formatCompactPrice(ema20)}) و EMA50 (${formatCompactPrice(ema50)}) مما يفرض الحذر في الشراء الفوري.`
          : `Price remains below EMA20 (${formatCompactPrice(ema20)}) and EMA50 (${formatCompactPrice(ema50)}), weighing on Spot entries.`,
      );
    }
  }

  if (rsi !== null) {
    technicalReasons.push(
      isAr
        ? `مؤشر القوة النسبية RSI(14) عند ${rsi} (${rsi >= 68 ? 'قرب تشبع شرائي' : rsi <= 35 ? 'منطقة تشبع بيعي' : 'منطقة توازن وزخم معتدل'}).`
        : `RSI(14) sits at ${rsi} (${rsi >= 68 ? 'approaching overbought' : rsi <= 35 ? 'oversold zone' : 'balanced momentum'}).`,
    );
    if (rsi >= 45 && rsi <= 65) {
      supportingReasons.push(
        isAr ? `قراءة RSI (${rsi}) تمنح مساحة للحركة دون تضخم سعري حاد.` : `RSI (${rsi}) leaves room for continuation without extreme overbought pressure.`,
      );
    } else if (rsi > 70) {
      opposingReasons.push(
        isAr ? `مؤشر RSI مرتفع (${rsi}) وقد يسبق تهدئة أو إعادة اختبار دعم.` : `Elevated RSI (${rsi}) increases short-term pullback risk.`,
      );
    }
  }

  if (macdHist !== null) {
    technicalReasons.push(
      isAr
        ? `هيستوجرام MACD عند ${macdHist > 0 ? '+' : ''}${macdHist} (${macdHist >= 0 ? 'زخم إيجابي' : 'ضغط بيعي حالي'}).`
        : `MACD histogram reads ${macdHist > 0 ? '+' : ''}${macdHist} (${macdHist >= 0 ? 'positive impulse' : 'bearish pressure'}).`,
    );
  }

  if (volRatio !== null) {
    technicalReasons.push(
      isAr
        ? `نسبة حجم التداول للشمعة الحالية مقارنة بمتوسط 20 شمعة: ${volRatio}x.`
        : `Current volume ratio vs 20-candle SMA: ${volRatio}x.`,
    );
  }

  if (orderBookImbalance) {
    technicalReasons.push(
      isAr
        ? `توازن دفتر الأوامر: ${orderBookImbalance.imbalanceRatio} (فارق السعر Spread: ${orderBookImbalance.spreadPercent}%).`
        : `Order book imbalance: ${orderBookImbalance.imbalanceRatio} (spread ${orderBookImbalance.spreadPercent}%).`,
    );
  }

  if (supportingReasons.length === 0) {
    supportingReasons.push(
      isAr
        ? `وجود مستويات دعم مرجعية واضحة تساعد على ضبط وقف الخسارة بدقة.`
        : `Clear reference support levels allow disciplined Spot risk definition.`,
    );
  }
  if (opposingReasons.length === 0) {
    opposingReasons.push(
      isAr
        ? `تقلبات السوق اللحظية قد تؤدي إلى كسر كاذب للمناطق القريبة دون تأكيد إغلاق شمعة ${timeframe.toUpperCase()}.`
        : `Intraday volatility can trigger false breaks prior to ${timeframe.toUpperCase()} candle confirmation.`,
    );
  }

  const s1Text = s1 ? `$${formatCompactPrice(s1)}` : isAr ? 'الدعم الأقرب' : 'nearest support';
  const r1Text = r1 ? `$${formatCompactPrice(r1)}` : isAr ? 'المقاومة الأقرب' : 'nearest resistance';
  const r2Text = r2 ? `$${formatCompactPrice(r2)}` : isAr ? 'المقاومة التالية' : 'next resistance';
  const slText = stopLoss ? `$${formatCompactPrice(stopLoss)}` : isAr ? 'مستوى الإبطال' : 'invalidation level';

  const technicalAnalysis = isAr
    ? `تم تحليل زوج ${symbol} على الإطار الزمني ${timeframe.toUpperCase()} بأسلوب (${styleLabel}) بالاعتماد على البيانات الحية من Binance Spot والمؤشرات الحسابية. السعر الحالي ${refPrice > 0 ? `$${formatCompactPrice(refPrice)}` : 'غير متاح'} مع اتجاه عام ${translateTrendDirection(trendDir, language)} وبنية سوق (${localizedStructure}). ${rsi !== null ? `يقرأ مؤشر RSI(14) مستوى ${rsi}` : ''}${ema20 && ema50 ? `، بينما يتمركز السعر مقارنة بالمتوسطين EMA20 (${formatCompactPrice(ema20)}) و EMA50 (${formatCompactPrice(ema50)})` : ''}. أقرب دعم فني عند ${s1Text} وأقرب مقاومة عند ${r1Text}.`
    : `Structured ${timeframe.toUpperCase()} Spot analysis for ${symbol} (${styleLabel}) using live Binance Spot candles and mathematical indicators. Current price is ${refPrice > 0 ? `$${formatCompactPrice(refPrice)}` : 'unavailable'} with a ${translateTrendDirection(trendDir, language)} bias and structure (${localizedStructure}). ${rsi !== null ? `RSI(14) is ${rsi}` : ''}${ema20 && ema50 ? ` relative to EMA20 (${formatCompactPrice(ema20)}) and EMA50 (${formatCompactPrice(ema50)})` : ''}. Immediate support lies near ${s1Text} and resistance near ${r1Text}.`;

  const bullishScenario = isAr
    ? `في حال ثبات السعر أعلى الدعم ${s1Text} مع إغلاق شمعة ${timeframe.toUpperCase()} واضحة فوق المقاومة ${r1Text} بزخم متزايد، يُرجح امتداد الحركة الصاعدة باتجاه ${r2Text}${tp3 ? ` ثم $${formatCompactPrice(tp3)}` : ''}.`
    : `If price holds above ${s1Text} and confirms a clean ${timeframe.toUpperCase()} close above ${r1Text} with volume expansion, upside continuation toward ${r2Text}${tp3 ? ` and $${formatCompactPrice(tp3)}` : ''} becomes favored.`;

  const bearishScenario = isAr
    ? `في حال الفشل في اختراق ${r1Text} وكسر الدعم ${s1Text} بإغلاق واضح دون ${slText}، تضعف بنية الشراء الفوري ويميل السعر لاختبار سيولة أدنى في النطاق التالي.`
    : `If price rejects at ${r1Text} and breaks below ${s1Text} with a confirmed close under ${slText}, the Spot setup invalidates and opens room toward lower liquidity zones.`;

  const invalidationConditions = isAr
    ? [
        `إغلاق شمعة ${timeframe.toUpperCase()} كاملة أسفل مستوى الإبطال ${slText}.`,
        `تحول مؤشر RSI(14) دون 40 مصحوباً بزيادة في أحجام البيع.`,
      ]
    : [
        `Confirmed ${timeframe.toUpperCase()} candle close below invalidation level ${slText}.`,
        `Momentum breakdown with RSI(14) dropping below 40 on rising sell volume.`,
      ];

  const verifiedMarketFacts: string[] = [
    `${isAr ? 'الزوج' : 'Pair'}: ${symbol} (${timeframe.toUpperCase()})`,
    `${isAr ? 'السعر الحي' : 'Live Price'}: ${refPrice > 0 ? `$${formatCompactPrice(refPrice)}` : 'N/A'}`,
  ];
  if (typeof tickerChange24h === 'number') {
    verifiedMarketFacts.push(
      `${isAr ? 'تغير 24س' : '24h Change'}: ${tickerChange24h >= 0 ? '+' : ''}${tickerChange24h.toFixed(2)}%`,
    );
  }
  if (typeof tickerQuoteVol === 'number' && tickerQuoteVol > 0) {
    verifiedMarketFacts.push(`${isAr ? 'حجم تداول 24س' : '24h Volume'}: ${formatCompactQuoteVol(tickerQuoteVol)}`);
  }
  if (rsi !== null) verifiedMarketFacts.push(`RSI(14): ${rsi}`);
  if (ema20 !== null && ema50 !== null) {
    verifiedMarketFacts.push(`EMA20 / EMA50: ${formatCompactPrice(ema20)} / ${formatCompactPrice(ema50)}`);
  }
  if (ema200 !== null) verifiedMarketFacts.push(`EMA200: ${formatCompactPrice(ema200)}`);

  const confidenceScore =
    verdict === 'BUY'
      ? trendStr === 'STRONG'
        ? 76
        : 66
      : verdict === 'WAIT'
        ? 58
        : 52;

  return {
    id: `dir_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
    symbol,
    coinName,
    timeframe,
    analysisType,
    verdict,
    verifiedPrice: refPrice,
    dataSource: dataSourceLabel,
    dataTimestamp: nowIso,
    overallDirection: translateTrendDirection(trendDir, language),
    trendStrength: translateTrendStrength(trendStr, language),
    marketStructure: localizedStructure,
    tradingStyle,
    technicalAnalysis,
    supportLevels: supports,
    resistanceLevels: resistances,
    entryZone: {
      justified: verdict === 'BUY' && Boolean(entryLow && entryHigh),
      low: entryLow,
      high: entryHigh,
      note: isAr
        ? verdict === 'BUY'
          ? 'منطقة تمركز استرشادية قرب الدعم الفني مع الالتزام بوقف الخسارة.'
          : 'يفضل انتظار تأكيد الإغلاق أو اقتراب السعر من منطقة الدعم الاسترشادية.'
        : verdict === 'BUY'
          ? 'Indicative Spot accumulation zone near support with strict SL discipline.'
          : 'Prefer waiting for breakout confirmation or pullback toward support zone.',
    },
    tp1,
    tp2,
    tp3,
    stopLoss,
    riskRewardRatio: metrics.riskRewardRatio,
    potentialProfitPercent: metrics.potentialProfitPercent,
    potentialLossPercent: metrics.potentialLossPercent,
    bullishScenario,
    bearishScenario,
    invalidationLevel: stopLoss,
    invalidationConditions,
    riskLevel:
      summary?.volatilityState === 'HIGH'
        ? 'HIGH'
        : verdict === 'BUY' && metrics.riskRewardRatio && metrics.riskRewardRatio >= 2
          ? 'LOW'
          : 'MEDIUM',
    confidenceScore,
    confidenceExplanation: isAr
      ? `تم احتساب التوافق من تقاطع المتوسطات (EMA) ومؤشر RSI(14) ومستويات الدعوم والمقاومات على فريم ${timeframe.toUpperCase()}.`
      : `Confluence derived from EMA alignment, RSI(14), and structural support/resistance on ${timeframe.toUpperCase()}.`,
    supportingReasons,
    opposingReasons,
    technicalReasons,
    limitationsAndUncertainty: isAr
      ? 'هذا التقرير ناتج عن المحرك الفني المباشر المبني على البيانات الحية والمؤشرات الحسابية، وهو تحليل فني استرشادي فقط ولا يُعد نصيحة مالية مضمونة.'
      : 'Generated by the Direct Technical Engine using live market data and quantitative indicators. Indicative educational analysis only — not guaranteed financial advice.',
    verifiedMarketFacts,
    aiInterpretations: isAr
      ? [
          'تم ضبط المستويات بما يتناسب مع التقلب اللحظي (ATR) وأسلوب التداول الفوري المختار.',
          'التداول الفوري (Spot) يفترض إدارة رأس المال وعدم ملاحقة الشموع الخضراء المفاجئة.',
        ]
      : [
          'Levels are calibrated using live ATR volatility and your selected Spot trading style.',
          'Spot discipline avoids chasing vertical candles and respects invalidation levels.',
        ],
    needsUserConfirmation: false,
    recognizedChartInfo,
    symbolResolutionMethod: resolutionMethod,
    symbolSelectionReason: selectionReason,
    analysisEngine: 'direct_technical',
    engineFallbackReason: fallbackReason,
    createdAt: nowIso,
  };
}

export async function runChartVisionAnalysisBrowser(params: {
  imageBase64: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  fileName?: string;
  confirmedSymbol?: string;
  confirmedTimeframe?: Timeframe | '';
  tradingStyle: SpotTradingStyle;
  language: Language;
}): Promise<AiAnalysisReport> {
  const {
    imageBase64,
    mimeType,
    fileName,
    confirmedSymbol,
    confirmedTimeframe,
    tradingStyle,
    language,
  } = params;
  const isAr = language === 'ar';

  const fileExtracted = extractMetadataFromFileName(fileName);
  const userPair = normalizeUsdtPair(confirmedSymbol);

  // Step 1: Resolve metadata via Gemini OCR only if Gemini key exists
  let recognized: ChartRecognizedInfo = {};
  if (hasBrowserGeminiKey() && imageBase64) {
    try {
      recognized = await detectChartMetadataBrowser(imageBase64, mimeType, language);
    } catch {
      recognized = {};
    }
  }

  // Step 2: Determine pair and method cleanly (manual -> image_ocr -> filename -> live_market_auto)
  let resolvedPair = '';
  let resolutionMethod: AiAnalysisReport['symbolResolutionMethod'] = 'live_market_auto';
  let selectionReason = '';

  if (userPair) {
    resolvedPair = userPair;
    resolutionMethod = 'manual';
    selectionReason = isAr
      ? `تم اعتماد الزوج ${userPair} بناءً على اختيارك المباشر.`
      : `Using ${userPair} from your manual selection.`;
  } else if (recognized.pair && recognized.pairStatus !== 'NOT_VISIBLE') {
    resolvedPair = recognized.pair;
    resolutionMethod = 'image_ocr';
    selectionReason = isAr
      ? `تم استخراج الزوج ${recognized.pair} تلقائياً من صورة الشارت.`
      : `Extracted ${recognized.pair} automatically from the chart image.`;
  } else if (fileExtracted.pair) {
    resolvedPair = fileExtracted.pair;
    resolutionMethod = 'filename';
    selectionReason = isAr
      ? `تم استخلاص الزوج ${fileExtracted.pair} تلقائياً من اسم ملف الشارت المرفوع.`
      : `Extracted ${fileExtracted.pair} automatically from the uploaded filename.`;
  } else {
    const autoChoice = await selectActiveMajorPairFromMarket(language);
    resolvedPair = autoChoice.symbol;
    resolutionMethod = 'live_market_auto';
    selectionReason = autoChoice.reason;
  }

  const resolvedTimeframe: Timeframe =
    (confirmedTimeframe ||
      recognized.normalizedTimeframe ||
      fileExtracted.timeframe ||
      '4h') as Timeframe;

  // Step 3: Always gather live Binance Spot market data & indicators
  const [tickersRes, klines, orderBook] = await Promise.all([
    fetchDirectBinanceTickers(250).catch(() => null),
    fetchDirectBinanceKlines(resolvedPair, resolvedTimeframe, 220).catch(() => []),
    fetchDirectBinanceOrderBook(resolvedPair, 15).catch(() => null),
  ]);

  const match = tickersRes?.tickers.find((t) => t.symbol === resolvedPair);
  const livePrice =
    match && match.lastPrice > 0
      ? match.lastPrice
      : klines.length > 0
        ? klines[klines.length - 1].close
        : 0;
  const liveSummary =
    klines.length >= 20 ? summarizeIndicators(resolvedPair, resolvedTimeframe, klines) : null;

  // Step 4: Layer 1 — Try Gemini AI if key exists; on missing key or any failure, fall back seamlessly to Layer 2
  let fallbackReason: string | undefined;
  if (hasBrowserGeminiKey()) {
    try {
      const ai = getClient();
      const styleDesc = getTradingStyleLabel(tradingStyle, language);
      const langInstruction = isAr
        ? 'اكتب جميع النصوص والتحليلات والسيناريوهات وشروط الإبطال باللغة العربية الفصحى الواضحة والعملية.'
        : 'Write all narrative text, scenarios, and invalidation conditions in clear, concise English.';

      const liveVerificationNote =
        livePrice > 0 && liveSummary
          ? `Live Binance Spot verification for ${resolvedPair} (${resolvedTimeframe}): lastPrice=${livePrice}, EMA20=${liveSummary.ema20}, EMA50=${liveSummary.ema50}, RSI14=${liveSummary.rsi14}, Supports=${liveSummary.supportLevels.join(',')}, Resistances=${liveSummary.resistanceLevels.join(',')}, MarketStructure=${liveSummary.marketStructure}`
          : livePrice > 0
            ? `Live Binance Spot price for ${resolvedPair}: lastPrice=${livePrice}`
            : 'Rely strictly on visible chart structure.';

      const promptText = `You are Mour AI, a disciplined, realistic Spot-only crypto chart analyst.
Trading Mode: Spot ONLY (no leverage, no futures, no shorting).
Trading Style selected by user: ${styleDesc}
Resolved Pair: ${resolvedPair} (${resolutionMethod})
Resolved Timeframe: ${resolvedTimeframe}
${liveVerificationNote}

STRICT REALISM & ANTI-HALLUCINATION RULES:
1. NEVER invent unrealistic prices outside realistic proximity to verifiedPrice (${livePrice || 'chart axis'}).
2. Evaluate Market Structure (بنية السوق), key Supports & Resistances, explicit conditional Bullish & Bearish Scenarios, and explicit Invalidation Conditions.
3. Only issue verdict = "BUY" if there is a clear Spot support/momentum setup with healthy risk/reward; otherwise prefer "WAIT" or "AVOID".
4. Include an educational advisory note in "limitationsAndUncertainty".
5. ${langInstruction}`;

      const contents: Array<Record<string, unknown>> = [];
      if (imageBase64) {
        contents.push({
          inlineData: {
            mimeType,
            data: imageBase64,
          },
        });
      }
      contents.push({ text: promptText });

      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              verdict: { type: Type.STRING },
              overallDirection: { type: Type.STRING },
              trendStrength: { type: Type.STRING },
              marketStructure: { type: Type.STRING },
              technicalAnalysis: { type: Type.STRING },
              supportLevels: { type: Type.ARRAY, items: { type: Type.NUMBER } },
              resistanceLevels: { type: Type.ARRAY, items: { type: Type.NUMBER } },
              entryJustified: { type: Type.BOOLEAN },
              entryLow: { type: Type.NUMBER },
              entryHigh: { type: Type.NUMBER },
              entryNote: { type: Type.STRING },
              tp1: { type: Type.NUMBER },
              tp2: { type: Type.NUMBER },
              tp3: { type: Type.NUMBER },
              stopLoss: { type: Type.NUMBER },
              invalidationLevel: { type: Type.NUMBER },
              invalidationConditions: { type: Type.ARRAY, items: { type: Type.STRING } },
              bullishScenario: { type: Type.STRING },
              bearishScenario: { type: Type.STRING },
              riskLevel: { type: Type.STRING },
              confidenceScore: { type: Type.NUMBER },
              confidenceExplanation: { type: Type.STRING },
              supportingReasons: { type: Type.ARRAY, items: { type: Type.STRING } },
              opposingReasons: { type: Type.ARRAY, items: { type: Type.STRING } },
              technicalReasons: { type: Type.ARRAY, items: { type: Type.STRING } },
              limitationsAndUncertainty: { type: Type.STRING },
              verifiedMarketFacts: { type: Type.ARRAY, items: { type: Type.STRING } },
              aiInterpretations: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: [
              'verdict',
              'overallDirection',
              'marketStructure',
              'technicalAnalysis',
              'bullishScenario',
              'bearishScenario',
              'limitationsAndUncertainty',
            ],
          },
        },
      });

      const data = JSON.parse(response.text || '{}') as Record<string, unknown>;
      const rawVerdict = String(data.verdict || 'WAIT').toUpperCase();
      const verdict: AiAnalysisReport['verdict'] =
        rawVerdict === 'BUY' ? 'BUY' : rawVerdict === 'AVOID' ? 'AVOID' : 'WAIT';

      const toNumOrNull = (val: unknown): number | null => {
        const n = Number(val);
        return Number.isFinite(n) && n > 0 ? n : null;
      };
      const toNumArray = (val: unknown): number[] =>
        Array.isArray(val) ? val.map(Number).filter((n) => Number.isFinite(n) && n > 0) : [];
      const toStrArray = (val: unknown): string[] =>
        Array.isArray(val) ? val.map((x) => String(x || '').trim()).filter(Boolean) : [];

      const entryLow = toNumOrNull(data.entryLow);
      const entryHigh = toNumOrNull(data.entryHigh) ?? entryLow;
      const tp1 = toNumOrNull(data.tp1);
      const tp2 = toNumOrNull(data.tp2);
      const tp3 = toNumOrNull(data.tp3);
      const stopLoss = toNumOrNull(data.stopLoss);
      const metrics = computeRiskMetrics(entryLow, entryHigh, tp1, tp2, tp3, stopLoss);
      const baseAsset = resolvedPair.replace(/USDT$/, '');
      const nowIso = new Date().toISOString();
      const rawRisk = String(data.riskLevel || 'MEDIUM').toUpperCase();
      const riskLevel: AiAnalysisReport['riskLevel'] =
        rawRisk === 'LOW' ? 'LOW' : rawRisk === 'HIGH' ? 'HIGH' : 'MEDIUM';

      return {
        id: `vis_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
        symbol: resolvedPair,
        coinName: COIN_FULL_NAMES[baseAsset] || baseAsset,
        timeframe: resolvedTimeframe,
        analysisType: imageBase64 ? 'vision' : 'market',
        verdict,
        verifiedPrice: livePrice,
        dataSource:
          livePrice > 0
            ? isAr
              ? 'Gemini AI + بيانات Binance الحية'
              : 'Gemini AI + Binance Spot API'
            : 'Gemini Chart Vision',
        dataTimestamp: nowIso,
        overallDirection: String(data.overallDirection || (isAr ? 'عرضي' : 'Sideways')),
        trendStrength: String(data.trendStrength || (isAr ? 'متوسط' : 'Moderate')),
        marketStructure: String(data.marketStructure || liveSummary?.marketStructure || ''),
        tradingStyle,
        technicalAnalysis: String(data.technicalAnalysis || ''),
        supportLevels:
          toNumArray(data.supportLevels).length > 0
            ? toNumArray(data.supportLevels)
            : liveSummary?.supportLevels || [],
        resistanceLevels:
          toNumArray(data.resistanceLevels).length > 0
            ? toNumArray(data.resistanceLevels)
            : liveSummary?.resistanceLevels || [],
        entryZone: {
          justified: Boolean(data.entryJustified && entryLow && entryHigh),
          low: entryLow,
          high: entryHigh,
          note: String(data.entryNote || ''),
        },
        tp1,
        tp2,
        tp3,
        stopLoss,
        riskRewardRatio: metrics.riskRewardRatio,
        potentialProfitPercent: metrics.potentialProfitPercent,
        potentialLossPercent: metrics.potentialLossPercent,
        bullishScenario: String(data.bullishScenario || ''),
        bearishScenario: String(data.bearishScenario || ''),
        invalidationLevel: toNumOrNull(data.invalidationLevel) ?? stopLoss,
        invalidationConditions: toStrArray(data.invalidationConditions),
        riskLevel,
        confidenceScore: Math.max(0, Math.min(100, Math.round(Number(data.confidenceScore) || 60))),
        confidenceExplanation: String(data.confidenceExplanation || ''),
        supportingReasons: toStrArray(data.supportingReasons),
        opposingReasons: toStrArray(data.opposingReasons),
        technicalReasons: toStrArray(data.technicalReasons),
        limitationsAndUncertainty: String(
          data.limitationsAndUncertainty ||
            (isAr
              ? 'التحليل استرشادي مبني على البيانات الحية والمؤشرات ولا يُعد نصيحة مالية مضمونة.'
              : 'Educational decision-support analysis only — not guaranteed financial advice.'),
        ),
        verifiedMarketFacts: toStrArray(data.verifiedMarketFacts),
        aiInterpretations: toStrArray(data.aiInterpretations),
        needsUserConfirmation: false,
        recognizedChartInfo: {
          ...recognized,
          pair: resolvedPair,
          pairStatus:
            resolutionMethod === 'manual' || resolutionMethod === 'image_ocr'
              ? 'CONFIRMED'
              : 'ESTIMATED',
          timeframe: resolvedTimeframe.toUpperCase(),
          normalizedTimeframe: resolvedTimeframe,
          timeframeStatus: confirmedTimeframe ? 'CONFIRMED' : recognized.timeframeStatus || 'ESTIMATED',
        },
        symbolResolutionMethod: resolutionMethod,
        symbolSelectionReason: selectionReason,
        analysisEngine: 'gemini_ai',
        createdAt: nowIso,
      };
    } catch (err) {
      fallbackReason = formatGeminiApiError(err, language);
    }
  } else {
    fallbackReason = isAr
      ? 'تم استخدام المحرك الفني المباشر لعدم توفر مفتاح ذكاء اصطناعي خارجي.'
      : 'Used Direct Technical Engine (no external AI key configured).';
  }

  // Layer 2: Guaranteed Direct Technical Engine
  return buildDirectTechnicalReport({
    symbol: resolvedPair,
    timeframe: resolvedTimeframe,
    tradingStyle,
    language,
    analysisType: imageBase64 ? 'vision' : 'market',
    resolutionMethod,
    selectionReason,
    fallbackReason,
    verifiedPrice: livePrice,
    tickerChange24h: match?.priceChangePercent,
    tickerHigh24h: match?.highPrice,
    tickerLow24h: match?.lowPrice,
    tickerQuoteVol: match?.quoteVolume,
    dataSourceLabel: isAr
      ? 'المحرك الفني المباشر · Binance Spot'
      : 'Direct Technical Engine · Binance Spot',
    summary: liveSummary,
    orderBookImbalance: orderBook
      ? {
          imbalanceRatio: orderBook.imbalanceRatio,
          spreadPercent: orderBook.spreadPercent,
        }
      : null,
    recognizedChartInfo: imageBase64
      ? {
          ...recognized,
          pair: resolvedPair,
          pairStatus: resolutionMethod === 'filename' ? 'ESTIMATED' : 'CONFIRMED',
          timeframe: resolvedTimeframe.toUpperCase(),
          normalizedTimeframe: resolvedTimeframe,
          timeframeStatus: confirmedTimeframe ? 'CONFIRMED' : 'ESTIMATED',
        }
      : undefined,
  });
}

export async function runMarketAnalysisBrowser(params: {
  symbol: string;
  timeframe: Timeframe;
  tradingStyle?: SpotTradingStyle;
  language: Language;
}): Promise<AiAnalysisReport> {
  const isAr = params.language === 'ar';
  const manualPair = normalizeUsdtPair(params.symbol);

  let resolvedPair = manualPair;
  let resolutionMethod: AiAnalysisReport['symbolResolutionMethod'] = 'manual';
  let selectionReason = isAr
    ? `تم اعتماد الزوج ${manualPair} بناءً على اختيارك المباشر.`
    : `Using ${manualPair} from your selection.`;

  if (!resolvedPair) {
    const autoChoice = await selectActiveMajorPairFromMarket(params.language);
    resolvedPair = autoChoice.symbol;
    resolutionMethod = 'live_market_auto';
    selectionReason = autoChoice.reason;
  }

  const timeframe = params.timeframe || '4h';
  const tradingStyle = params.tradingStyle || 'SPOT_GENERAL';
  const language = params.language;

  const [tickersRes, klines, orderBook] = await Promise.all([
    fetchDirectBinanceTickers(250).catch(() => null),
    fetchDirectBinanceKlines(resolvedPair, timeframe, 260).catch(() => []),
    fetchDirectBinanceOrderBook(resolvedPair, 15).catch(() => null),
  ]);

  const summary = klines.length >= 20 ? summarizeIndicators(resolvedPair, timeframe, klines) : null;
  const ticker = tickersRes?.tickers.find((t) => t.symbol === resolvedPair);
  const verifiedPrice = ticker?.lastPrice || summary?.lastPrice || 0;

  let fallbackReason: string | undefined;

  if (hasBrowserGeminiKey() && klines.length >= 20 && summary) {
    try {
      const ai = getClient();
      const recentCandles = klines.slice(-12).map((c) => ({
        t: new Date(c.time * 1000).toISOString().slice(0, 16),
        o: c.open,
        h: c.high,
        l: c.low,
        c: c.close,
        v: Number(c.volume.toFixed(2)),
      }));

      const styleDesc = getTradingStyleLabel(tradingStyle, language);
      const langInstruction = isAr
        ? 'اكتب التقرير الكامل باللغة العربية الواضحة والعملية.'
        : 'Write the entire report in clear, concise English.';

      const promptText = `You are Mour AI, a disciplined quantitative Spot-only crypto market analyst.
Analyze ONLY using the verified live Binance Spot data provided below. NEVER fabricate numbers outside realistic proximity to verifiedPrice (${verifiedPrice}).

Pair: ${resolvedPair}
Timeframe: ${timeframe}
Trading Style: ${styleDesc}
Verified Current Price: ${verifiedPrice}
24h Change (%): ${ticker?.priceChangePercent ?? 'N/A'}
24h High / Low: ${ticker ? `${ticker.highPrice} / ${ticker.lowPrice}` : 'N/A'}
24h Quote Volume ($): ${ticker?.quoteVolume ?? 'N/A'}
Order Book Imbalance: ${orderBook ? `${orderBook.imbalanceRatio} (spread ${orderBook.spreadPercent}%)` : 'N/A'}
Computed Indicators: ${JSON.stringify(summary)}
Last 12 Candles: ${JSON.stringify(recentCandles)}

Rules:
1. Spot BUY setups only (stopLoss MUST be strictly < entryLow; TP1 < TP2 < TP3 strictly > entryHigh).
2. State clear Market Structure, Invalidation Conditions, and Conditional Bullish/Bearish Scenarios.
3. Include an educational advisory disclaimer in "limitationsAndUncertainty".
4. ${langInstruction}`;

      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: [{ text: promptText }],
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              verdict: { type: Type.STRING },
              overallDirection: { type: Type.STRING },
              trendStrength: { type: Type.STRING },
              marketStructure: { type: Type.STRING },
              technicalAnalysis: { type: Type.STRING },
              entryJustified: { type: Type.BOOLEAN },
              entryLow: { type: Type.NUMBER },
              entryHigh: { type: Type.NUMBER },
              entryNote: { type: Type.STRING },
              tp1: { type: Type.NUMBER },
              tp2: { type: Type.NUMBER },
              tp3: { type: Type.NUMBER },
              stopLoss: { type: Type.NUMBER },
              invalidationLevel: { type: Type.NUMBER },
              invalidationConditions: { type: Type.ARRAY, items: { type: Type.STRING } },
              bullishScenario: { type: Type.STRING },
              bearishScenario: { type: Type.STRING },
              riskLevel: { type: Type.STRING },
              confidenceScore: { type: Type.NUMBER },
              confidenceExplanation: { type: Type.STRING },
              supportingReasons: { type: Type.ARRAY, items: { type: Type.STRING } },
              opposingReasons: { type: Type.ARRAY, items: { type: Type.STRING } },
              technicalReasons: { type: Type.ARRAY, items: { type: Type.STRING } },
              limitationsAndUncertainty: { type: Type.STRING },
              verifiedMarketFacts: { type: Type.ARRAY, items: { type: Type.STRING } },
              aiInterpretations: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: [
              'verdict',
              'overallDirection',
              'marketStructure',
              'technicalAnalysis',
              'bullishScenario',
              'bearishScenario',
              'limitationsAndUncertainty',
            ],
          },
        },
      });

      const data = JSON.parse(response.text || '{}') as Record<string, unknown>;
      const rawVerdict = String(data.verdict || 'WAIT').toUpperCase();
      const verdict: AiAnalysisReport['verdict'] =
        rawVerdict === 'BUY' ? 'BUY' : rawVerdict === 'AVOID' ? 'AVOID' : 'WAIT';

      const toNumOrNull = (val: unknown): number | null => {
        const n = Number(val);
        return Number.isFinite(n) && n > 0 ? n : null;
      };
      const toStrArray = (val: unknown): string[] =>
        Array.isArray(val) ? val.map((x) => String(x || '').trim()).filter(Boolean) : [];

      const entryLow = toNumOrNull(data.entryLow);
      const entryHigh = toNumOrNull(data.entryHigh) ?? entryLow;
      const tp1 = toNumOrNull(data.tp1);
      const tp2 = toNumOrNull(data.tp2);
      const tp3 = toNumOrNull(data.tp3);
      const stopLoss = toNumOrNull(data.stopLoss);
      const metrics = computeRiskMetrics(entryLow, entryHigh, tp1, tp2, tp3, stopLoss);
      const baseAsset = resolvedPair.replace(/USDT$/, '');
      const nowIso = new Date().toISOString();
      const rawRisk = String(data.riskLevel || 'MEDIUM').toUpperCase();
      const riskLevel: AiAnalysisReport['riskLevel'] =
        rawRisk === 'LOW' ? 'LOW' : rawRisk === 'HIGH' ? 'HIGH' : 'MEDIUM';

      return {
        id: `mkt_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
        symbol: resolvedPair,
        coinName: COIN_FULL_NAMES[baseAsset] || baseAsset,
        timeframe,
        analysisType: 'market',
        verdict,
        verifiedPrice,
        dataSource:
          tickersRes?.source === 'coingecko-fallback'
            ? 'Gemini AI + CoinGecko & Binance'
            : isAr
              ? 'Gemini AI + بيانات Binance الحية'
              : 'Gemini AI + Binance Public Spot API',
        dataTimestamp: nowIso,
        overallDirection: String(data.overallDirection || summary.trendDirection),
        trendStrength: String(data.trendStrength || summary.trendStrength),
        marketStructure: String(data.marketStructure || summary.marketStructure),
        tradingStyle,
        technicalAnalysis: String(data.technicalAnalysis || ''),
        supportLevels: summary.supportLevels,
        resistanceLevels: summary.resistanceLevels,
        entryZone: {
          justified: Boolean(data.entryJustified && entryLow && entryHigh),
          low: entryLow,
          high: entryHigh,
          note: String(data.entryNote || ''),
        },
        tp1,
        tp2,
        tp3,
        stopLoss,
        riskRewardRatio: metrics.riskRewardRatio,
        potentialProfitPercent: metrics.potentialProfitPercent,
        potentialLossPercent: metrics.potentialLossPercent,
        bullishScenario: String(data.bullishScenario || ''),
        bearishScenario: String(data.bearishScenario || ''),
        invalidationLevel: toNumOrNull(data.invalidationLevel) ?? stopLoss,
        invalidationConditions: toStrArray(data.invalidationConditions),
        riskLevel,
        confidenceScore: Math.max(0, Math.min(100, Math.round(Number(data.confidenceScore) || 60))),
        confidenceExplanation: String(data.confidenceExplanation || ''),
        supportingReasons: toStrArray(data.supportingReasons),
        opposingReasons: toStrArray(data.opposingReasons),
        technicalReasons: toStrArray(data.technicalReasons),
        limitationsAndUncertainty: String(
          data.limitationsAndUncertainty ||
            (isAr
              ? 'التحليل استرشادي مبني على البيانات اللحظية ولا يُعد نصيحة مالية مضمونة.'
              : 'Indicative analysis based on live Spot data — not guaranteed financial advice.'),
        ),
        verifiedMarketFacts:
          toStrArray(data.verifiedMarketFacts).length > 0
            ? toStrArray(data.verifiedMarketFacts)
            : [
                `Price: $${verifiedPrice}`,
                `RSI(14): ${summary.rsi14 ?? 'N/A'}`,
                `EMA20 / EMA50: ${summary.ema20 ?? 'N/A'} / ${summary.ema50 ?? 'N/A'}`,
                `Structure: ${summary.marketStructure}`,
              ],
        aiInterpretations: toStrArray(data.aiInterpretations),
        symbolResolutionMethod: resolutionMethod,
        symbolSelectionReason: selectionReason,
        analysisEngine: 'gemini_ai',
        createdAt: nowIso,
      };
    } catch (err) {
      fallbackReason = formatGeminiApiError(err, language);
    }
  } else if (!hasBrowserGeminiKey()) {
    fallbackReason = isAr
      ? 'تم استخدام المحرك الفني المباشر لعدم توفر مفتاح ذكاء اصطناعي خارجي.'
      : 'Used Direct Technical Engine (no external AI key configured).';
  }

  return buildDirectTechnicalReport({
    symbol: resolvedPair,
    timeframe,
    tradingStyle,
    language,
    analysisType: 'market',
    resolutionMethod,
    selectionReason,
    fallbackReason,
    verifiedPrice,
    tickerChange24h: ticker?.priceChangePercent,
    tickerHigh24h: ticker?.highPrice,
    tickerLow24h: ticker?.lowPrice,
    tickerQuoteVol: ticker?.quoteVolume,
    dataSourceLabel: isAr
      ? 'المحرك الفني المباشر · Binance Spot'
      : 'Direct Technical Engine · Binance Spot',
    summary,
    orderBookImbalance: orderBook
      ? {
          imbalanceRatio: orderBook.imbalanceRatio,
          spreadPercent: orderBook.spreadPercent,
        }
      : null,
  });
}

