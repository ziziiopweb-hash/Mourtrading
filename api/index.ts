import 'dotenv/config';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createExpressApp } from '../server/app.ts';

let cachedApp: ReturnType<typeof createExpressApp> | null = null;

function getApp() {
  if (!cachedApp) {
    cachedApp = createExpressApp();
  }
  return cachedApp;
}

export const maxDuration = 60;

export default function handler(req: IncomingMessage, res: ServerResponse) {
  const app = getApp();
  return app(req, res);
}
