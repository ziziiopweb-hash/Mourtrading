import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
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

const GEMINI_MODEL = 'gemini-4-hydrogen';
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

const GEMINI_LOCAL_STORAGE_KEY = 'mourtrading_gemini_key';
export const GEMINI_KEY_UPDATED_EVENT = 'mourtrading:gemini-key-updated';

export type GeminiKeySource =
  | 'import.meta.env.VITE_GEMINI_API_KEY'
  | 'import.meta.env.GEMINI_API_KEY'
  | 'process.env.GEMINI_API_KEY'
  | 'window.__GEMINI_API_KEY__'
  | 'localStorage'
  | 'build_define'
  | 'none';

export function resolveBrowserGeminiApiKey(): { key: string; source: GeminiKeySource } {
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

  try {
    const fromWindow =
      typeof window !== 'undefined' && typeof window.__GEMINI_API_KEY__ === 'string'
        ? window.__GEMINI_API_KEY__.trim()
        : '';
    if (fromWindow) {
      return { key: fromWindow, source: 'window.__GEMINI_API_KEY__' };
    }
  } catch {
    // ignore
  }

  try {
    const fromLocalStorage =
      typeof localStorage !== 'undefined'
        ? (localStorage.getItem(GEMINI_LOCAL_STORAGE_KEY) || '').trim()
        : '';
    if (fromLocalStorage) {
      return { key: fromLocalStorage, source: 'localStorage' };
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
    throw new Error('EMPTY_GEMINI_API_KEY');
  }
  try {
    localStorage.setItem(GEMINI_LOCAL_STORAGE_KEY, cleaned);
  } catch {
    // ignore sandboxed storage restriction
  }
  if (typeof window !== 'undefined') {
    window.__GEMINI_API_KEY__ = cleaned;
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
    if (window.__GEMINI_API_KEY__) {
      delete window.__GEMINI_API_KEY__;
    }
    window.dispatchEvent(new Event(GEMINI_KEY_UPDATED_EVENT));
  }
}

function getClient(): GoogleGenAI {
  const apiKey = getBrowserGeminiApiKey();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY_MISSING');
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
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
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

export async function runChartVisionAnalysisBrowser(params: {
  imageBase64: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  confirmedSymbol?: string;
  confirmedTimeframe?: Timeframe | '';
  tradingStyle: SpotTradingStyle;
  language: Language;
}): Promise<AiAnalysisReport> {
  const ai = getClient();
  const { imageBase64, mimeType, confirmedSymbol, confirmedTimeframe, tradingStyle, language } = params;

  // Step 1: Detect visible metadata if needed
  let recognized: ChartRecognizedInfo = {};
  try {
    recognized = await detectChartMetadataBrowser(imageBase64, mimeType, language);
  } catch {
    recognized = {};
  }

  const userPair = normalizeUsdtPair(confirmedSymbol);
  const resolvedPair = userPair || recognized.pair || '';
  const resolvedTimeframe: Timeframe =
    (confirmedTimeframe || recognized.normalizedTimeframe || '4h') as Timeframe;
  const timeframeUnclear = !confirmedTimeframe && (!recognized.normalizedTimeframe || recognized.timeframeStatus === 'NOT_VISIBLE');
  const pairUnclear = !resolvedPair;

  // Step 2: Optional real Binance Public API live verification if pair is known
  let livePrice = 0;
  let liveSummary: TechnicalIndicatorsSummary | null = null;
  let liveVerificationNote = '';

  if (resolvedPair) {
    try {
      const [tickersRes, klines] = await Promise.all([
        fetchDirectBinanceTickers(250).catch(() => null),
        fetchDirectBinanceKlines(resolvedPair, resolvedTimeframe, 200).catch(() => []),
      ]);
      const match = tickersRes?.tickers.find((t) => t.symbol === resolvedPair);
      if (match && match.lastPrice > 0) {
        livePrice = match.lastPrice;
      } else if (klines.length > 0) {
        livePrice = klines[klines.length - 1].close;
      }
      if (klines.length >= 30) {
        liveSummary = summarizeIndicators(resolvedPair, resolvedTimeframe, klines);
      }
      if (livePrice > 0 && liveSummary) {
        liveVerificationNote = `Live Binance Spot verification for ${resolvedPair} (${resolvedTimeframe}): lastPrice=${livePrice}, EMA20=${liveSummary.ema20}, EMA50=${liveSummary.ema50}, RSI14=${liveSummary.rsi14}, Supports=${liveSummary.supportLevels.join(',')}, Resistances=${liveSummary.resistanceLevels.join(',')}, MarketStructure=${liveSummary.marketStructure}`;
      }
    } catch {
      liveVerificationNote = 'Live Binance cross-check unavailable; rely strictly on visible chart.';
    }
  }

  const styleDesc = getTradingStyleLabel(tradingStyle, language);
  const langInstruction =
    language === 'ar'
      ? 'اكتب جميع النصوص والتحليلات والسيناريوهات وشروط الإبطال باللغة العربية الفصحى الواضحة والعملية.'
      : 'Write all narrative text, scenarios, and invalidation conditions in clear, concise English.';

  const promptText = `You are Mour AI, a disciplined, realistic Spot-only crypto chart analyst.
Trading Mode: Spot ONLY (no leverage, no futures, no shorting).
Trading Style selected by user: ${styleDesc}
Confirmed/Detected Pair: ${resolvedPair || 'NOT VISIBLE'}
Confirmed/Detected Timeframe: ${timeframeUnclear ? 'NOT CLEARLY VISIBLE IN CHART' : resolvedTimeframe}
${liveVerificationNote || 'No external live ticker verified; inspect only what is visibly drawn in the screenshot.'}

STRICT REALISM & ANTI-HALLUCINATION RULES:
1. NEVER invent or fabricate price numbers, hidden candle patterns, or indicator values that are not clearly visible in the screenshot or present in the verified Binance facts above.
2. If candlesticks are blurry/cut off, or if the timeframe is not clearly visible (${timeframeUnclear ? 'TRUE: timeframe is not visible' : 'FALSE'}), explicitly state that in "limitationsAndUncertainty" and "technicalAnalysis" instead of pretending certainty.
3. Evaluate Market Structure (بنية السوق): higher highs/lows, range consolidation, breakout/breakdown, key liquidity zones.
4. Provide explicit conditional scenarios:
   - Bullish Scenario: "إذا أغلق فوق [level] ..." / "If price closes cleanly above..."
   - Bearish Scenario: "إذا كسر [level] ..." / "If price breaks below..."
5. Provide explicit Invalidation Conditions (شروط الإبطال) explaining exactly what closes/events invalidate the Spot setup.
6. Only issue verdict = "BUY" if there is a clear Spot support/momentum setup with healthy risk/reward; otherwise prefer "WAIT" or "AVOID".
7. ${langInstruction}`;

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: [
      {
        inlineData: {
          mimeType,
          data: imageBase64,
        },
      },
      { text: promptText },
    ],
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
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

  const baseAsset = resolvedPair ? resolvedPair.replace(/USDT$/, '') : '';
  const coinName = baseAsset ? COIN_FULL_NAMES[baseAsset] || baseAsset : language === 'ar' ? 'غير محدد' : 'Unknown';
  const nowIso = new Date().toISOString();

  const rawRisk = String(data.riskLevel || 'MEDIUM').toUpperCase();
  const riskLevel: AiAnalysisReport['riskLevel'] =
    rawRisk === 'LOW' ? 'LOW' : rawRisk === 'HIGH' ? 'HIGH' : 'MEDIUM';

  const defaultLimitation = timeframeUnclear
    ? language === 'ar'
      ? 'الإطار الزمني غير ظاهر بوضوح في الصورة المرفوعة؛ اعتمد التحليل على البنية السعرية المرئية فقط دون افتراض إطار خفي.'
      : 'Timeframe is not clearly legible in the screenshot; analysis relies on visible price structure only.'
    : language === 'ar'
      ? 'التحليل أداة مساعدة لقراءة الشارت الفوري ولا يضمن أي نتائج مستقبلية.'
      : 'Chart analysis is an educational decision-support tool and never guarantees market outcomes.';

  return {
    id: `vis_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
    symbol: resolvedPair || 'UNKNOWN',
    coinName,
    timeframe: resolvedTimeframe,
    analysisType: 'vision',
    verdict,
    verifiedPrice: livePrice,
    dataSource: livePrice > 0 ? 'Gemini Vision + Binance Spot API' : 'Gemini Chart Vision Only',
    dataTimestamp: nowIso,
    overallDirection: String(data.overallDirection || (language === 'ar' ? 'عرضي' : 'Sideways')),
    trendStrength: String(data.trendStrength || (language === 'ar' ? 'متوسط' : 'Moderate')),
    marketStructure: String(data.marketStructure || liveSummary?.marketStructure || ''),
    tradingStyle,
    technicalAnalysis: String(data.technicalAnalysis || ''),
    supportLevels: toNumArray(data.supportLevels).length > 0 ? toNumArray(data.supportLevels) : liveSummary?.supportLevels || [],
    resistanceLevels: toNumArray(data.resistanceLevels).length > 0 ? toNumArray(data.resistanceLevels) : liveSummary?.resistanceLevels || [],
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
    confidenceScore: Math.max(0, Math.min(100, Math.round(Number(data.confidenceScore) || 55))),
    confidenceExplanation: String(data.confidenceExplanation || ''),
    supportingReasons: toStrArray(data.supportingReasons),
    opposingReasons: toStrArray(data.opposingReasons),
    technicalReasons: toStrArray(data.technicalReasons),
    limitationsAndUncertainty: String(data.limitationsAndUncertainty || defaultLimitation),
    verifiedMarketFacts: toStrArray(data.verifiedMarketFacts),
    aiInterpretations: toStrArray(data.aiInterpretations),
    needsUserConfirmation: pairUnclear || timeframeUnclear,
    recognizedChartInfo: {
      ...recognized,
      pair: userPair || recognized.pair || '',
      pairStatus: userPair ? 'CONFIRMED' : recognized.pairStatus || 'NOT_VISIBLE',
      timeframe: confirmedTimeframe ? confirmedTimeframe.toUpperCase() : recognized.timeframe || '',
      normalizedTimeframe: (confirmedTimeframe || recognized.normalizedTimeframe || '') as Timeframe | '',
      timeframeStatus: confirmedTimeframe ? 'CONFIRMED' : recognized.timeframeStatus || 'NOT_VISIBLE',
    },
    createdAt: nowIso,
  };
}

export async function runMarketAnalysisBrowser(params: {
  symbol: string;
  timeframe: Timeframe;
  tradingStyle?: SpotTradingStyle;
  language: Language;
}): Promise<AiAnalysisReport> {
  const ai = getClient();
  const normalizedSymbol = normalizeUsdtPair(params.symbol) || 'BTCUSDT';
  const timeframe = params.timeframe || '4h';
  const tradingStyle = params.tradingStyle || 'SPOT_GENERAL';
  const language = params.language;

  const [tickersRes, klines, orderBook] = await Promise.all([
    fetchDirectBinanceTickers(250).catch(() => null),
    fetchDirectBinanceKlines(normalizedSymbol, timeframe, 260),
    fetchDirectBinanceOrderBook(normalizedSymbol, 15).catch(() => null),
  ]);

  if (!klines || klines.length < 30) {
    throw new Error(
      language === 'ar'
        ? `تعذر جلب شموع كافية للزوج ${normalizedSymbol} من Binance.`
        : `Insufficient Binance Spot OHLCV candles for ${normalizedSymbol}.`,
    );
  }

  const summary = summarizeIndicators(normalizedSymbol, timeframe, klines);
  const ticker = tickersRes?.tickers.find((t) => t.symbol === normalizedSymbol);
  const verifiedPrice = ticker?.lastPrice || summary.lastPrice;
  const recentCandles = klines.slice(-12).map((c) => ({
    t: new Date(c.time * 1000).toISOString().slice(0, 16),
    o: c.open,
    h: c.high,
    l: c.low,
    c: c.close,
    v: Number(c.volume.toFixed(2)),
  }));

  const styleDesc = getTradingStyleLabel(tradingStyle, language);
  const langInstruction =
    language === 'ar'
      ? 'اكتب التقرير الكامل باللغة العربية الواضحة والعملية.'
      : 'Write the entire report in clear, concise English.';

  const promptText = `You are Mour AI, a disciplined quantitative Spot-only crypto market analyst.
Analyze ONLY using the verified live Binance Spot data provided below. NEVER fabricate numbers outside realistic proximity to verifiedPrice (${verifiedPrice}).

Pair: ${normalizedSymbol}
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
3. If setup lacks confluence or price is overextended, issue verdict = "WAIT" or "AVOID" instead of forcing a BUY.
4. ${langInstruction}`;

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: [{ text: promptText }],
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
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
  const baseAsset = normalizedSymbol.replace(/USDT$/, '');
  const nowIso = new Date().toISOString();
  const rawRisk = String(data.riskLevel || 'MEDIUM').toUpperCase();
  const riskLevel: AiAnalysisReport['riskLevel'] =
    rawRisk === 'LOW' ? 'LOW' : rawRisk === 'HIGH' ? 'HIGH' : 'MEDIUM';

  return {
    id: `mkt_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
    symbol: normalizedSymbol,
    coinName: COIN_FULL_NAMES[baseAsset] || baseAsset,
    timeframe,
    analysisType: 'market',
    verdict,
    verifiedPrice,
    dataSource: tickersRes?.source === 'coingecko-fallback' ? 'Binance Klines + CoinGecko Feed' : 'Binance Public Spot API',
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
        (language === 'ar'
          ? 'التحليل أداة مساعدة مبنية على بيانات السوق اللحظية ولا يضمن نتائج مستقبلية.'
          : 'Analysis is based on live Spot data and does not guarantee future price action.'),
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
    createdAt: nowIso,
  };
}
