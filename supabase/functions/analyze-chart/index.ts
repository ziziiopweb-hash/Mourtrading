// Supabase Edge Function: Secure server-side Gemini AI Chart & Market Analyzer
// Deploy: supabase functions deploy analyze-chart
// Set secret: supabase secrets set GEMINI_API_KEY="your-gemini-api-key"

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-requested-with',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
const GEMINI_TIMEOUT_MS = 22_000;

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json',
    },
  });
}

async function callGeminiWithFallback(apiKey: string, payload: Record<string, unknown>) {
  let lastStatus = 502;
  let lastErrorText = '';

  for (const model of GEMINI_MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'aistudio-build',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
    });

    if (res.ok) {
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (typeof text === 'string' && text.trim()) {
        return JSON.parse(text.trim());
      }
    }

    lastStatus = res.status;
    lastErrorText = await res.text().catch(() => '');
    const lower = lastErrorText.toLowerCase();

    if (
      res.status === 401 ||
      (res.status === 400 && (lower.includes('api_key_invalid') || lower.includes('api key not valid')))
    ) {
      throw Object.assign(new Error('Invalid Gemini API key'), { status: 503, code: 'SERVICE_NOT_CONFIGURED' });
    }

    // Stop immediately on 400, 401, 403, 404 — only fall back once on transient 503/429
    if (res.status !== 503 && res.status !== 429) {
      break;
    }
  }

  throw Object.assign(
    new Error(`Gemini request failed (${lastStatus}): ${lastErrorText.slice(0, 180)}`),
    { status: lastStatus === 429 ? 429 : 503, code: lastStatus === 429 ? 'AI_RATE_LIMITED' : 'AI_PROVIDER_ERROR' },
  );
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS, status: 200 });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed', code: 'METHOD_NOT_ALLOWED' }, 405);
  }

  const apiKey = (Deno.env.get('GEMINI_API_KEY') || '').trim();
  if (!apiKey) {
    return jsonResponse(
      {
        error: 'Gemini API key secret is not configured in Supabase Edge Function.',
        code: 'SERVICE_NOT_CONFIGURED',
        missingVars: ['GEMINI_API_KEY'],
      },
      503,
    );
  }

  try {
    const body = await req.json();
    const language = body?.language === 'en' ? 'en' : 'ar';
    const isAr = language === 'ar';
    const tradingStyle = body?.tradingStyle || 'SPOT_SWING';
    const imageBase64 = typeof body?.imageBase64 === 'string'
      ? body.imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').replace(/\s+/g, '')
      : '';
    const mimeType = body?.mimeType || 'image/png';
    const confirmedSymbol = typeof body?.confirmedSymbol === 'string'
      ? body.confirmedSymbol.trim().toUpperCase()
      : typeof body?.symbol === 'string'
        ? body.symbol.trim().toUpperCase()
        : '';
    const confirmedTimeframe = typeof body?.confirmedTimeframe === 'string'
      ? body.confirmedTimeframe
      : typeof body?.timeframe === 'string'
        ? body.timeframe
        : '4h';

    if (!imageBase64 && !confirmedSymbol) {
      return jsonResponse({ error: 'Provide either a chart screenshot or a trading pair.', code: 'INVALID_REQUEST' }, 400);
    }

    const parts: Array<Record<string, unknown>> = [];
    if (imageBase64) {
      parts.push({
        inlineData: {
          mimeType,
          data: imageBase64,
        },
      });
    }

    parts.push({
      text: `Analyze this ${imageBase64 ? 'uploaded chart screenshot' : `crypto pair (${confirmedSymbol} on ${confirmedTimeframe})`} for Spot trading (${tradingStyle}).
Identify: symbol, coinName, timeframe, verdict (BUY|WAIT|AVOID), marketDirection (LONG|SHORT|WAIT), trendDirection (BULLISH|BEARISH|SIDEWAYS), overallDirection, trendStrength, marketStructure (BOS, CHoCH, MSS), liquidityZones, liquiditySweeps, orderBlocks, fairValueGaps, indicatorReadings (RSI, MACD, Moving Averages ONLY if visible), supportLevels (numbers), resistanceLevels (numbers), entryZone ({justified, low, high, note}), stopLoss, tp1, tp2, tp3, riskRewardRatio, invalidationLevel, invalidationConditions, bullishScenario, bearishScenario, supportingReasons, opposingReasons, technicalReasons, technicalAnalysis, confidenceScore (15-90), confidenceExplanation, limitationsAndUncertainty, verifiedMarketFacts, aiInterpretations, insufficientVisualData (boolean), imageQualityNote.
Never invent data. If chart screenshot is unclear, set insufficientVisualData=true and marketDirection="WAIT".
Respond strictly in valid JSON in ${isAr ? 'Arabic' : 'English'}.`,
    });

    const parsed = await callGeminiWithFallback(apiKey, {
      contents: [{ parts }],
      generationConfig: {
        responseMimeType: 'application/json',
      },
    });

    const now = new Date().toISOString();
    const report = {
      id: `aie_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      symbol: String(parsed.symbol || confirmedSymbol || 'UNKNOWN'),
      coinName: String(parsed.coinName || confirmedSymbol || (isAr ? 'تحليل الشارت' : 'Chart Analysis')),
      timeframe: String(parsed.timeframe || confirmedTimeframe || '4h'),
      analysisType: imageBase64 ? 'vision' : 'market',
      verdict: ['BUY', 'WAIT', 'AVOID'].includes(parsed.verdict) ? parsed.verdict : 'WAIT',
      marketDirection: ['LONG', 'SHORT', 'WAIT'].includes(parsed.marketDirection) ? parsed.marketDirection : 'WAIT',
      trendDirection: ['BULLISH', 'BEARISH', 'SIDEWAYS'].includes(parsed.trendDirection) ? parsed.trendDirection : 'SIDEWAYS',
      verifiedPrice: Number(parsed.verifiedPrice || 0),
      dataSource: imageBase64 ? 'Chart Screenshot (Supabase Edge + Gemini AI)' : 'Supabase Edge + Gemini AI',
      dataTimestamp: now,
      overallDirection: String(parsed.overallDirection || parsed.trendDirection || 'SIDEWAYS'),
      trendStrength: String(parsed.trendStrength || 'MODERATE'),
      marketStructure: String(parsed.marketStructure || ''),
      liquidityZones: Array.isArray(parsed.liquidityZones) ? parsed.liquidityZones.map(String) : [],
      liquiditySweeps: Array.isArray(parsed.liquiditySweeps) ? parsed.liquiditySweeps.map(String) : [],
      orderBlocks: Array.isArray(parsed.orderBlocks) ? parsed.orderBlocks.map(String) : [],
      fairValueGaps: Array.isArray(parsed.fairValueGaps) ? parsed.fairValueGaps.map(String) : [],
      indicatorReadings: Array.isArray(parsed.indicatorReadings) ? parsed.indicatorReadings.map(String) : [],
      insufficientVisualData: Boolean(parsed.insufficientVisualData),
      imageQualityNote: String(parsed.imageQualityNote || ''),
      tradingStyle,
      technicalAnalysis: String(parsed.technicalAnalysis || ''),
      supportLevels: Array.isArray(parsed.supportLevels) ? parsed.supportLevels.filter((n: unknown) => typeof n === 'number') : [],
      resistanceLevels: Array.isArray(parsed.resistanceLevels) ? parsed.resistanceLevels.filter((n: unknown) => typeof n === 'number') : [],
      entryZone: parsed.entryZone || { justified: false, low: null, high: null, note: '' },
      tp1: typeof parsed.tp1 === 'number' ? parsed.tp1 : null,
      tp2: typeof parsed.tp2 === 'number' ? parsed.tp2 : null,
      tp3: typeof parsed.tp3 === 'number' ? parsed.tp3 : null,
      stopLoss: typeof parsed.stopLoss === 'number' ? parsed.stopLoss : null,
      riskRewardRatio: typeof parsed.riskRewardRatio === 'number' ? parsed.riskRewardRatio : null,
      potentialProfitPercent: { tp1: null, tp2: null, tp3: null },
      potentialLossPercent: null,
      bullishScenario: String(parsed.bullishScenario || ''),
      bearishScenario: String(parsed.bearishScenario || ''),
      invalidationLevel: typeof parsed.invalidationLevel === 'number' ? parsed.invalidationLevel : null,
      invalidationConditions: Array.isArray(parsed.invalidationConditions) ? parsed.invalidationConditions.map(String) : [],
      riskLevel: ['LOW', 'MEDIUM', 'HIGH'].includes(parsed.riskLevel) ? parsed.riskLevel : 'MEDIUM',
      confidenceScore: Math.min(90, Math.max(15, Math.round(Number(parsed.confidenceScore || 50)))),
      confidenceExplanation: String(parsed.confidenceExplanation || ''),
      supportingReasons: Array.isArray(parsed.supportingReasons) ? parsed.supportingReasons.map(String) : [],
      opposingReasons: Array.isArray(parsed.opposingReasons) ? parsed.opposingReasons.map(String) : [],
      technicalReasons: Array.isArray(parsed.technicalReasons) ? parsed.technicalReasons.map(String) : [],
      limitationsAndUncertainty: String(parsed.limitationsAndUncertainty || ''),
      verifiedMarketFacts: Array.isArray(parsed.verifiedMarketFacts) ? parsed.verifiedMarketFacts.map(String) : [],
      aiInterpretations: Array.isArray(parsed.aiInterpretations) ? parsed.aiInterpretations.map(String) : [],
      analysisEngine: 'gemini_ai',
      createdAt: now,
    };

    return jsonResponse({ report }, 200);
  } catch (err) {
    const e = err as { status?: number; code?: string; message?: string };
    return jsonResponse(
      { error: e?.message || 'AI analysis failed', code: e?.code || 'AI_PROVIDER_ERROR' },
      e?.status || 502,
    );
  }
});
