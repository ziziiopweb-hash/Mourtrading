import { Router } from 'express';
import { resolveAuthUser } from '../middleware/auth.ts';
import { getAutoSignalsConfig, listPublicSignals } from '../services/dataStore.ts';
import { binanceMarket } from '../services/binanceMarket.ts';
import { monitorEngine } from '../services/monitorEngine.ts';

const router = Router();

async function viewerHasProAccess(req: Parameters<typeof resolveAuthUser>[0]): Promise<boolean> {
  try {
    const resolved = await resolveAuthUser(req);
    if (!resolved?.user) return false;
    return Boolean(
      resolved.user.isPro ||
        resolved.user.plan === 'pro' ||
        resolved.user.role === 'admin',
    );
  } catch {
    return false;
  }
}

function redactSignalsForViewer<
  T extends {
    accessTier?: 'FREE' | 'PRO';
    entryLow: number;
    entryHigh: number;
    tp1: number;
    tp2: number;
    tp3: number;
    stopLoss: number;
    entryReferencePrice?: number;
    closePrice?: number;
    explanation: string;
    ambiguityNote?: string;
  },
>(signals: T[], hasProAccess: boolean) {
  if (hasProAccess) {
    return signals.map((sig) => ({ ...sig, locked: false }));
  }
  return signals.map((sig) => {
    if (sig.accessTier !== 'PRO') {
      return { ...sig, locked: false };
    }
    return {
      ...sig,
      locked: true,
      entryLow: 0,
      entryHigh: 0,
      tp1: 0,
      tp2: 0,
      tp3: 0,
      stopLoss: 0,
      entryReferencePrice: undefined,
      closePrice: undefined,
      explanation: '',
      ambiguityNote: undefined,
    };
  });
}

router.get('/', async (req, res) => {
  try {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'ALL';
    const sourceFilter = typeof req.query.source === 'string' ? req.query.source : 'ALL';

    const [hasProAccess, result] = await Promise.all([
      viewerHasProAccess(req),
      listPublicSignals(statusFilter, sourceFilter, (sym) => binanceMarket.getLivePrice(sym)),
    ]);

    res.json({
      configured: true,
      signals: redactSignalsForViewer(result.signals, hasProAccess),
      events: result.events,
      autoSignalsEnabled: getAutoSignalsConfig().enabled,
      lastEvaluatedAt: monitorEngine.getLastEvaluatedAt(),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load signals' });
  }
});

router.post('/evaluate', async (req, res) => {
  try {
    const checkedAt = await monitorEngine.evaluateNow();
    const [hasProAccess, result] = await Promise.all([
      viewerHasProAccess(req),
      listPublicSignals('ALL', 'ALL', (sym) => binanceMarket.getLivePrice(sym)),
    ]);
    res.json({
      checkedAt,
      signals: redactSignalsForViewer(result.signals, hasProAccess),
      events: result.events,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to evaluate active signals' });
  }
});

export default router;
