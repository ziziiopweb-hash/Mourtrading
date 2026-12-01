import crypto from 'node:crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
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
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    aiClientKey = apiKey;
  }
  return aiClient;
}

const analysisResponseSchema = {
  type: Type.OBJECT,
  properties: {
    coinName: { type: Type.STRING },
    verdict: { type: Type.STRING, enum: ['BUY', 'WAIT', 'AVOID'] },
    overallDirection: { type: Type.STRING },
    trendStrength: { type: Type.STRING },
    marketStructure: { type: Type.STRING },
    technicalAnalysis: { type: Type.STRING },
    supportLevels: { type: Type.ARRAY, items: { type: Type.NUMBER } },
    resistanceLevels: { type: Type.ARRAY, items: { type: Type.NUMBER } },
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
    'overallDirection',
    'trendStrength',
    'technicalAnalysis',
    'supportLevels',
    'resistanceLevels',
    'entryZone',
    'bullishScenario',
    'bearishScenario',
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

function sanitizePriceLevels(
  raw: Record<string, unknown>,
  verifiedPrice: number,
  summary: TechnicalIndicatorsSummary,
) {
  const verdict = (raw.verdict as 'BUY' | 'WAIT' | 'AVOID') || 'WAIT';
  const entryZone = (raw.entryZone as { justified: boolean; low?: number | null; high?: number | null; note: string }) || {
    justified: false,
    low: null,
    high: null,
    note: '',
  };

  const isPlausible = (val: unknown) =>
    typeof val === 'number' && Number.isFinite(val) && val > verifiedPrice * 0.25 && val < verifiedPrice * 3.5;

  let entryLow = isPlausible(entryZone.low) ? Number(entryZone.low) : null;
  let entryHigh = isPlausible(entryZone.high) ? Number(entryZone.high) : null;
  if (entryLow !== null && entryHigh !== null && entryLow > entryHigh) {
    [entryLow, entryHigh] = [entryHigh, entryLow];
  }

  let tp1 = isPlausible(raw.tp1) ? Number(raw.tp1) : null;
  let tp2 = isPlausible(raw.tp2) ? Number(raw.tp2) : null;
  let tp3 = isPlausible(raw.tp3) ? Number(raw.tp3) : null;
  let stopLoss = isPlausible(raw.stopLoss) ? Number(raw.stopLoss) : null;
  let invalidationLevel = isPlausible(raw.invalidationLevel) ? Number(raw.invalidationLevel) : stopLoss;

  // Enforce Spot long consistency when BUY/entry is justified
  if (verdict !== 'BUY' || !entryZone.justified) {
    entryZone.justified = verdict === 'BUY' && entryLow !== null && entryHigh !== null;
  }

  const refEntry = entryHigh && entryLow ? (entryHigh + entryLow) / 2 : verifiedPrice;
  if (stopLoss !== null && stopLoss >= refEntry) {
    stopLoss = null;
  }
  if (tp1 !== null && tp1 <= refEntry) tp1 = null;
  if (tp2 !== null && (tp1 === null || tp2 <= tp1)) tp2 = null;
  if (tp3 !== null && (tp2 === null || tp3 <= tp2)) tp3 = null;

  const pct = (target: number | null) =>
    target !== null && refEntry > 0 ? Number((((target - refEntry) / refEntry) * 100).toFixed(2)) : null;

  const potentialLossPercent =
    stopLoss !== null && refEntry > 0 ? Number((((stopLoss - refEntry) / refEntry) * 100).toFixed(2)) : null;

  let riskRewardRatio: number | null = null;
  if (tp2 !== null && stopLoss !== null && refEntry > stopLoss) {
    riskRewardRatio = Number(((tp2 - refEntry) / (refEntry - stopLoss)).toFixed(2));
  } else if (tp1 !== null && stopLoss !== null && refEntry > stopLoss) {
    riskRewardRatio = Number(((tp1 - refEntry) / (refEntry - stopLoss)).toFixed(2));
  }

  const rawConfidence = typeof raw.confidenceScore === 'number' ? raw.confidenceScore : 50;
  const confidenceScore = Math.min(92, Math.max(15, Math.round(rawConfidence)));

  const supports = Array.isArray(raw.supportLevels)
    ? raw.supportLevels.filter(isPlausible).slice(0, 4)
    : summary.supportLevels;
  const resistances = Array.isArray(raw.resistanceLevels)
    ? raw.resistanceLevels.filter(isPlausible).slice(0, 4)
    : summary.resistanceLevels;

  return {
    verdict,
    entryZone: {
      justified: Boolean(entryZone.justified && entryLow !== null && entryHigh !== null),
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
    supportLevels: supports.length ? supports : summary.supportLevels,
    resistanceLevels: resistances.length ? resistances : summary.resistanceLevels,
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

  // Fetch real Binance Spot market data across primary + confirmation timeframes
  const [ticker, candlesPrimary, candlesHtf, orderBook] = await Promise.all([
    binanceMarket.getTickerBySymbol(upperSymbol),
    binanceMarket.getKlines(upperSymbol, params.timeframe, 250),
    binanceMarket.getKlines(upperSymbol, params.timeframe === '1d' || params.timeframe === '1w' ? '1w' : '4h', 220),
    binanceMarket.getOrderBook(upperSymbol, 20).catch(() => null),
  ]);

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

  const systemInstruction = `You are Mour AI, the quantitative Spot trading analyst for MourTrading.
CRITICAL RULES:
1. Never promise guaranteed profits or certainty.
2. Never fabricate prices, indicator numbers, or order book figures. Only cite values provided in the VERIFIED MARKET DATA payload.
3. Explicitly separate verified market facts from AI interpretations in the dedicated arrays.
4. For Spot trading (${getSpotStyleDescription(tradingStyle, params.language)}), only recommend BUY with entryZone.justified=true when trend, momentum, and R:R (>= 1.5) justify an entry; otherwise choose WAIT or AVOID.
5. Do not present confidenceScore (0-100) as a statistically validated probability — explain in confidenceExplanation that it is an analytical confluence heuristic.
6. Include explicit marketStructure and invalidationConditions.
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

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Analyze this verified Spot market dataset and return the structured JSON trading report:\n${JSON.stringify(promptPayload)}`,
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: analysisResponseSchema,
      thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
    },
  });

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  const sanitized = sanitizePriceLevels(parsed, ticker.lastPrice, primarySummary);

  return {
    id: `ai_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
    symbol: upperSymbol,
    coinName: String(parsed.coinName || ticker.baseAsset),
    timeframe: params.timeframe,
    analysisType: 'market',
    verdict: sanitized.verdict,
    verifiedPrice: ticker.lastPrice,
    dataSource: 'Binance Spot (data-api.binance.vision)',
    dataTimestamp,
    overallDirection: String(parsed.overallDirection || primarySummary.trendDirection),
    trendStrength: String(parsed.trendStrength || primarySummary.trendStrength),
    marketStructure: String(parsed.marketStructure || primarySummary.marketStructure),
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
    invalidationConditions: Array.isArray(parsed.invalidationConditions)
      ? parsed.invalidationConditions.map(String)
      : [],
    riskLevel: (parsed.riskLevel as 'LOW' | 'MEDIUM' | 'HIGH') || 'MEDIUM',
    confidenceScore: sanitized.confidenceScore,
    confidenceExplanation: String(parsed.confidenceExplanation || ''),
    supportingReasons: Array.isArray(parsed.supportingReasons) ? parsed.supportingReasons.map(String) : [],
    opposingReasons: Array.isArray(parsed.opposingReasons) ? parsed.opposingReasons.map(String) : [],
    technicalReasons: Array.isArray(parsed.technicalReasons) ? parsed.technicalReasons.map(String) : [],
    limitationsAndUncertainty: String(parsed.limitationsAndUncertainty || ''),
    verifiedMarketFacts: Array.isArray(parsed.verifiedMarketFacts) ? parsed.verifiedMarketFacts.map(String) : [],
    aiInterpretations: Array.isArray(parsed.aiInterpretations) ? parsed.aiInterpretations.map(String) : [],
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

  // Keep other exact visible chart intervals (e.g., 3m, 30m, 2h, 6h, 12h) cleanly for display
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
      visualObservations: { type: Type.STRING },
    },
    required: [
      'coin',
      'pair',
      'pairStatus',
      'timeframe',
      'timeframeStatus',
      'visualObservations',
    ],
  };

  const recognizeRes = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: params.mimeType,
            data: params.imageBase64,
          },
        },
        {
          text: `Inspect this crypto candlestick chart screenshot carefully (top header, chart watermark, exchange label, timeframe bar, price scale, and axis timestamps).
1. Identify the coin name and exact Spot trading pair (e.g. BTCUSDT, ETHUSDT, PEPEUSDT, SOLUSDT). Normalize separators like BTC/USDT or BTC-USDT to BTCUSDT.
   - Set pairStatus="CONFIRMED" ONLY if the pair/symbol is clearly readable in the image.
   - Set pairStatus="ESTIMATED" if the text is small, blurry, partially cropped, or only the base coin name/logo is visible (e.g., only "BTC" or "PEPE" visible).
   - Set pairStatus="NOT_VISIBLE" and return pair="" if no coin or symbol appears clearly anywhere in the image. NEVER guess a pair like BTCUSDT when unseen.
2. Identify the exact chart timeframe (1m, 5m, 15m, 30m, 1h, 2h, 4h, 6h, 12h, 1d, 1w). Map "D"/"Daily" -> "1d", "W"/"Weekly" -> "1w", "60" -> "1h", "240" -> "4h".
   - Set timeframeStatus="CONFIRMED" ONLY if the timeframe label is clearly readable in the image.
   - Set timeframeStatus="ESTIMATED" if the text is tiny, cropped, blurry, or estimated from candle date/time intervals on the X-axis.
   - Set timeframeStatus="NOT_VISIBLE" and return timeframe="" if the timeframe is not clearly visible. NEVER default to "1h" when unseen.
3. Briefly summarize visualObservations (${params.language === 'en' ? 'in English' : 'in Arabic'}).`,
        },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: recognizeSchema,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const rec = JSON.parse((recognizeRes.text ?? '{}').trim()) as {
    coin?: string;
    pair?: string;
    pairStatus?: 'CONFIRMED' | 'ESTIMATED' | 'NOT_VISIBLE';
    timeframe?: string;
    timeframeStatus?: 'CONFIRMED' | 'ESTIMATED' | 'NOT_VISIBLE';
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
    visualObservations: String(rec.visualObservations || '').trim(),
  };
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

  // Step 1: Detect coin, pair, and timeframe strictly from the uploaded screenshot
  const rec = await detectChartMetadataFromImage({
    imageBase64: params.imageBase64,
    mimeType: params.mimeType,
    language: params.language,
  });

  const userConfirmedPair = normalizeDetectedPair(params.confirmedSymbol);
  const resolvedPair = userConfirmedPair || rec.pair;
  const resolutionMethod: AiAnalysisReport['symbolResolutionMethod'] = userConfirmedPair
    ? 'manual'
    : rec.pair
      ? 'image_ocr'
      : 'live_market_auto';
  const selectionReason = userConfirmedPair
    ? isAr
      ? `تم اعتماد الزوج ${userConfirmedPair} بناءً على اختيارك المباشر.`
      : `Using ${userConfirmedPair} from your confirmation.`
    : rec.pair
      ? isAr
        ? `تم استخراج الزوج ${rec.pair} تلقائياً من صورة الشارت.`
        : `Extracted ${rec.pair} automatically from the chart image.`
      : isAr
        ? 'تحليل بصري مباشر لبنية الشارت المرفوع.'
        : 'Visual chart structure analysis.';

  const userConfirmedTf =
    params.confirmedTimeframe && VALID_VISION_TIMEFRAMES.includes(params.confirmedTimeframe)
      ? params.confirmedTimeframe
      : '';
  const resolvedTf: Timeframe =
    userConfirmedTf || (rec.normalizedTimeframe || '1h');

  const needsUserConfirmation =
    !userConfirmedPair && (rec.pairStatus !== 'CONFIRMED' || !resolvedPair);

  // Attempt live Binance cross-verification only when a pair exists
  const ticker = resolvedPair
    ? await binanceMarket.getTickerBySymbol(resolvedPair).catch(() => null)
    : null;
  const candles = ticker
    ? await binanceMarket.getKlines(resolvedPair, resolvedTf, 200).catch(() => [])
    : [];
  const summary =
    ticker && candles.length >= 30
      ? summarizeIndicators(resolvedPair, resolvedTf, candles)
      : null;

  const dataTimestamp = new Date().toISOString();
  const promptText = `Analyze the uploaded chart image for Spot trading (${getSpotStyleDescription(tradingStyle, params.language)}) together with ${
    ticker && summary
      ? `VERIFIED LIVE BINANCE DATA: ${JSON.stringify({
          pair: resolvedPair,
          timeframeUsed: resolvedTf,
          detectedPairFromImage: rec.pair || 'NOT_VISIBLE',
          pairStatus: rec.pairStatus,
          detectedTimeframeFromImage: rec.timeframe || 'NOT_VISIBLE',
          timeframeStatus: rec.timeframeStatus,
          verifiedPrice: ticker.lastPrice,
          indicators: summary,
          visualNote: rec.visualObservations,
        })}`
      : `ONLY visual chart observations (${rec.visualObservations || 'chart image'}).
Pair detection status: ${rec.pairStatus} (${rec.pair || 'NOT_VISIBLE'}).
Timeframe detection status: ${rec.timeframeStatus} (${rec.timeframe || 'NOT_VISIBLE'}).
Since live market verification is unavailable or the symbol/timeframe is not clearly visible, DO NOT guess or fabricate missing symbols, timeframes, or unverified exact numbers. Base your entire technical analysis strictly on the visible candlestick structure, trend, chart patterns, visible support/resistance zones, and momentum shown in the image, and set verdict to WAIT or AVOID.`
  }
Include explicit marketStructure and invalidationConditions.
Respond in ${isAr ? 'Arabic' : 'English'}.`;

  const reportRes = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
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
        'You are Mour AI Vision Analyst. Combine visual chart structure with verified Binance data if available. Never fabricate live prices, symbols, or timeframes. When pair or timeframe is not visible in the image, analyze strictly what is visually observable on the chart.',
      responseMimeType: 'application/json',
      responseSchema: analysisResponseSchema,
    },
  });

  const parsed = JSON.parse((reportRes.text ?? '{}').trim()) as Record<string, unknown>;
  const verifiedPrice = ticker?.lastPrice ?? 0;

  const sanitized =
    ticker && summary
      ? sanitizePriceLevels(parsed, verifiedPrice, summary)
      : {
          verdict: 'WAIT' as const,
          entryZone: {
            justified: false,
            low: null,
            high: null,
            note: isAr
              ? 'التحليل مبني على ما هو مرئي في الشارت فقط — يُنصح بتأكيد الزوج والإطار الزمني قبل اتخاذ قرار دخول.'
              : 'Analysis is based on visible chart structure only — confirm pair and timeframe before entering.',
          },
          tp1: null,
          tp2: null,
          tp3: null,
          stopLoss: null,
          invalidationLevel: null,
          riskRewardRatio: null,
          potentialProfitPercent: { tp1: null, tp2: null, tp3: null },
          potentialLossPercent: null,
          confidenceScore: Math.min(55, Number(parsed.confidenceScore || 40)),
          supportLevels: [],
          resistanceLevels: [],
        };

  return {
    id: `aiv_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
    symbol: resolvedPair || 'UNKNOWN',
    coinName: String(
      parsed.coinName ||
        rec.coin ||
        resolvedPair ||
        (isAr ? 'غير ظاهر بوضوح في الصورة' : 'Not clearly visible'),
    ),
    timeframe: resolvedTf,
    analysisType: 'vision',
    verdict: needsUserConfirmation ? 'WAIT' : sanitized.verdict,
    verifiedPrice,
    dataSource: ticker
      ? 'Chart Screenshot + Binance Spot Verified'
      : 'Chart Screenshot Only (Visual Structure)',
    dataTimestamp,
    overallDirection: String(parsed.overallDirection || 'NEUTRAL'),
    trendStrength: String(parsed.trendStrength || 'UNCERTAIN'),
    marketStructure: String(parsed.marketStructure || summary?.marketStructure || ''),
    tradingStyle,
    technicalAnalysis: String(parsed.technicalAnalysis || rec.visualObservations || ''),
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
    invalidationConditions: Array.isArray(parsed.invalidationConditions)
      ? parsed.invalidationConditions.map(String)
      : [],
    riskLevel: (parsed.riskLevel as 'LOW' | 'MEDIUM' | 'HIGH') || 'HIGH',
    confidenceScore: sanitized.confidenceScore,
    confidenceExplanation: String(parsed.confidenceExplanation || ''),
    supportingReasons: Array.isArray(parsed.supportingReasons) ? parsed.supportingReasons.map(String) : [],
    opposingReasons: Array.isArray(parsed.opposingReasons) ? parsed.opposingReasons.map(String) : [],
    technicalReasons: Array.isArray(parsed.technicalReasons) ? parsed.technicalReasons.map(String) : [],
    limitationsAndUncertainty: String(parsed.limitationsAndUncertainty || ''),
    verifiedMarketFacts: Array.isArray(parsed.verifiedMarketFacts) ? parsed.verifiedMarketFacts.map(String) : [],
    aiInterpretations: Array.isArray(parsed.aiInterpretations) ? parsed.aiInterpretations.map(String) : [],
    needsUserConfirmation,
    recognizedChartInfo: {
      coin: rec.coin,
      pair: rec.pair,
      pairStatus: rec.pairStatus,
      timeframe: rec.timeframe,
      normalizedTimeframe: rec.normalizedTimeframe,
      timeframeStatus: rec.timeframeStatus,
      confidence: rec.confidence,
      visualObservations: rec.visualObservations,
    },
    symbolResolutionMethod: resolutionMethod,
    symbolSelectionReason: selectionReason,
    analysisEngine: 'gemini_ai',
    createdAt: new Date().toISOString(),
  };
}
