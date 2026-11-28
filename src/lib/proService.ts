import { ApiError, apiFetch } from './api.ts';
import type {
  AppConfig,
  ProPaymentRequest,
  ProPlanCycle,
  ProSubscriptionRecord,
} from '../types/trading.ts';

const LS_PRO_SUBS_KEY = 'mourtrading_pro_subscribers_v1';
const LS_PRO_REQS_KEY = 'mourtrading_pro_requests_v1';
const LS_EWALLET_CFG_KEY = 'mourtrading_ewallet_cfg_v1';

function isEndpointUnavailableError(err: unknown): boolean {
  if (err instanceof ApiError) {
    return (
      err.status === 404 ||
      err.status === 502 ||
      err.status === 503 ||
      err.message.includes('Service endpoint unavailable') ||
      err.message.includes('API endpoint not found')
    );
  }
  if (err instanceof Error) {
    return (
      err.message.includes('Failed to fetch') ||
      err.message.includes('NetworkError') ||
      err.message.includes('Service endpoint unavailable')
    );
  }
  return false;
}

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocalJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore sandboxed storage error
  }
}

function isRecordActive(rec: ProSubscriptionRecord | undefined | null): boolean {
  if (!rec || !rec.isPro) return false;
  if (!rec.expiresAt) return true;
  const ms = Date.parse(rec.expiresAt);
  return Number.isFinite(ms) && ms > Date.now();
}

function computeExpiresAt(cycle: ProPlanCycle, baseMs = Date.now()): string | null {
  if (cycle === 'lifetime') return null;
  const days = cycle === 'annual' ? 365 : 30;
  return new Date(baseMs + days * 24 * 60 * 60 * 1000).toISOString();
}

export function checkLocalProByEmail(email: string | null | undefined): {
  isPro: boolean;
  cycle?: ProPlanCycle;
  expiresAt?: string | null;
} {
  if (!email) return { isPro: false };
  const norm = email.trim().toLowerCase();
  const subs = readLocalJson<ProSubscriptionRecord[]>(LS_PRO_SUBS_KEY, []);
  const found = subs.find((s) => s.email.toLowerCase() === norm);
  if (!found) return { isPro: false };
  const active = isRecordActive(found);
  return {
    isPro: active,
    cycle: found.cycle,
    expiresAt: found.expiresAt,
  };
}

export function resolveProFromClerkMetadata(meta: Record<string, unknown> | undefined | null): {
  isPro: boolean;
  cycle?: ProPlanCycle;
  expiresAt?: string | null;
} {
  if (!meta) return { isPro: false };
  const flag = meta.isPro === true || meta.plan === 'pro';
  if (!flag) return { isPro: false };
  const expRaw = typeof meta.proExpiresAt === 'string' && meta.proExpiresAt ? meta.proExpiresAt : null;
  if (expRaw) {
    const ms = Date.parse(expRaw);
    if (Number.isFinite(ms) && ms <= Date.now()) {
      return { isPro: false, expiresAt: expRaw };
    }
  }
  const cycleRaw = meta.proCycle;
  const cycle: ProPlanCycle | undefined =
    cycleRaw === 'annual' || cycleRaw === 'lifetime' || cycleRaw === 'monthly'
      ? cycleRaw
      : undefined;
  return { isPro: true, cycle, expiresAt: expRaw };
}

export function getDefaultPlansConfig(): AppConfig {
  const localWallet = readLocalJson<Partial<AppConfig>>(LS_EWALLET_CFG_KEY, {});
  return {
    freeDailyAiLimit: 3,
    proDailyAiLimit: 50,
    proMonthlyPriceUsd: 5,
    proAnnualPriceUsd: 50,
    proDurationDays: 30,
    freeFeatures: [
      '3 تحليلات ذكاء اصطناعي يومياً',
      'الوصول إلى الإشارات العامة فقط',
      'بيانات أسواق Binance Spot الحية',
      'قائمة المفضلة ومتابعة المحفظة',
    ],
    proFeatures: [
      'تحليلات ذكاء اصطناعي غير محدودة',
      'مناطق الدعم والمقاومة ونسبة المخاطرة إلى العائد',
      'فتح جميع إشارات Pro + تنبيهات صوتية لـ TP و SL',
      'تحليلات الشارت بالرؤية الذكية وشارة عضو PRO',
    ],
    announcement: '',
    eWalletName: localWallet.eWalletName || 'Binance Pay / USDT (TRC20) / المحفظة الإلكترونية',
    eWalletAddress: localWallet.eWalletAddress || '',
    eWalletInstructions:
      localWallet.eWalletInstructions ||
      'قم بتحويل قيمة الخطة المختارة إلى المحفظة الإلكترونية، ثم أدخل رقم العملية أو المرجع والبريد الإلكتروني لتفعيل باقة Pro على حسابك.',
    updatedAt: new Date().toISOString(),
  };
}

export async function fetchPlansConfig(): Promise<AppConfig> {
  const def = getDefaultPlansConfig();
  try {
    const res = await apiFetch<{ config: AppConfig | null }>('/api/user/plans');
    if (res.config) {
      const merged: AppConfig = {
        ...def,
        ...res.config,
        eWalletName: res.config.eWalletName || def.eWalletName,
        eWalletAddress: res.config.eWalletAddress ?? def.eWalletAddress,
        eWalletInstructions: res.config.eWalletInstructions || def.eWalletInstructions,
      };
      writeLocalJson(LS_EWALLET_CFG_KEY, {
        eWalletName: merged.eWalletName,
        eWalletAddress: merged.eWalletAddress,
        eWalletInstructions: merged.eWalletInstructions,
      });
      return merged;
    }
  } catch {
    // Use fallback config
  }
  return def;
}

export async function fetchUserProStatus(email: string): Promise<{
  isPro: boolean;
  plan: 'free' | 'pro';
  cycle?: ProPlanCycle;
  expiresAt?: string | null;
  requests: ProPaymentRequest[];
}> {
  const norm = email.trim().toLowerCase();
  try {
    const res = await apiFetch<{
      isPro: boolean;
      plan: 'free' | 'pro';
      cycle?: ProPlanCycle;
      expiresAt?: string | null;
      requests: ProPaymentRequest[];
    }>('/api/user/pro-status');
    return {
      isPro: Boolean(res.isPro),
      plan: res.isPro ? 'pro' : 'free',
      cycle: res.cycle,
      expiresAt: res.expiresAt ?? null,
      requests: res.requests || [],
    };
  } catch (err) {
    if (!isEndpointUnavailableError(err)) {
      // e.g. 401 before login
    }
  }

  const localCheck = checkLocalProByEmail(norm);
  const reqs = readLocalJson<ProPaymentRequest[]>(LS_PRO_REQS_KEY, []).filter(
    (r) => r.email.toLowerCase() === norm || r.payerEmail.toLowerCase() === norm,
  );
  return {
    isPro: localCheck.isPro,
    plan: localCheck.isPro ? 'pro' : 'free',
    cycle: localCheck.cycle,
    expiresAt: localCheck.expiresAt ?? null,
    requests: reqs,
  };
}

export async function submitProEWalletRequest(input: {
  email: string;
  cycle: 'monthly' | 'annual';
  walletMethod: string;
  paymentReference: string;
  payerEmail?: string;
  note?: string;
  amountUsd?: number;
}): Promise<ProPaymentRequest> {
  try {
    const res = await apiFetch<{ request: ProPaymentRequest }>('/api/user/pro-request', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.request;
  } catch (err) {
    if (!isEndpointUnavailableError(err)) {
      throw err;
    }
  }

  const normEmail = input.email.trim().toLowerCase();
  const cfg = getDefaultPlansConfig();
  const created: ProPaymentRequest = {
    id: `proreq_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
    email: normEmail,
    cycle: input.cycle,
    amountUsd: input.amountUsd ?? (input.cycle === 'annual' ? cfg.proAnnualPriceUsd : cfg.proMonthlyPriceUsd),
    walletMethod: input.walletMethod.trim(),
    paymentReference: input.paymentReference.trim(),
    payerEmail: (input.payerEmail || normEmail).trim().toLowerCase(),
    note: input.note?.trim(),
    status: 'PENDING',
    createdAt: new Date().toISOString(),
  };
  const current = readLocalJson<ProPaymentRequest[]>(LS_PRO_REQS_KEY, []);
  current.unshift(created);
  writeLocalJson(LS_PRO_REQS_KEY, current.slice(0, 200));
  return created;
}

export async function fetchAdminProSubscribers(): Promise<{
  subscribers: ProSubscriptionRecord[];
  requests: ProPaymentRequest[];
}> {
  try {
    const res = await apiFetch<{
      subscribers: ProSubscriptionRecord[];
      requests: ProPaymentRequest[];
    }>('/api/admin/pro-subscribers');
    writeLocalJson(LS_PRO_SUBS_KEY, res.subscribers || []);
    writeLocalJson(LS_PRO_REQS_KEY, res.requests || []);
    return {
      subscribers: res.subscribers || [],
      requests: res.requests || [],
    };
  } catch (err) {
    if (!isEndpointUnavailableError(err)) {
      throw err;
    }
  }

  return {
    subscribers: readLocalJson<ProSubscriptionRecord[]>(LS_PRO_SUBS_KEY, []),
    requests: readLocalJson<ProPaymentRequest[]>(LS_PRO_REQS_KEY, []),
  };
}

export async function adminActivateProByEmail(input: {
  email: string;
  cycle: ProPlanCycle;
  note?: string;
}): Promise<{ subscriber: ProSubscriptionRecord; clerkSynced?: boolean }> {
  try {
    return await apiFetch<{ subscriber: ProSubscriptionRecord; clerkSynced?: boolean }>(
      '/api/admin/pro-subscribers/activate',
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    );
  } catch (err) {
    if (!isEndpointUnavailableError(err)) {
      throw err;
    }
  }

  const normEmail = input.email.trim().toLowerCase();
  const nowIso = new Date().toISOString();
  const expiresAt = computeExpiresAt(input.cycle);
  const subs = readLocalJson<ProSubscriptionRecord[]>(LS_PRO_SUBS_KEY, []);
  const idx = subs.findIndex((s) => s.email.toLowerCase() === normEmail);
  const nextRec: ProSubscriptionRecord = {
    id: idx >= 0 ? subs[idx].id : `pro_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
    email: normEmail,
    isPro: true,
    plan: 'pro',
    cycle: input.cycle,
    activatedBy: 'admin',
    activatedAt: nowIso,
    expiresAt,
    note: input.note?.trim(),
    updatedAt: nowIso,
  };
  if (idx >= 0) {
    subs[idx] = nextRec;
  } else {
    subs.unshift(nextRec);
  }
  writeLocalJson(LS_PRO_SUBS_KEY, subs);

  const reqs = readLocalJson<ProPaymentRequest[]>(LS_PRO_REQS_KEY, []);
  for (const r of reqs) {
    if (r.email.toLowerCase() === normEmail && r.status === 'PENDING') {
      r.status = 'APPROVED';
      r.reviewedAt = nowIso;
    }
  }
  writeLocalJson(LS_PRO_REQS_KEY, reqs);

  return { subscriber: nextRec, clerkSynced: false };
}

export async function adminRenewProByEmail(input: {
  email: string;
  cycle: ProPlanCycle;
}): Promise<{ subscriber: ProSubscriptionRecord; clerkSynced?: boolean }> {
  try {
    return await apiFetch<{ subscriber: ProSubscriptionRecord; clerkSynced?: boolean }>(
      '/api/admin/pro-subscribers/renew',
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    );
  } catch (err) {
    if (!isEndpointUnavailableError(err)) {
      throw err;
    }
  }

  const normEmail = input.email.trim().toLowerCase();
  const subs = readLocalJson<ProSubscriptionRecord[]>(LS_PRO_SUBS_KEY, []);
  const existing = subs.find((s) => s.email.toLowerCase() === normEmail);
  const nowMs = Date.now();
  const baseMs =
    existing?.expiresAt && Date.parse(existing.expiresAt) > nowMs
      ? Date.parse(existing.expiresAt)
      : nowMs;
  const expiresAt = computeExpiresAt(input.cycle, baseMs);
  const nowIso = new Date().toISOString();

  if (existing) {
    existing.isPro = true;
    existing.plan = 'pro';
    existing.cycle = input.cycle;
    existing.expiresAt = expiresAt;
    existing.updatedAt = nowIso;
    writeLocalJson(LS_PRO_SUBS_KEY, subs);
    return { subscriber: existing, clerkSynced: false };
  }

  return adminActivateProByEmail({ email: normEmail, cycle: input.cycle });
}

export async function adminDeactivateProByEmail(email: string): Promise<void> {
  try {
    await apiFetch('/api/admin/pro-subscribers/deactivate', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
    return;
  } catch (err) {
    if (!isEndpointUnavailableError(err)) {
      throw err;
    }
  }

  const normEmail = email.trim().toLowerCase();
  const subs = readLocalJson<ProSubscriptionRecord[]>(LS_PRO_SUBS_KEY, []);
  const nowIso = new Date().toISOString();
  const next = subs.map((s) =>
    s.email.toLowerCase() === normEmail
      ? { ...s, isPro: false, plan: 'free' as const, expiresAt: nowIso, updatedAt: nowIso }
      : s,
  );
  writeLocalJson(LS_PRO_SUBS_KEY, next);
}

export async function adminApproveProRequest(requestId: string): Promise<{
  request: ProPaymentRequest;
  subscriber: ProSubscriptionRecord;
  clerkSynced?: boolean;
}> {
  try {
    return await apiFetch<{
      request: ProPaymentRequest;
      subscriber: ProSubscriptionRecord;
      clerkSynced?: boolean;
    }>(`/api/admin/pro-requests/${encodeURIComponent(requestId)}/approve`, {
      method: 'POST',
    });
  } catch (err) {
    if (!isEndpointUnavailableError(err)) {
      throw err;
    }
  }

  const reqs = readLocalJson<ProPaymentRequest[]>(LS_PRO_REQS_KEY, []);
  const target = reqs.find((r) => r.id === requestId);
  if (!target) {
    throw new Error('Payment request not found');
  }
  const nowIso = new Date().toISOString();
  target.status = 'APPROVED';
  target.reviewedAt = nowIso;
  writeLocalJson(LS_PRO_REQS_KEY, reqs);

  const act = await adminActivateProByEmail({
    email: target.email,
    cycle: target.cycle || 'monthly',
    note: `Approved request ${target.id} (${target.paymentReference})`,
  });
  return {
    request: target,
    subscriber: act.subscriber,
    clerkSynced: act.clerkSynced,
  };
}

export async function adminRejectProRequest(requestId: string): Promise<void> {
  try {
    await apiFetch(`/api/admin/pro-requests/${encodeURIComponent(requestId)}/reject`, {
      method: 'POST',
    });
    return;
  } catch (err) {
    if (!isEndpointUnavailableError(err)) {
      throw err;
    }
  }

  const reqs = readLocalJson<ProPaymentRequest[]>(LS_PRO_REQS_KEY, []);
  const nowIso = new Date().toISOString();
  writeLocalJson(
    LS_PRO_REQS_KEY,
    reqs.map((r) => (r.id === requestId ? { ...r, status: 'REJECTED' as const, reviewedAt: nowIso } : r)),
  );
}
