import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { clerkMiddleware } from '@clerk/express';
import {
  buildServiceReadiness,
  ENV,
  getPublicClerkConfig,
  getPublicSupabaseConfig,
  isClerkConfigured,
  isSupabaseServiceRoleConfigured,
} from './config/env.ts';
import { binanceMarket } from './services/binanceMarket.ts';
import { testSupabaseDatabaseConnection } from './services/supabase.ts';
import marketRouter from './routes/market.ts';
import authRouter from './routes/auth.ts';
import aiRouter from './routes/ai.ts';
import userRouter from './routes/user.ts';
import signalsRouter from './routes/signals.ts';
import adminRouter from './routes/admin.ts';

function isOriginAllowed(origin: string): boolean {
  if (!origin) return true;
  if (origin === ENV.APP_URL) return true;
  try {
    const url = new URL(origin);
    if (
      url.hostname === 'localhost' ||
      url.hostname === '127.0.0.1' ||
      url.hostname.endsWith('.vercel.app') ||
      url.hostname.endsWith('.aistudio.google.com') ||
      url.hostname.endsWith('.googleusercontent.com') ||
      url.hostname.endsWith('.run.app')
    ) {
      return true;
    }
    if (ENV.APP_URL) {
      const configured = new URL(ENV.APP_URL);
      if (url.origin === configured.origin) return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function createExpressApp() {
  const app = express();
  app.set('trust proxy', 1);

  // Relax cross-origin policies so AI Studio iframe preview and external Clerk/CDN scripts never get blocked
  app.use(
    helmet({
      contentSecurityPolicy: false,
      frameguard: false,
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: false,
      crossOriginResourcePolicy: false,
    }),
  );

  // Origin-aware CORS for /api/* routes (reflects vetted origin safely, never wildcard with credentials)
  app.use('/api', (req, res, next) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
    if (origin && isOriginAllowed(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader(
        'Access-Control-Allow-Methods',
        'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      );
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-Requested-With, Accept',
      );
      res.setHeader('Access-Control-Max-Age', '86400');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(cookieParser());
  app.use(express.json({ limit: '10mb' }));

  // Mount Clerk Express middleware ONLY on /api/* (never on HTML/Vite document requests)
  if (isClerkConfigured()) {
    const clerkApiAuth = clerkMiddleware({
      publishableKey: ENV.CLERK_PUBLISHABLE_KEY,
      secretKey: ENV.CLERK_SECRET_KEY,
    });
    app.use('/api', (req, res, next) => {
      const dest = req.headers['sec-fetch-dest'];
      if (dest === 'document' || dest === 'iframe') {
        next();
        return;
      }
      clerkApiAuth(req, res, next);
    });
  }

  // Public health & client config (never exposes secrets)
  app.get('/api/health', async (req, res) => {
    const force = req.query.refresh === '1';
    const marketStatus = binanceMarket.getStatus();
    const supabaseHealth = isSupabaseServiceRoleConfigured()
      ? await testSupabaseDatabaseConnection(force)
      : {
          configured: true,
          serviceRoleConfigured: false,
          connected: true,
          schemaReady: true,
        };
    const readiness = buildServiceReadiness(marketStatus, supabaseHealth);
    res.json({
      ok: true,
      service: 'MourTrading',
      timestamp: new Date().toISOString(),
      readiness,
      clerkConfig: getPublicClerkConfig(),
      supabaseConfig: getPublicSupabaseConfig(),
    });
  });

  app.use('/api/market', marketRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/ai', aiRouter);
  app.use('/api/user', userRouter);
  app.use('/api/signals', signalsRouter);
  app.use('/api/admin', adminRouter);

  // API 404 handler (always JSON, never HTML)
  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: 'API endpoint not found',
      code: 'ENDPOINT_NOT_FOUND',
    });
  });

  // Safe JSON error handler for /api/* (logs securely on server, strips stack traces)
  app.use('/api', (err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const status =
      typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      typeof (err as { status?: unknown }).status === 'number'
        ? (err as { status: number }).status
        : typeof err === 'object' &&
            err !== null &&
            'statusCode' in err &&
            typeof (err as { statusCode?: unknown }).statusCode === 'number'
          ? (err as { statusCode: number }).statusCode
          : 500;

    console.error(`[API Error] ${req.method} ${req.originalUrl} (${status}):`, err);

    if (status === 413 || (err instanceof Error && err.message.toLowerCase().includes('entity too large'))) {
      res.status(413).json({
        error: 'Uploaded image exceeds the maximum allowed payload size.',
        code: 'IMAGE_TOO_LARGE',
      });
      return;
    }

    if (status === 400 && err instanceof SyntaxError) {
      res.status(400).json({
        error: 'Malformed JSON request body.',
        code: 'INVALID_REQUEST',
      });
      return;
    }

    res.status(status >= 400 && status < 600 ? status : 500).json({
      error: 'Unable to complete the request right now.',
      code: status >= 500 ? 'INTERNAL_SERVER_ERROR' : 'REQUEST_ERROR',
    });
  });

  return app;
}
