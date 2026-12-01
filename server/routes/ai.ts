import type { NextFunction, Request, Response } from 'express';
import { Router } from 'express';
import { z } from 'zod';
import {
  ENV,
  isClerkConfigured,
  isGeminiConfigured,
} from '../config/env.ts';
import { requireAuth, resolveAuthUser } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import {
  getUserAiHistory,
  getUserAiQuota,
  saveUserAiAnalysis,
} from '../services/dataStore.ts';
import {
  detectChartMetadataFromImage,
  runChartVisionAnalysis,
  runMarketAnalysis,
} from '../services/mourAi.ts';
import type { AiAnalysisReport } from '../../src/types/trading.ts';

const router = Router();

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MIN_IMAGE_BYTES = 256;

const aiLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 25,
  keyGenerator: (req) => req.authUser?.uid || req.ip || 'anon',
  message: 'AI analysis rate limit reached. Please wait a moment.',
});

async function aiAuthMiddleware(req: Request, res: Response, next: NextFunction) {
  if (isClerkConfigured()) {
    await requireAuth(req, res, next);
    return;
  }
  try {
    const resolved = await resolveAuthUser(req);
    if (resolved) {
      req.authUser = resolved.user;
      req.authToken = resolved.token;
      next();
      return;
    }
  } catch {
    // Fall through to Bearer presence check
  }

  const authHeader = req.headers.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!bearerToken || bearerToken.split('.').length !== 3) {
    res.status(401).json({
      error: 'Authentication required. Please sign in to run AI analysis.',
      code: 'AUTH_REQUIRED',
    });
    return;
  }

  next();
}

function validateImagePayload(
  rawBase64: string,
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp',
): { ok: true; base64: string } | { ok: false; status: number; code: string; error: string } {
  const cleaned = rawBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').replace(/\s+/g, '');
  if (!cleaned || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_IMAGE',
      error: 'Invalid image encoding format.',
    };
  }

  let buf: Buffer;
  try {
    buf = Buffer.from(cleaned, 'base64');
  } catch {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_IMAGE',
      error: 'Unable to decode uploaded image.',
    };
  }

  if (buf.length < MIN_IMAGE_BYTES) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_IMAGE',
      error: 'Uploaded image file appears empty or corrupted.',
    };
  }

  if (buf.length > MAX_IMAGE_BYTES) {
    return {
      ok: false,
      status: 413,
      code: 'IMAGE_TOO_LARGE',
      error: 'Uploaded image exceeds the 5MB limit.',
    };
  }

  // Verify magic bytes match claimed image MIME type
  const isPng = buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isJpeg = buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isWebp =
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP';

  if (
    (mimeType === 'image/png' && !isPng) ||
    (mimeType === 'image/jpeg' && !isJpeg) ||
    (mimeType === 'image/webp' && !isWebp)
  ) {
    if (!isPng && !isJpeg && !isWebp) {
      return {
        ok: false,
        status: 400,
        code: 'UNSUPPORTED_IMAGE_FORMAT',
        error: 'Unsupported image format. Please upload PNG, JPEG, or WebP.',
      };
    }
  }

  return { ok: true, base64: cleaned };
}

async function trySupabaseEdgeAnalyze(payload: Record<string, unknown>): Promise<AiAnalysisReport | null> {
  if (!ENV.SUPABASE_URL || !ENV.SUPABASE_PUBLISHABLE_KEY) return null;
  const edgeUrl = `${ENV.SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/analyze-chart`;
  try {
    const res = await fetch(edgeUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: ENV.SUPABASE_PUBLISHABLE_KEY,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(45_000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { report?: AiAnalysisReport };
    return data?.report || null;
  } catch {
    return null;
  }
}

function classifyGeminiFailure(err: unknown): { status: number; code: string; error: string } {
  const msg = err instanceof Error ? err.message : String(err || '');
  const lower = msg.toLowerCase();

  if (
    lower.includes('not configured') ||
    lower.includes('missing environment variable') ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    lower.includes('permission_denied')
  ) {
    return {
      status: 503,
      code: 'SERVICE_NOT_CONFIGURED',
      error: 'AI analysis service requires valid GEMINI_API_KEY configuration.',
    };
  }
  if (lower.includes('404') || lower.includes('not_found')) {
    return {
      status: 502,
      code: 'AI_MODEL_UNAVAILABLE',
      error: 'Configured AI model is currently unavailable for this API key.',
    };
  }
  if (lower.includes('400') || lower.includes('invalid_argument')) {
    return {
      status: 400,
      code: 'INVALID_IMAGE',
      error: 'Unable to process the uploaded chart image with the AI model.',
    };
  }
  if (lower.includes('429') || lower.includes('quota') || lower.includes('resource_exhausted') || lower.includes('rate limit')) {
    return {
      status: 429,
      code: 'AI_RATE_LIMITED',
      error: 'AI engine is temporarily busy. Please try again shortly.',
    };
  }
  if (lower.includes('503') || lower.includes('unavailable') || lower.includes('high demand')) {
    return {
      status: 503,
      code: 'AI_PROVIDER_ERROR',
      error: 'AI model is temporarily under high load. Please retry.',
    };
  }
  if (lower.includes('timeout') || lower.includes('timed out') || lower.includes('etimedout') || lower.includes('econnreset') || lower.includes('abort')) {
    return {
      status: 504,
      code: 'AI_TIMEOUT',
      error: 'AI analysis timed out. Please try again.',
    };
  }
  if (lower.includes('insufficient verified binance')) {
    return {
      status: 400,
      code: 'PAIR_NOT_FOUND',
      error: 'Trading pair data is unavailable.',
    };
  }
  return {
    status: 502,
    code: 'AI_PROVIDER_ERROR',
    error: 'Unable to complete AI analysis right now.',
  };
}

const marketAnalyzeSchema = z.object({
  symbol: z.string().trim().max(20).regex(/^[a-zA-Z0-9]*$/).optional(),
  timeframe: z.enum(['1m', '5m', '15m', '1h', '4h', '1d', '1w']).default('1h'),
  tradingStyle: z.enum(['SPOT_SWING', 'SPOT_SCALP', 'SPOT_GENERAL']).default('SPOT_SWING'),
  language: z.enum(['ar', 'en']).default('ar'),
});

const visionDetectSchema = z.object({
  imageBase64: z.string().min(100).max(7_500_000),
  mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']),
  language: z.enum(['ar', 'en']).default('ar'),
});

const visionAnalyzeSchema = z.object({
  imageBase64: z.string().min(100).max(7_500_000),
  mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']),
  fileName: z.string().trim().max(200).optional(),
  confirmedSymbol: z.string().trim().max(20).optional(),
  confirmedTimeframe: z.enum(['1m', '5m', '15m', '1h', '4h', '1d', '1w']).optional(),
  tradingStyle: z.enum(['SPOT_SWING', 'SPOT_SCALP', 'SPOT_GENERAL']).default('SPOT_SWING'),
  language: z.enum(['ar', 'en']).default('ar'),
});

function hasProEntitlement(authUser: Express.Request['authUser']): boolean {
  return Boolean(
    authUser && (authUser.isPro || authUser.plan === 'pro' || authUser.role === 'admin'),
  );
}

function shapeReportForViewer(report: AiAnalysisReport, isProOrAdmin: boolean): AiAnalysisReport {
  if (isProOrAdmin) return report;
  return {
    ...report,
    supportLevels: [],
    resistanceLevels: [],
    riskRewardRatio: null,
  };
}

router.get('/quota', requireAuth, async (req, res) => {
  try {
    const q = await getUserAiQuota(req.authUser!.uid, req.authUser!.plan, req.authUser!.role);
    res.json(q);
  } catch (err) {
    console.error('[AI /quota error]', err);
    res.status(500).json({ error: 'Failed to load quota', code: 'QUOTA_ERROR' });
  }
});

router.get('/history', requireAuth, async (req, res) => {
  try {
    const limit = Math.min(Number(req.query.limit || 20), 50);
    const analyses = await getUserAiHistory(req.authUser!.uid, limit);
    const isProOrAdmin = hasProEntitlement(req.authUser);
    res.json({ analyses: analyses.map((r) => shapeReportForViewer(r, isProOrAdmin)) });
  } catch (err) {
    console.error('[AI /history error]', err);
    res.status(500).json({ error: 'Failed to load analysis history', code: 'HISTORY_ERROR' });
  }
});

router.post('/analyze', aiAuthMiddleware, aiLimiter, async (req, res) => {
  const parsed = marketAnalyzeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid market analysis parameters.',
      code: 'INVALID_REQUEST',
    });
    return;
  }

  if (!isGeminiConfigured()) {
    const edgeReport = await trySupabaseEdgeAnalyze(parsed.data);
    if (edgeReport) {
      res.json({ report: edgeReport });
      return;
    }
    console.error('[AI /analyze] GEMINI_API_KEY is not configured in server environment.');
    res.status(503).json({
      error: 'AI analysis service is not configured on the server.',
      code: 'SERVICE_NOT_CONFIGURED',
      missingVars: ['GEMINI_API_KEY'],
    });
    return;
  }

  try {
    if (req.authUser) {
      const preQuota = await getUserAiQuota(req.authUser.uid, req.authUser.plan, req.authUser.role);
      if (!preQuota.unlimited && (preQuota.remaining24h ?? 0) <= 0) {
        res.status(429).json({
          code: 'PRO_UPGRADE_REQUIRED',
          error:
            parsed.data.language === 'ar'
              ? `لقد استنفدت الحد اليومي المجاني (${preQuota.used24h}/${preQuota.limit24h} تحليلات يومياً). اشترك في خطة Pro للحصول على تحليلات ذكاء اصطناعي غير محدودة وتفاصيل الدعم والمقاومة ونسبة المخاطرة إلى العائد.`
              : `Free daily AI analysis limit reached (${preQuota.used24h}/${preQuota.limit24h}). Upgrade to Pro for unlimited AI analyses, support/resistance levels, and Risk/Reward breakdowns.`,
          quota: preQuota,
        });
        return;
      }
    }

    const report = await runMarketAnalysis(parsed.data);

    if (req.authUser) {
      const saveResult = await saveUserAiAnalysis(
        req.authUser.uid,
        req.authUser.plan,
        req.authUser.role,
        report,
      );

      if (!saveResult.allowed) {
        res.status(429).json({
          code: 'PRO_UPGRADE_REQUIRED',
          error:
            parsed.data.language === 'ar'
              ? `لقد استنفدت الحد اليومي المجاني (${saveResult.used24h}/${saveResult.limit24h} تحليلات يومياً). قم بالترقية إلى خطة Pro للحصول على تحليلات غير محدودة.`
              : `Free daily AI analysis limit reached (${saveResult.used24h}/${saveResult.limit24h}). Upgrade to Pro for unlimited AI analyses.`,
          quota: saveResult,
        });
        return;
      }

      const isProOrAdmin = hasProEntitlement(req.authUser) || saveResult.unlimited;
      res.json({
        report: shapeReportForViewer(report, isProOrAdmin),
        quota: {
          used24h: saveResult.used24h,
          limit24h: saveResult.limit24h,
          remaining24h: saveResult.remaining24h,
          unlimited: saveResult.unlimited,
        },
      });
      return;
    }

    res.json({ report });
  } catch (err) {
    console.error('[AI /analyze error]', err);
    const classified = classifyGeminiFailure(err);
    res.status(classified.status).json({
      error: classified.error,
      code: classified.code,
    });
  }
});

router.post('/detect-chart', aiAuthMiddleware, aiLimiter, async (req, res) => {
  if (!isGeminiConfigured()) {
    console.error('[AI /detect-chart] GEMINI_API_KEY is not configured.');
    res.status(503).json({
      error: 'AI analysis service is not configured on the server.',
      code: 'SERVICE_NOT_CONFIGURED',
      missingVars: ['GEMINI_API_KEY'],
    });
    return;
  }

  const parsed = visionDetectSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid chart image payload.',
      code: 'INVALID_IMAGE',
    });
    return;
  }

  const imgCheck = validateImagePayload(parsed.data.imageBase64, parsed.data.mimeType);
  if (imgCheck.ok === false) {
    res.status(imgCheck.status).json({ error: imgCheck.error, code: imgCheck.code });
    return;
  }

  try {
    const detected = await detectChartMetadataFromImage({
      ...parsed.data,
      imageBase64: imgCheck.base64,
    });
    res.json({ detected });
  } catch (err) {
    console.error('[AI /detect-chart error]', err);
    const classified = classifyGeminiFailure(err);
    res.status(classified.status).json({
      error: classified.error,
      code: classified.code,
    });
  }
});

router.post('/analyze-image', aiAuthMiddleware, aiLimiter, async (req, res) => {
  const parsed = visionAnalyzeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid chart image upload request.',
      code: 'INVALID_IMAGE',
    });
    return;
  }

  const imgCheck = validateImagePayload(parsed.data.imageBase64, parsed.data.mimeType);
  if (imgCheck.ok === false) {
    res.status(imgCheck.status).json({ error: imgCheck.error, code: imgCheck.code });
    return;
  }

  if (!isGeminiConfigured()) {
    const edgeReport = await trySupabaseEdgeAnalyze({
      ...parsed.data,
      imageBase64: imgCheck.base64,
    });
    if (edgeReport) {
      res.json({ report: edgeReport });
      return;
    }
    console.error('[AI /analyze-image] GEMINI_API_KEY is not configured.');
    res.status(503).json({
      error: 'AI analysis service is not configured on the server.',
      code: 'SERVICE_NOT_CONFIGURED',
      missingVars: ['GEMINI_API_KEY'],
    });
    return;
  }

  try {
    if (req.authUser) {
      const preQuota = await getUserAiQuota(req.authUser.uid, req.authUser.plan, req.authUser.role);
      if (!preQuota.unlimited && (preQuota.remaining24h ?? 0) <= 0) {
        res.status(429).json({
          code: 'PRO_UPGRADE_REQUIRED',
          error:
            parsed.data.language === 'ar'
              ? `لقد استنفدت الحد اليومي المجاني (${preQuota.used24h}/${preQuota.limit24h}). اشترك في خطة Pro للحصول على تحليلات ذكاء اصطناعي غير محدودة.`
              : `Free daily AI analysis limit reached (${preQuota.used24h}/${preQuota.limit24h}). Upgrade to Pro for unlimited AI analyses.`,
          quota: preQuota,
        });
        return;
      }
    }

    const report = await runChartVisionAnalysis({
      ...parsed.data,
      imageBase64: imgCheck.base64,
    });

    if (req.authUser) {
      const saveResult = await saveUserAiAnalysis(
        req.authUser.uid,
        req.authUser.plan,
        req.authUser.role,
        report,
      );

      if (!saveResult.allowed) {
        res.status(429).json({
          code: 'PRO_UPGRADE_REQUIRED',
          error:
            parsed.data.language === 'ar'
              ? `لقد استنفدت الحد اليومي المجاني (${saveResult.used24h}/${saveResult.limit24h}). قم بالترقية إلى خطة Pro للحصول على تحليلات غير محدودة.`
              : `Free daily AI analysis limit reached (${saveResult.used24h}/${saveResult.limit24h}). Upgrade to Pro for unlimited AI analyses.`,
          quota: saveResult,
        });
        return;
      }

      const isProOrAdmin = hasProEntitlement(req.authUser) || saveResult.unlimited;
      res.json({
        report: shapeReportForViewer(report, isProOrAdmin),
        quota: {
          used24h: saveResult.used24h,
          limit24h: saveResult.limit24h,
          remaining24h: saveResult.remaining24h,
          unlimited: saveResult.unlimited,
        },
      });
      return;
    }

    res.json({ report });
  } catch (err) {
    console.error('[AI /analyze-image error]', err);
    const classified = classifyGeminiFailure(err);
    res.status(classified.status).json({
      error: classified.error,
      code: classified.code,
    });
  }
});

export default router;
