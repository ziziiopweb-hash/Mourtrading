import crypto from 'node:crypto';
import { GoogleGenAI, Type } from '@google/genai';
import { getMissingGeminiVars, getServerGeminiApiKey } from '../config/env.ts';
import { ServiceNotConfiguredError } from './supabase.ts';
import { binanceMarket } from './binanceMarket.ts';
import { summarizeIndicators } from '../../src/lib/indicators.ts';
import type {
  AiAnalysisReport,
  Language,
  TechnicalIndicatorsSummary,
  Timeframe,
} from '../../src/types/trading.ts';

export type SpotTradingStyle = 'SPOT_SWING' | 'SPOT_SCALP' | 'SPOT_GENERAL';

const GEMINI_TIMEOUT_MS = 22_000;
const BINANCE_AI_TIMEOUT_MS = 4_500;

// Verified via live Gemini Models API (/v1beta/models) + inline image generateContent benchmark:
// - Primary: gemini-3.5-flash-lite (supports image input + generateContent + JSON schema, ~0.7s-1.5s)
// - Single fallback: gemini-3.1-flash-lite (only on transient 503/429/timeout)
const PRIMARY_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_GEMINI_MODEL = 'gemini-3.1-flash-lite';
const VERIFIED_MODELS = [PRIMARY_GEMINI_MODEL, FALLBACK_GEMINI_MODEL] as const;

let aiClient: GoogleGenAI | null = null;
let aiClientKey = '';

function getAiClient(): GoogleGenAI {
  const apiKey = getServerGeminiApiKey();
  if (!apiKey) {
    throw new ServiceNotConfiguredError(
      'Gemini AI service is not configured. Missing environment variable: GEMINI_API_KEY',
      getMissingGeminiVars(),
    );
  }
  if (!aiClient || aiClientKey !== apiKey) {
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        timeout: GEMINI_TIMEOUT_MS,
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    aiClientKey = apiKey;
  }
  return aiClient;
}

function getErrorStatus(err: unknown): number {
  if (typeof err === 'object' && err !== null && 'status' in err) {
    const s = Number((err as { status?: unknown }).status);
    if (Number.isFinite(s) && s > 0) return s;
  }
  const msg = err instanceof Error ? err.message : String(err || '');
  const match = msg.match(/"code"\s*:\s*(\d{3})/);
  return match ? Number(match[1]) : 0;
}

function isNonRetryableError(err: unknown): boolean {
  const status = getErrorStatus(err);
  if (status === 400 || status === 401 || status === 403 || status === 404) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err || '');
  const lower = msg.toLowerCase();
  return (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied') ||
    lower.includes('invalid_argument') ||
    lower.includes('not_found') ||
    lower.includes('not configured')
  );
}

function isTransientRetryableError(err: unknown): boolean {
  const status = getErrorStatus(err);
  if (status === 503 || status === 429 || status === 504 || status === 408) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err || '');
  const lower = msg.toLowerCase();
  return (
    lower.includes('503') ||
    lower.includes('429') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('resource_exhausted') ||
    lower.includes('timeout') ||
    lower.includes('aborted') ||
    lower.includes('etimedout')
  );
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function generateContentResilient(
  ai: GoogleGenAI,
  request: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'>,
) {
  let lastError: unknown;
  for (let i = 0; i < VERIFIED_MODELS.length; i++) {
    const model = VERIFIED_MODELS[i];
    const abortSignal = AbortSignal.timeout(GEMINI_TIMEOUT_MS);
    try {
      return await withTimeout(
        ai.models.generateContent({
          ...request,
          model,
          config: {
            ...request.config,
            abortSignal,
          },
        }),
        GEMINI_TIMEOUT_MS + 500,
        `Gemini ${model}`,
      );
    } catch (err) {
      lastError = err;
      // Never retry on 400, 401, 403, 404 or non-transient errors
      if (isNonRetryableError(err) || !isTransientRetryableError(err)) {
        throw err;
      }
      // Only try single verified fallback once if primary failed transiently
      if (i === 0) {
        console.warn(
          `[MourAI] Primary model ${model} transient error (${err instanceof Error ? err.message.slice(0, 140) : 'error'}), using fallback ${VERIFIED_MODELS[1]}.`,
        );
      }
    }
  }
  throw lastError;
}

const analysisResponseSchema = {
  type: Type.OBJECT,
  properties: {
    coinName: { type: Type.STRING },
    detectedPair: { type: Type.STRING },
    pairStatus: { type: Type.STRING, enum: ['CONFIRMED', 'ESTIMATED', 'NOT_VISIBLE'] },
    detectedTimeframe: { type: Type.STRING },
    timeframeStatus: { type: Type.STRING, enum: ['CONFIRMED', 'ESTIMATED', 'NOT_VISIBLE'] },
    verdict: { type: Type.STRING, enum: ['BUY', 'WAIT', 'AVOID'] },
    marketDirection: { type: Type.STRING, enum: ['LONG', 'SHORT', 'WAIT'] },
    trendDirection: { type: Type.STRING, enum: ['BULLISH', 'BEARISH', 'SIDEWAYS'] },
    overallDirection: { type: Type.STRING },
    trendStrength: { type: Type.STRING },
    marketStructure: { type: Type.STRING },
    technicalAnalysis: { type: Type.STRING },
    supportLevels: { type: Type.ARRAY, items: { type: Type.NUMBER } },
    resistanceLevels: { type: Type.ARRAY, items: { type: Type.NUMBER } },
    liquidityZones: { type: Type.ARRAY, items: { type: Type.STRING } },
    liquiditySweeps: { type: Type.ARRAY, items: { type: Type.STRING } },
    orderBlocks: { type: Type.ARRAY, items: { type: Type.STRING } },
    fairValueGaps: { type: Type.ARRAY, items: { type: Type.STRING } },
    indicatorReadings: { type: Type.ARRAY, items: { type: Type.STRING } },
    insufficientVisualData: { type: Type.BOOLEAN },
    imageQualityNote: { type: Type.STRING },
    entryZone: {
      type: Type.OBJECT,
      properties: {
        justified: { type: Type.BOOLEAN },
        low: { type: Type.NUMBER, nullable: true },
        high: { type: Type.NUMBER, nullable: true },
        note: { type: Type.STRING },
      },
      required: ['justified', 'note'],
    },
    tp1: { type: Type.NUMBER, nullable: true },
    tp2: { type: Type.NUMBER, nullable: true },
    tp3: { type: Type.NUMBER, nullable: true },
    stopLoss: { type: Type.NUMBER, nullable: true },
    riskRewardRatio: { type: Type.NUMBER, nullable: true },
    bullishScenario: { type: Type.STRING },
    bearishScenario: { type: Type.STRING },
    invalidationLevel: { type: Type.NUMBER, nullable: true },
    invalidationConditions: { type: Type.ARRAY, items: { type: Type.STRING } },
    riskLevel: { type: Type.STRING, enum: ['LOW', 'MEDIUM', 'HIGH'] },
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
    'coinName',
    'verdict',
    'marketDirection',
    'trendDirection',
    'overallDirection',
    'trendStrength',
    'marketStructure',
    'technicalAnalysis',
    'supportLevels',
    'resistanceLevels',
    'liquidityZones',
    'liquiditySweeps',
    'orderBlocks',
    'fairValueGaps',
    'indicatorReadings',
    'insufficientVisualData',
    'imageQualityNote',
    'entryZone',
    'bullishScenario',
    'bearishScenario',
    'invalidationConditions',
    'riskLevel',
    'confidenceScore',
    'confidenceExplanation',
    'supportingReasons',
    'opposingReasons',
    'technicalReasons',
    'limitationsAndUncertainty',
    'verifiedMarketFacts',
    'aiInterpretations',
  ],
};

function normalizeDirection(rawDir: unknown, fallbackVerdict: 'BUY' | 'WAIT' | 'AVOID'): 'LONG' | 'SHORT' | 'WAIT' {
  if (rawDir === 'LONG' || rawDir === 'SHORT' || rawDir === 'WAIT') {
    return rawDir;
  }
  if (fallbackVerdict === 'BUY') return 'LONG';
  return 'WAIT';
}

function normalizeTrend(rawTrend: unknown, overallDirection: unknown): 'BULLISH' | 'BEARISH' | 'SIDEWAYS' {
  if (rawTrend === 'BULLISH' || rawTrend === 'BEARISH' || rawTrend === 'SIDEWAYS') {
    return rawTrend;
  }
  const s = String(overallDirection || '').toUpperCase();
  if (s.includes('BULL') || s.includes('UP') || s.includes('صاعد')) return 'BULLISH';
  if (s.includes('BEAR') || s.includes('DOWN') || s.includes('هابط')) return 'BEARISH';
  return 'SIDEWAYS';
}

function sanitizePriceLevels(
  raw: Record<string, unknown>,
  verifiedPrice: number,
  summary: TechnicalIndicatorsSummary | null,
  insufficientVisualData = false,
) {
  const rawVerdict = (raw.verdict as 'BUY' | 'WAIT' | 'AVOID') || 'WAIT';
  const rawMarketDirection = normalizeDirection(raw.marketDirection, rawVerdict);
  const trendDirection = normalizeTrend(raw.trendDirection, raw.overallDirection);

  if (insufficientVisualData) {
    return {
      verdict: 'WAIT' as const,
      marketDirection: 'WAIT' as const,
      trendDirection,
      entryZone: {
        justified: false,
        low: null,
        high: null,
        note: String((raw.entryZone as { note?: string } | undefined)?.note || ''),
      },
      tp1: null,
      tp2: null,
      tp3: null,
      stopLoss: null,
      invalidationLevel: null,
      riskRewardRatio: null,
      potentialProfitPercent: { tp1: null, tp2: null, tp3: null },
      potentialLossPercent: null,
      confidenceScore: Math.min(35, Math.max(15, Math.round(Number(raw.confidenceScore || 25)))),
      supportLevels: summary?.supportLevels ?? [],
      resistanceLevels: summary?.resistanceLevels ?? [],
    };
  }

  const entryZone = (raw.entryZone as { justified: boolean; low?: number | null; high?: number | null; note: string }) || {
    justified: false,
    low: null,
    high: null,
    note: '',
  };

  const isPlausible = (val: unknown) => {
    if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) return false;
    if (verifiedPrice > 0) {
      return val > verifiedPrice * 0.2 && val < verifiedPrice * 4.0;
    }
    return true;
  };

  let entryLow = isPlausible(entryZone.low) ? Number(entryZone.low) : null;
  let entryHigh = isPlausible(entryZone.high) ? Number(entryZone.high) : null;
  if (entryLow !== null && entryHigh !== null && entryLow > entryHigh) {
    [entryLow, entryHigh] = [entryHigh, entryLow];
  }

  let tp1 = isPlausible(raw.tp1) ? Number(raw.tp1) : null;
  let tp2 = isPlausible(raw.tp2) ? Number(raw.tp2) : null;
  let tp3 = isPlausible(raw.tp3) ? Number(raw.tp3) : null;
  let stopLoss = isPlausible(raw.stopLoss) ? Number(raw.stopLoss) : null;
  const invalidationLevel = isPlausible(raw.invalidationLevel) ? Number(raw.invalidationLevel) : stopLoss;

  const refEntry =
    entryHigh && entryLow
      ? (entryHigh + entryLow) / 2
      : entryLow || entryHigh || (verifiedPrice > 0 ? verifiedPrice : 0);

  if (rawMarketDirection === 'SHORT' && refEntry > 0) {
    // SHORT ordering: TP3 < TP2 < TP1 < Entry < SL
    if (stopLoss !== null && stopLoss <= refEntry) stopLoss = null;
    if (tp1 !== null && tp1 >= refEntry) tp1 = null;
    if (tp2 !== null && (tp1 === null || tp2 >= tp1)) tp2 = null;
    if (tp3 !== null && (tp2 === null || tp3 >= tp2)) tp3 = null;
  } else if (refEntry > 0) {
    // LONG ordering: SL < Entry < TP1 < TP2 < TP3
    if (stopLoss !== null && stopLoss >= refEntry) stopLoss = null;
    if (tp1 !== null && tp1 <= refEntry) tp1 = null;
    if (tp2 !== null && (tp1 === null || tp2 <= tp1)) tp2 = null;
    if (tp3 !== null && (tp2 === null || tp3 <= tp2)) tp3 = null;
  } else {
    // Without any reference entry price, do not emit unreliable target/SL figures
    tp1 = null;
    tp2 = null;
    tp3 = null;
    stopLoss = null;
  }

  const hasValidEntryRange = entryLow !== null && entryHigh !== null;
  const setupJustified =
    rawMarketDirection !== 'WAIT' && Boolean(entryZone.justified) && hasValidEntryRange;

  const pct = (target: number | null) => {
    if (target === null || refEntry <= 0) return null;
    if (rawMarketDirection === 'SHORT') {
      return Number((((refEntry - target) / refEntry) * 100).toFixed(2));
    }
    return Number((((target - refEntry) / refEntry) * 100).toFixed(2));
  };

  const potentialLossPercent =
    stopLoss !== null && refEntry > 0
      ? rawMarketDirection === 'SHORT'
        ? Number((((-1) * (stopLoss - refEntry) / refEntry) * 100).toFixed(2))
        : Number((((stopLoss - refEntry) / refEntry) * 100).toFixed(2))
      : null;

  let riskRewardRatio: number | null = null;
  if (stopLoss !== null && refEntry > 0) {
    const risk = Math.abs(refEntry - stopLoss);
    const targetRef = tp2 ?? tp1;
    if (risk > 0 && targetRef !== null) {
      const reward = Math.abs(targetRef - refEntry);
      if (reward > 0) {
        riskRewardRatio = Number((reward / risk).toFixed(2));
      }
    }
  }

  // MourTrading Spot verdict aligns safely: LONG justified -> BUY; SHORT -> AVOID for Spot long; else WAIT
  const finalVerdict: 'BUY' | 'WAIT' | 'AVOID' =
    rawMarketDirection === 'SHORT'
      ? 'AVOID'
      : rawMarketDirection === 'LONG' && setupJustified
        ? 'BUY'
        : rawVerdict === 'AVOID'
          ? 'AVOID'
          : 'WAIT';

  const rawConfidence = typeof raw.confidenceScore === 'number' ? raw.confidenceScore : 50;
  const maxConfidence = verifiedPrice > 0 ? 92 : 76;
  const confidenceScore = Math.min(maxConfidence, Math.max(15, Math.round(rawConfidence)));

  const supports = Array.isArray(raw.supportLevels)
    ? raw.supportLevels.filter(isPlausible).slice(0, 4)
    : summary?.supportLevels ?? [];
  const resistances = Array.isArray(raw.resistanceLevels)
    ? raw.resistanceLevels.filter(isPlausible).slice(0, 4)
    : summary?.resistanceLevels ?? [];

  return {
    verdict: finalVerdict,
    marketDirection: rawMarketDirection,
    trendDirection,
    entryZone: {
      justified: setupJustified,
      low: entryLow,
      high: entryHigh,
      note: entryZone.note || '',
    },
    tp1,
    tp2,
    tp3,
    stopLoss,
    invalidationLevel,
    riskRewardRatio,
    potentialProfitPercent: {
      tp1: pct(tp1),
      tp2: pct(tp2),
      tp3: pct(tp3),
    },
    potentialLossPercent,
    confidenceScore,
    supportLevels: supports.length ? supports : (summary?.supportLevels ?? []),
    resistanceLevels: resistances.length ? resistances : (summary?.resistanceLevels ?? []),
  };
}

const MAJOR_PAIR_POOL = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT'] as const;

function getSpotStyleDescription(style: SpotTradingStyle, language: Language): string {
  if (language === 'ar') {
    if (style === 'SPOT_SCALP') return 'سبوت لحظي (مضاربة فورية قصيرة المدى)';
    if (style === 'SPOT_SWING') return 'سبوت سوينغ (تداول فوري متوسط المدى)';
    return 'سبوت عام (تداول فوري بدون رافعة مالية)';
  }
  if (style === 'SPOT_SCALP') return 'Spot Scalp (Short-Term Spot Intraday)';
  if (style === 'SPOT_SWING') return 'Spot Swing (Multi-Day Spot Structure)';
  return 'General Spot (No Leverage)';
}

async function resolveAutoMajorPair(language: Language): Promise<{ symbol: string; reason: string }> {
  try {
    const tickers = await binanceMarket.getMarketTickers({ quote: 'USDT', sort: 'volume', limit: 40 });
    const majors = tickers.filter((t) => (MAJOR_PAIR_POOL as readonly string[]).includes(t.symbol));
    if (majors.length > 0) {
      const best = [...majors].sort(
        (a, b) =>
          Math.abs(b.priceChangePercent || 0) * 1.6 +
          Math.log10(Math.max(b.quoteVolume || 1, 1)) * 0.45 -
          (Math.abs(a.priceChangePercent || 0) * 1.6 +
            Math.log10(Math.max(a.quoteVolume || 1, 1)) * 0.45),
      )[0];
      const pct = `${best.priceChangePercent >= 0 ? '+' : ''}${best.priceChangePercent.toFixed(2)}%`;
      return {
        symbol: best.symbol,
        reason:
          language === 'ar'
            ? `تم اختيار ${best.symbol} تلقائياً من السوق الحي كأكثر الأزواج الرئيسية نشاطاً الآن (${pct}).`
            : `Auto-selected ${best.symbol} from live market as the most active major pair (${pct}).`,
      };
    }
  } catch {
    // Fallback to BTCUSDT
  }
  return {
    symbol: 'BTCUSDT',
    reason:
      language === 'ar'
        ? 'تم اختيار BTCUSDT تلقائياً كزوج مرجعي رئيسي للسوق الفوري.'
        : 'Auto-selected BTCUSDT as the primary Spot market benchmark.',
  };
}

function cleanStringArray(val: unknown, max = 8): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((item) => String(item || '').trim())
    .filter(Boolean)
    .slice(0, max);
}

export async function runMarketAnalysis(params: {
  symbol?: string;
  timeframe: Timeframe;
  tradingStyle?: SpotTradingStyle;
  language: Language;
}): Promise<AiAnalysisReport> {
  const ai = getAiClient();
  const isAr = params.language === 'ar';
  const tradingStyle = params.tradingStyle || 'SPOT_SWING';
  const manualRaw = (params.symbol || '').trim().toUpperCase();
  let upperSymbol = normalizeDetectedPair(manualRaw);
  let resolutionMethod: AiAnalysisReport['symbolResolutionMethod'] = 'manual';
  let selectionReason = isAr
    ? `تم اعتماد الزوج ${upperSymbol} بناءً على اختيارك المباشر.`
    : `Using ${upperSymbol} from your selection.`;

  if (!upperSymbol) {
    const auto = await resolveAutoMajorPair(params.language);
    upperSymbol = auto.symbol;
    resolutionMethod = 'live_market_auto';
    selectionReason = auto.reason;
  }

  // Fetch real Binance Spot market data with strict timeout so serverless never hangs
  const [ticker, candlesPrimary, candlesHtf, orderBook] = await withTimeout(
    Promise.all([
      binanceMarket.getTickerBySymbol(upperSymbol),
      binanceMarket.getKlines(upperSymbol, params.timeframe, 250),
      binanceMarket.getKlines(upperSymbol, params.timeframe === '1d' || params.timeframe === '1w' ? '1w' : '4h', 220),
      binanceMarket.getOrderBook(upperSymbol, 20).catch(() => null),
    ]),
    BINANCE_AI_TIMEOUT_MS,
    `Binance market fetch (${upperSymbol})`,
  );

  if (!ticker || candlesPrimary.length < 30) {
    throw new Error(`Insufficient verified Binance Spot market data for ${upperSymbol}`);
  }

  const primarySummary = summarizeIndicators(upperSymbol, params.timeframe, candlesPrimary);
  const htfTimeframe: Timeframe = params.timeframe === '1d' || params.timeframe === '1w' ? '1w' : '4h';
  const htfSummary = summarizeIndicators(upperSymbol, htfTimeframe, candlesHtf);
  const recentCandles = candlesPrimary.slice(-20).map((c) => ({
    t: new Date(c.time * 1000).toISOString(),
    o: c.open,
    h: c.high,
    l: c.low,
    c: c.close,
    v: Number(c.volume.toFixed(2)),
  }));

  const dataTimestamp = new Date().toISOString();

  const systemInstruction = `You are Mour AI, the senior quantitative Spot & SMC trading analyst for MourTrading.
CRITICAL RULES:
1. Never promise guaranteed profits or certainty.
2. Never fabricate prices, indicator numbers, or order book figures. Only cite values provided in the VERIFIED MARKET DATA payload.
3. Explicitly identify marketDirection (LONG | SHORT | WAIT), trendDirection (BULLISH | BEARISH | SIDEWAYS), marketStructure (BOS, CHoCH, MSS), liquidityZones, liquiditySweeps, orderBlocks, fairValueGaps, and indicatorReadings (RSI, MACD, EMAs) strictly from the verified candles & indicators.
4. For Spot trading (${getSpotStyleDescription(tradingStyle, params.language)}), only recommend verdict="BUY" and entryZone.justified=true when trend, momentum, and R:R (>= 1.5) justify a LONG entry; set verdict="AVOID" when marketDirection="SHORT", or "WAIT" when confirmation is lacking.
5. Set insufficientVisualData=false and imageQualityNote="" since this is verified live market data.
6. Include explicit invalidationConditions and invalidationLevel.
7. Output all prose fields in ${isAr ? 'Arabic (العربية الفصحى المالية الواضحة)' : 'clear professional English'}.`;

  const promptPayload = {
    pair: upperSymbol,
    baseAsset: ticker.baseAsset,
    tradingStyle: getSpotStyleDescription(tradingStyle, params.language),
    verifiedSpotPrice: ticker.lastPrice,
    change24hPercent: ticker.priceChangePercent,
    high24h: ticker.highPrice,
    low24h: ticker.lowPrice,
    quoteVolume24hUsdt: ticker.quoteVolume,
    dataSource: 'Binance Spot Public REST/WebSocket (data-api.binance.vision)',
    dataTimestamp,
    primaryTimeframeIndicators: primarySummary,
    higherTimeframeConfirmation: htfSummary,
    orderBookSnapshot: orderBook
      ? {
          bestBid: orderBook.bestBid,
          bestAsk: orderBook.bestAsk,
          spreadPercent: orderBook.spreadPercent,
          bidVolumeTop20: orderBook.bidVolumeTop20,
          askVolumeTop20: orderBook.askVolumeTop20,
          imbalanceRatio: orderBook.imbalanceRatio,
        }
      : 'Order book unavailable for this request',
    last20Candles: recentCandles,
  };

  const response = await generateContentResilient(ai, {
    contents: `Analyze this verified Spot market dataset and return the structured JSON trading report:\n${JSON.stringify(promptPayload)}`,
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: analysisResponseSchema,
    },
  });

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  const sanitized = sanitizePriceLevels(parsed, ticker.lastPrice, primarySummary, false);

  return {
    id: `ai_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
    symbol: upperSymbol,
    coinName: String(parsed.coinName || ticker.baseAsset),
    timeframe: params.timeframe,
    analysisType: 'market',
    verdict: sanitized.verdict,
    marketDirection: sanitized.marketDirection,
    trendDirection: sanitized.trendDirection,
    verifiedPrice: ticker.lastPrice,
    dataSource: 'Binance Spot (data-api.binance.vision)',
    dataTimestamp,
    overallDirection: String(parsed.overallDirection || primarySummary.trendDirection),
    trendStrength: String(parsed.trendStrength || primarySummary.trendStrength),
    marketStructure: String(parsed.marketStructure || primarySummary.marketStructure),
    liquidityZones: cleanStringArray(parsed.liquidityZones),
    liquiditySweeps: cleanStringArray(parsed.liquiditySweeps),
    orderBlocks: cleanStringArray(parsed.orderBlocks),
    fairValueGaps: cleanStringArray(parsed.fairValueGaps),
    indicatorReadings: cleanStringArray(parsed.indicatorReadings),
    insufficientVisualData: false,
    imageQualityNote: '',
    tradingStyle,
    technicalAnalysis: String(parsed.technicalAnalysis || ''),
    supportLevels: sanitized.supportLevels,
    resistanceLevels: sanitized.resistanceLevels,
    entryZone: sanitized.entryZone,
    tp1: sanitized.tp1,
    tp2: sanitized.tp2,
    tp3: sanitized.tp3,
    stopLoss: sanitized.stopLoss,
    riskRewardRatio: sanitized.riskRewardRatio,
    potentialProfitPercent: sanitized.potentialProfitPercent,
    potentialLossPercent: sanitized.potentialLossPercent,
    bullishScenario: String(parsed.bullishScenario || ''),
    bearishScenario: String(parsed.bearishScenario || ''),
    invalidationLevel: sanitized.invalidationLevel,
    invalidationConditions: cleanStringArray(parsed.invalidationConditions),
    riskLevel: (parsed.riskLevel as 'LOW' | 'MEDIUM' | 'HIGH') || 'MEDIUM',
    confidenceScore: sanitized.confidenceScore,
    confidenceExplanation: String(parsed.confidenceExplanation || ''),
    supportingReasons: cleanStringArray(parsed.supportingReasons),
    opposingReasons: cleanStringArray(parsed.opposingReasons),
    technicalReasons: cleanStringArray(parsed.technicalReasons),
    limitationsAndUncertainty: String(parsed.limitationsAndUncertainty || ''),
    verifiedMarketFacts: cleanStringArray(parsed.verifiedMarketFacts),
    aiInterpretations: cleanStringArray(parsed.aiInterpretations),
    symbolResolutionMethod: resolutionMethod,
    symbolSelectionReason: selectionReason,
    analysisEngine: 'gemini_ai',
    createdAt: new Date().toISOString(),
  };
}

const VALID_VISION_TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '1h', '4h', '1d', '1w'];

function normalizeDetectedPair(raw?: string): string {
  if (!raw) return '';
  let cleaned = raw.trim().toUpperCase();
  if (!cleaned) return '';
  if (
    cleaned === 'UNKNOWN' ||
    cleaned === 'NONE' ||
    cleaned === 'N/A' ||
    cleaned === 'NOT_VISIBLE' ||
    cleaned === 'NOT VISIBLE' ||
    cleaned === 'UNCLEAR' ||
    cleaned === 'CRYPTO' ||
    cleaned === 'CHART'
  ) {
    return '';
  }
  cleaned = cleaned.replace(/\.P$/i, '').replace(/[^A-Z0-9]/g, '');
  if (cleaned.length < 3 || cleaned.length > 20) return '';
  return cleaned;
}

function normalizeDetectedTimeframe(raw?: string): {
  display: string;
  selectValue: Timeframe | '';
} {
  if (!raw) return { display: '', selectValue: '' };
  const s = raw.trim();
  const low = s.toLowerCase().replace(/\s+/g, '');
  if (
    !low ||
    low === 'unknown' ||
    low === 'none' ||
    low === 'n/a' ||
    low === 'not_visible' ||
    low === 'notvisible' ||
    low === 'unclear'
  ) {
    return { display: '', selectValue: '' };
  }

  const aliasMap: Record<string, Timeframe> = {
    '1': '1m',
    '1m': '1m',
    '1min': '1m',
    '5': '5m',
    '5m': '5m',
    '5min': '5m',
    '15': '15m',
    '15m': '15m',
    '15min': '15m',
    '60': '1h',
    '60m': '1h',
    '1h': '1h',
    '1hr': '1h',
    '1hour': '1h',
    '240': '4h',
    '240m': '4h',
    '4h': '4h',
    '4hr': '4h',
    '4hours': '4h',
    'd': '1d',
    '1d': '1d',
    'day': '1d',
    'daily': '1d',
    'w': '1w',
    '1w': '1w',
    'wk': '1w',
    'week': '1w',
    'weekly': '1w',
  };

  if (aliasMap[low]) {
    const tf = aliasMap[low];
    const display = tf === '1d' ? '1D' : tf === '1w' ? '1W' : tf;
    return { display, selectValue: tf };
  }

  if (/^(3m|30m|2h|3h|6h|8h|12h|1M)$/i.test(s)) {
    const nearest: Timeframe =
      low === '3m'
        ? '5m'
        : low === '30m'
          ? '15m'
          : low === '2h' || low === '3h'
            ? '1h'
            : low === '6h' || low === '8h' || low === '12h'
              ? '4h'
              : '1w';
    return { display: s, selectValue: nearest };
  }

  return { display: '', selectValue: '' };
}

export async function detectChartMetadataFromImage(params: {
  imageBase64: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  language?: Language;
}) {
  const ai = getAiClient();

  const recognizeSchema = {
    type: Type.OBJECT,
    properties: {
      coin: { type: Type.STRING },
      pair: { type: Type.STRING },
      pairStatus: { type: Type.STRING, enum: ['CONFIRMED', 'ESTIMATED', 'NOT_VISIBLE'] },
      timeframe: { type: Type.STRING },
      timeframeStatus: { type: Type.STRING, enum: ['CONFIRMED', 'ESTIMATED', 'NOT_VISIBLE'] },
      isReadableChart: { type: Type.BOOLEAN },
      visualObservations: { type: Type.STRING },
    },
    required: [
      'coin',
      'pair',
      'pairStatus',
      'timeframe',
      'timeframeStatus',
      'isReadableChart',
      'visualObservations',
    ],
  };

  const recognizeRes = await generateContentResilient(ai, {
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: params.mimeType,
            data: params.imageBase64,
          },
        },
        {
          text: `Inspect this uploaded image carefully to verify whether it is a readable candlestick/trading chart screenshot:
1. Set isReadableChart=false if the image is NOT a financial/crypto chart, or is completely blurry, unreadable, blank, or cropped beyond recognition of candlesticks. Otherwise true.
2. Identify the coin name and exact Spot trading pair (e.g. BTCUSDT, ETHUSDT, PEPEUSDT, SOLUSDT). Normalize separators like BTC/USDT or BTC-USDT to BTCUSDT.
   - Set pairStatus="CONFIRMED" ONLY if the pair/symbol is clearly readable in the image.
   - Set pairStatus="ESTIMATED" if the text is small, blurry, partially cropped, or only the base coin name/logo is visible.
   - Set pairStatus="NOT_VISIBLE" and return pair="" if no coin or symbol appears clearly anywhere in the image. NEVER guess a pair like BTCUSDT when unseen.
3. Identify the exact chart timeframe (1m, 5m, 15m, 30m, 1h, 2h, 4h, 6h, 12h, 1d, 1w). Map "D"/"Daily" -> "1d", "W"/"Weekly" -> "1w", "60" -> "1h", "240" -> "4h".
   - Set timeframeStatus="CONFIRMED" ONLY if the timeframe label is clearly readable in the image.
   - Set timeframeStatus="ESTIMATED" if the text is tiny, cropped, blurry, or estimated from candle date/time intervals on the X-axis.
   - Set timeframeStatus="NOT_VISIBLE" and return timeframe="" if the timeframe is not clearly visible. NEVER default to "1h" when unseen.
4. Briefly summarize visualObservations (${params.language === 'en' ? 'in English' : 'in Arabic'}).`,
        },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: recognizeSchema,
    },
  });

  const rec = JSON.parse((recognizeRes.text ?? '{}').trim()) as {
    coin?: string;
    pair?: string;
    pairStatus?: 'CONFIRMED' | 'ESTIMATED' | 'NOT_VISIBLE';
    timeframe?: string;
    timeframeStatus?: 'CONFIRMED' | 'ESTIMATED' | 'NOT_VISIBLE';
    isReadableChart?: boolean;
    visualObservations?: string;
  };

  const cleanPair = normalizeDetectedPair(rec.pair);
  const pairStatus: 'CONFIRMED' | 'ESTIMATED' | 'NOT_VISIBLE' = !cleanPair
    ? 'NOT_VISIBLE'
    : rec.pairStatus === 'CONFIRMED' || rec.pairStatus === 'ESTIMATED'
      ? rec.pairStatus
      : 'ESTIMATED';

  const tfNorm = normalizeDetectedTimeframe(rec.timeframe);
  const timeframeStatus: 'CONFIRMED' | 'ESTIMATED' | 'NOT_VISIBLE' = !tfNorm.display
    ? 'NOT_VISIBLE'
    : rec.timeframeStatus === 'CONFIRMED' || rec.timeframeStatus === 'ESTIMATED'
      ? rec.timeframeStatus
      : 'ESTIMATED';

  const confidence: 'HIGH' | 'MEDIUM' | 'LOW' =
    pairStatus === 'CONFIRMED' && timeframeStatus === 'CONFIRMED'
      ? 'HIGH'
      : pairStatus === 'NOT_VISIBLE' && timeframeStatus === 'NOT_VISIBLE'
        ? 'LOW'
        : 'MEDIUM';

  return {
    coin: cleanPair ? String(rec.coin || '').trim() : '',
    pair: pairStatus === 'NOT_VISIBLE' ? '' : cleanPair,
    pairStatus,
    timeframe: timeframeStatus === 'NOT_VISIBLE' ? '' : tfNorm.display,
    normalizedTimeframe: timeframeStatus === 'NOT_VISIBLE' ? ('' as const) : tfNorm.selectValue,
    timeframeStatus,
    confidence,
    isReadableChart: rec.isReadableChart !== false,
    visualObservations: String(rec.visualObservations || '').trim(),
  };
}

function extractSymbolFromFileNameHint(fileName?: string): string {
  if (!fileName) return '';
  const match = fileName.toUpperCase().match(/([A-Z]{2,8})[-_]?USDT/);
  if (match?.[1]) {
    return normalizeDetectedPair(`${match[1]}USDT`);
  }
  return '';
}

export async function runChartVisionAnalysis(params: {
  imageBase64: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  fileName?: string;
  confirmedSymbol?: string;
  confirmedTimeframe?: Timeframe;
  tradingStyle?: SpotTradingStyle;
  language: Language;
}): Promise<AiAnalysisReport> {
  const ai = getAiClient();
  const isAr = params.language === 'ar';
  const tradingStyle = params.tradingStyle || 'SPOT_SWING';

  const userConfirmedPair = normalizeDetectedPair(params.confirmedSymbol);
  const fileNamePair = !userConfirmedPair ? extractSymbolFromFileNameHint(params.fileName) : '';
  const hintPair = userConfirmedPair || fileNamePair;
  const userConfirmedTf =
    params.confirmedTimeframe && VALID_VISION_TIMEFRAMES.includes(params.confirmedTimeframe)
      ? params.confirmedTimeframe
      : '';
  const crossCheckTf: Timeframe = userConfirmedTf || '4h';

  // Fetch optional Binance Spot cross-verification ONLY when a pair hint is already known (bounded 4.5s timeout).
  // Never add a second sequential Gemini OCR round-trip!
  let ticker = null;
  let candles: Awaited<ReturnType<typeof binanceMarket.getKlines>> = [];
  if (hintPair) {
    try {
      const [t, k] = await withTimeout(
        Promise.all([
          binanceMarket.getTickerBySymbol(hintPair).catch(() => null),
          binanceMarket.getKlines(hintPair, crossCheckTf, 200).catch(() => []),
        ]),
        BINANCE_AI_TIMEOUT_MS,
        `Binance cross-check (${hintPair})`,
      );
      ticker = t;
      candles = k;
    } catch {
      ticker = null;
      candles = [];
    }
  }
  const summary =
    ticker && candles.length >= 30
      ? summarizeIndicators(hintPair, crossCheckTf, candles)
      : null;

  const dataTimestamp = new Date().toISOString();
  const promptText = `Perform a quantitative + Smart Money Concepts (SMC) visual analysis of this uploaded chart screenshot for Spot trading (${getSpotStyleDescription(tradingStyle, params.language)}).

MANDATORY VISUAL INSPECTION REQUIREMENTS:
1. Pair & Timeframe Extraction:
   - Read detectedPair (normalized e.g. BTCUSDT, ETHUSDT) and pairStatus (CONFIRMED | ESTIMATED | NOT_VISIBLE) from the screenshot if visible. Never guess a pair if unseen.
   - Read detectedTimeframe (e.g. 15m, 1h, 4h, 1d, 1w) and timeframeStatus (CONFIRMED | ESTIMATED | NOT_VISIBLE) from the screenshot if visible.
2. Candlesticks & Price Action: Read candle structure, swing highs/lows, rejections, wicks, and current momentum directly from the screenshot.
3. Market Structure: Explicitly identify BOS (Break of Structure), CHoCH (Change of Character), and MSS (Market Structure Shift) visible on the chart.
4. Trend & Direction: Determine trendDirection (BULLISH | BEARISH | SIDEWAYS) and marketDirection (LONG | SHORT | WAIT).
5. Support, Resistance & Trade Setup:
   - Read visible Y-axis price levels for Support, Resistance, Entry Zone (low/high), Stop Loss (SL), TP1, TP2, TP3, Risk/Reward, and Invalidation conditions.
6. Liquidity & SMC Elements (ONLY when clearly visible — leave array empty [] if not observable):
   - liquidityZones, liquiditySweeps, orderBlocks, fairValueGaps.
7. Indicators (ONLY when visibly plotted or in verified data — NEVER invent values):
   - indicatorReadings: Report visible RSI, MACD, Moving Averages (EMA/SMA), or volume.
8. Insufficient Information Handling:
   - If the image is NOT a trading chart, or candlesticks/price scale are too blurry, dark, cropped, or unreadable: set insufficientVisualData=true, marketDirection="WAIT", verdict="WAIT", entryZone.justified=false, keep entry/SL/TP null, and explain what is needed in imageQualityNote.
9. Strict Anti-Hallucination Rule: Never invent chart levels or indicator readings not present in the screenshot or verified dataset.

${
  ticker && summary
    ? `VERIFIED LIVE BINANCE CROSS-CHECK DATA: ${JSON.stringify({
        pair: hintPair,
        timeframeUsed: crossCheckTf,
        verifiedPrice: ticker.lastPrice,
        indicators: summary,
      })}`
    : `VISUAL SCREENSHOT CONTEXT (pure visual chart inspection):
- Confirmed Pair Hint: ${userConfirmedPair || fileNamePair || 'AUTO_DETECT_FROM_IMAGE'}
- Confirmed Timeframe Hint: ${userConfirmedTf || 'AUTO_DETECT_FROM_IMAGE'}
Only cite numeric Entry Zone, SL, TP1/TP2/TP3, Support, and Resistance levels if Y-axis price values are clearly legible on the chart.`
}

Respond in ${isAr ? 'Arabic (العربية الفصحى المالية الواضحة)' : 'clear professional English'}.`;

  // Single fast Gemini Vision call per user click
  const reportRes = await generateContentResilient(ai, {
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: params.mimeType,
            data: params.imageBase64,
          },
        },
        { text: promptText },
      ],
    },
    config: {
      systemInstruction:
        'You are Mour AI Vision Analyst, an institutional price-action & SMC analyst. Inspect every candlestick, structure break (BOS/CHoCH/MSS), liquidity pool, order block, FVG, and indicator visible on the chart in a single accurate JSON pass. Never fabricate data or invent prices. If the screenshot lacks clarity, set insufficientVisualData=true and request a clearer image.',
      responseMimeType: 'application/json',
      responseSchema: analysisResponseSchema,
    },
  });

  const parsed = JSON.parse((reportRes.text ?? '{}').trim()) as Record<string, unknown>;
  const detectedPairFromImage = normalizeDetectedPair(String(parsed.detectedPair || ''));
  const rawPairStatus = parsed.pairStatus;
  const pairStatus: 'CONFIRMED' | 'ESTIMATED' | 'NOT_VISIBLE' = !detectedPairFromImage
    ? 'NOT_VISIBLE'
    : rawPairStatus === 'CONFIRMED' || rawPairStatus === 'ESTIMATED'
      ? rawPairStatus
      : 'ESTIMATED';

  const tfNorm = normalizeDetectedTimeframe(String(parsed.detectedTimeframe || ''));
  const rawTfStatus = parsed.timeframeStatus;
  const timeframeStatus: 'CONFIRMED' | 'ESTIMATED' | 'NOT_VISIBLE' = !tfNorm.display
    ? 'NOT_VISIBLE'
    : rawTfStatus === 'CONFIRMED' || rawTfStatus === 'ESTIMATED'
      ? rawTfStatus
      : 'ESTIMATED';

  const resolvedPair =
    userConfirmedPair ||
    (pairStatus !== 'NOT_VISIBLE' ? detectedPairFromImage : '') ||
    fileNamePair;
  const resolvedTf: Timeframe = userConfirmedTf || tfNorm.selectValue || '4h';

  const resolutionMethod: AiAnalysisReport['symbolResolutionMethod'] = userConfirmedPair
    ? 'manual'
    : detectedPairFromImage
      ? 'image_ocr'
      : fileNamePair
        ? 'filename'
        : 'live_market_auto';

  const selectionReason = userConfirmedPair
    ? isAr
      ? `تم اعتماد الزوج ${userConfirmedPair} بناءً على اختيارك المباشر.`
      : `Using ${userConfirmedPair} from your confirmation.`
    : detectedPairFromImage
      ? isAr
        ? `تم استخراج الزوج ${detectedPairFromImage} تلقائياً من صورة الشارت.`
        : `Extracted ${detectedPairFromImage} automatically from the chart image.`
      : fileNamePair
        ? isAr
          ? `تم استخلاص الزوج ${fileNamePair} من اسم ملف الشارت.`
          : `Extracted ${fileNamePair} from chart file name.`
        : isAr
          ? 'تحليل بصري مباشر لبنية الشارت المرفوع.'
          : 'Visual chart structure analysis.';

  const insufficientVisualData = Boolean(parsed.insufficientVisualData);
  const verifiedPrice = ticker?.lastPrice ?? 0;
  const needsUserConfirmation =
    !userConfirmedPair && (pairStatus !== 'CONFIRMED' || !resolvedPair);

  const sanitized = sanitizePriceLevels(parsed, verifiedPrice, summary, insufficientVisualData);

  const fallbackQualityNote = insufficientVisualData
    ? isAr
      ? 'الصورة غير واضحة بما يكفي لقراءة الشموع أو المستويات السعرية بدقة. يرجى رفع لقطة شاشة أوضح تُظهر الشموع ومحور الأسعار بشكل كامل.'
      : 'The uploaded chart screenshot is not clear enough to reliably read candlesticks or price levels. Please upload a sharper screenshot showing candles and the price axis.'
    : '';

  const recConfidence: 'HIGH' | 'MEDIUM' | 'LOW' =
    pairStatus === 'CONFIRMED' && timeframeStatus === 'CONFIRMED'
      ? 'HIGH'
      : pairStatus === 'NOT_VISIBLE' && timeframeStatus === 'NOT_VISIBLE'
        ? 'LOW'
        : 'MEDIUM';

  return {
    id: `aiv_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
    symbol: resolvedPair || 'UNKNOWN',
    coinName: String(
      parsed.coinName ||
        resolvedPair ||
        (isAr ? 'غير ظاهر بوضوح في الصورة' : 'Not clearly visible'),
    ),
    timeframe: resolvedTf,
    analysisType: 'vision',
    verdict:
      insufficientVisualData || needsUserConfirmation
        ? sanitized.marketDirection === 'SHORT' && !insufficientVisualData
          ? 'AVOID'
          : 'WAIT'
        : sanitized.verdict,
    marketDirection: insufficientVisualData ? 'WAIT' : sanitized.marketDirection,
    trendDirection: sanitized.trendDirection,
    verifiedPrice,
    dataSource: insufficientVisualData
      ? isAr
        ? 'صورة شارت غير واضحة — يلزم لقطة أوضح'
        : 'Unclear Chart Screenshot — Better Image Needed'
      : ticker
        ? 'Chart Screenshot + Binance Spot Verified'
        : 'Chart Screenshot (Visual Y-Axis Levels)',
    dataTimestamp,
    overallDirection: String(parsed.overallDirection || sanitized.trendDirection || 'SIDEWAYS'),
    trendStrength: String(parsed.trendStrength || 'UNCERTAIN'),
    marketStructure: String(parsed.marketStructure || summary?.marketStructure || ''),
    liquidityZones: cleanStringArray(parsed.liquidityZones),
    liquiditySweeps: cleanStringArray(parsed.liquiditySweeps),
    orderBlocks: cleanStringArray(parsed.orderBlocks),
    fairValueGaps: cleanStringArray(parsed.fairValueGaps),
    indicatorReadings: cleanStringArray(parsed.indicatorReadings),
    insufficientVisualData,
    imageQualityNote: String(parsed.imageQualityNote || fallbackQualityNote).trim(),
    tradingStyle,
    technicalAnalysis: String(parsed.technicalAnalysis || ''),
    supportLevels: sanitized.supportLevels,
    resistanceLevels: sanitized.resistanceLevels,
    entryZone: sanitized.entryZone,
    tp1: sanitized.tp1,
    tp2: sanitized.tp2,
    tp3: sanitized.tp3,
    stopLoss: sanitized.stopLoss,
    riskRewardRatio: sanitized.riskRewardRatio,
    potentialProfitPercent: sanitized.potentialProfitPercent,
    potentialLossPercent: sanitized.potentialLossPercent,
    bullishScenario: String(parsed.bullishScenario || ''),
    bearishScenario: String(parsed.bearishScenario || ''),
    invalidationLevel: sanitized.invalidationLevel,
    invalidationConditions: cleanStringArray(parsed.invalidationConditions),
    riskLevel: (parsed.riskLevel as 'LOW' | 'MEDIUM' | 'HIGH') || 'HIGH',
    confidenceScore: sanitized.confidenceScore,
    confidenceExplanation: String(parsed.confidenceExplanation || ''),
    supportingReasons: cleanStringArray(parsed.supportingReasons),
    opposingReasons: cleanStringArray(parsed.opposingReasons),
    technicalReasons: cleanStringArray(parsed.technicalReasons),
    limitationsAndUncertainty: String(parsed.limitationsAndUncertainty || ''),
    verifiedMarketFacts: cleanStringArray(parsed.verifiedMarketFacts),
    aiInterpretations: cleanStringArray(parsed.aiInterpretations),
    needsUserConfirmation,
    recognizedChartInfo: {
      coin: resolvedPair ? resolvedPair.replace(/USDT$/, '') : '',
      pair: pairStatus === 'NOT_VISIBLE' ? '' : detectedPairFromImage || resolvedPair,
      pairStatus,
      timeframe: timeframeStatus === 'NOT_VISIBLE' ? '' : tfNorm.display,
      normalizedTimeframe: timeframeStatus === 'NOT_VISIBLE' ? '' : tfNorm.selectValue,
      timeframeStatus,
      confidence: recConfidence,
      visualObservations: String(parsed.technicalAnalysis || ''),
    },
    symbolResolutionMethod: resolutionMethod,
    symbolSelectionReason: selectionReason,
    analysisEngine: 'gemini_ai',
    createdAt: new Date().toISOString(),
  };
}
