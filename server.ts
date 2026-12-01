import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';
import { ENV, validateEnvironmentConfig } from './server/config/env.ts';
import { createExpressApp } from './server/app.ts';
import { binanceMarket } from './server/services/binanceMarket.ts';
import { monitorEngine } from './server/services/monitorEngine.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function bootstrap() {
  const envCheck = validateEnvironmentConfig();
  const app = createExpressApp();

  if (ENV.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname);
    const clientDist = path.join(distDir, '..', 'dist');
    const resolvedDist = distDir.endsWith('dist') ? distDir : clientDist;
    app.use(express.static(resolvedDist));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(resolvedDist, 'index.html'));
    });
  }

  const server = http.createServer(app);

  // WebSocket server broadcasting real-time Binance Spot ticks to browser clients
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const urlPath = request.url?.split('?')[0];
    if (urlPath === '/ws/market') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else if (ENV.NODE_ENV === 'production') {
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    ws.send(
      JSON.stringify({
        type: 'status',
        status: binanceMarket.getStatus(),
      }),
    );
  });

  // Throttle WS broadcasts to max every 800ms for smooth mobile performance
  let pendingUpdates = new Map<string, { symbol: string; price: number; high24h: number; low24h: number }>();
  binanceMarket.onPriceTick((updates) => {
    for (const u of updates) {
      pendingUpdates.set(u.symbol, u);
    }
  });

  setInterval(() => {
    if (pendingUpdates.size === 0 || wss.clients.size === 0) {
      pendingUpdates.clear();
      return;
    }
    const batch = Array.from(pendingUpdates.values());
    pendingUpdates = new Map();
    const payload = JSON.stringify({
      type: 'tickers',
      ts: Date.now(),
      data: batch,
    });
    for (const client of wss.clients) {
      if (client.readyState === 1) {
        client.send(payload);
      }
    }
  }, 800);

  binanceMarket.start();
  monitorEngine.start();

  server.listen(ENV.PORT, '0.0.0.0', () => {
    console.log(
      `MourTrading server listening on http://0.0.0.0:${ENV.PORT} (Clerk: ${envCheck.clerkConfigured ? 'configured' : 'awaiting key'}, Persistence: ${envCheck.supabaseServerConfigured ? 'Supabase (with local fallback)' : 'local store (.mourtrading-data/store.json)'}, Gemini: ${envCheck.geminiConfigured ? 'configured' : 'awaiting key'})`,
    );
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start MourTrading server:', err);
  process.exit(1);
});
