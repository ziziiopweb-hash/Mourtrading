import { supabase } from './supabase.ts';
import type {
  AppConfig,
  ProPaymentRequest,
  ProPlanCycle,
  ProSubscriptionRecord,
} from '../types/trading.ts';

const LS_PRO_SUBS_KEY = 'mourtrading_pro_subscribers_v1';
const LS_PRO_REQS_KEY = 'mourtrading_pro_requests_v1';
const LS_EWALLET_CFG_KEY = 'mourtrading_ewallet_cfg_v1';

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

function mapSupabaseProRequest(row: Record<string, unknown>): ProPaymentRequest {
  const email = String(row.email || '').trim().toLowerCase();
  const rawStatus = String(row.status || 'PENDING').toUpperCase();
  const status: ProPaymentRequest['status'] =
    rawStatus === 'APPROVED' ? 'APPROVED' : rawStatus === 'REJECTED' ? 'REJECTED' : 'PENDING';
  const rawCycle = String(row.cycle || 'monthly').toLowerCase();
  const cycle: 'monthly' | 'annual' = rawCycle === 'annual' ? 'annual' : 'monthly';

  return {
    id: String(row.id),
    email,
    payerEmail: row.payer_email ? String(row.payer_email).trim().toLowerCase() : email,
    cycle,
    amountUsd: Number(row.amount_usd ?? (cycle === 'annual' ? 50 : 5)),
    walletMethod: String(row.wallet_method || 'Binance Pay'),
    paymentReference: String(row.payment_reference || ''),
    note: row.note ? String(row.note) : undefined,
    status,
    reviewedAt: row.reviewed_at ? String(row.reviewed_at) : undefined,
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

function mapSupabaseProSubscription(row: Record<string, unknown>): ProSubscriptionRecord {
  const email = String(row.email || '').trim().toLowerCase();
  const rawCycle = String(row.cycle || 'monthly').toLowerCase();
  const cycle: ProPlanCycle =
    rawCycle === 'annual' || rawCycle === 'lifetime' ? rawCycle : 'monthly';
  const expiresAt = row.expires_at ? String(row.expires_at) : null;
  const rawIsPro = Boolean(row.is_pro);
  const notExpired = !expiresAt || (Number.isFinite(Date.parse(expiresAt)) && Date.parse(expiresAt) > Date.now());
  const isPro = rawIsPro && notExpired;

  return {
    id: String(row.id),
    email,
    isPro,
    plan: isPro ? 'pro' : 'free',
    cycle,
    activatedBy: String(row.activated_by || 'admin'),
    activatedAt: String(row.activated_at || new Date().toISOString()),
    expiresAt,
    note: row.note ? String(row.note) : undefined,
    updatedAt: String(row.updated_at || new Date().toISOString()),
  };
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

export function resolveProFromClerkMetadata(
  meta: Record<string, unknown> | undefined | null,
): {
  isPro: boolean;
  cycle?: ProPlanCycle;
  expiresAt?: string | null;
} {
  if (!meta) return { isPro: false };
  const flag = meta.isPro === true || meta.plan === 'pro';
  if (!flag) return { isPro: false };
  const expRaw =
    typeof meta.proExpiresAt === 'string' && meta.proExpiresAt ? meta.proExpiresAt : null;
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
    freeDailyAiLimit: localWallet.freeDailyAiLimit ?? 3,
    proDailyAiLimit: localWallet.proDailyAiLimit ?? 50,
    proMonthlyPriceUsd: localWallet.proMonthlyPriceUsd ?? 5,
    proAnnualPriceUsd: localWallet.proAnnualPriceUsd ?? 50,
    proDurationDays: localWallet.proDurationDays ?? 30,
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
    announcement: localWallet.announcement || '',
    eWalletName: localWallet.eWalletName || 'Binance Pay / USDT (BEP-20)',
    eWalletAddress:
      localWallet.eWalletAddress || '0x36d0f5f076cacaf4ea65b5fb0b0cca92f2ab30de',
    eWalletInstructions:
      localWallet.eWalletInstructions ||
      'قم بالتحويل عبر Binance Pay أو عنوان محفظة USDT (BEP-20)، ثم أدخل البريد الإلكتروني ورقم العملية لتفعيل باقة Pro لمدة 30 يوماً.',
    updatedAt: new Date().toISOString(),
  };
}

export async function fetchPlansConfig(): Promise<AppConfig> {
  const def = getDefaultPlansConfig();
  try {
    const { data, error } = await supabase
      .from('app_config')
      .select('*')
      .eq('id', 'global')
      .maybeSingle();

    if (!error && data) {
      const row = data as Record<string, unknown>;
      const merged: AppConfig = {
        ...def,
        freeDailyAiLimit: Number(row.free_daily_ai_limit ?? def.freeDailyAiLimit),
        proDailyAiLimit: Number(row.pro_daily_ai_limit ?? def.proDailyAiLimit),
        proMonthlyPriceUsd: Number(row.pro_monthly_price_usd ?? def.proMonthlyPriceUsd),
        proAnnualPriceUsd: Number(row.pro_annual_price_usd ?? def.proAnnualPriceUsd),
        proDurationDays: Number(row.pro_duration_days ?? def.proDurationDays),
        freeFeatures: Array.isArray(row.free_features)
          ? (row.free_features as string[])
          : def.freeFeatures,
        proFeatures: Array.isArray(row.pro_features)
          ? (row.pro_features as string[])
          : def.proFeatures,
        announcement: String(row.announcement ?? def.announcement),
        updatedAt: String(row.updated_at ?? def.updatedAt),
      };
      return merged;
    }
  } catch {
    // Fall back to default local config
  }
  return def;
}

export function subscribeToProRealtime(onChange: () => void): () => void {
  const channel = supabase
    .channel(`pro_live_${Math.random().toString(36).slice(2, 8)}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'pro_requests' },
      () => onChange(),
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'pro_subscriptions' },
      () => onChange(),
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

export async function fetchUserProStatus(email: string): Promise<{
  isPro: boolean;
  plan: 'free' | 'pro';
  cycle?: ProPlanCycle;
  expiresAt?: string | null;
  requests: ProPaymentRequest[];
}> {
  const norm = email.trim().toLowerCase();
  if (!norm) {
    return { isPro: false, plan: 'free', requests: [] };
  }

  try {
    const [subRes, reqRes] = await Promise.all([
      supabase
        .from('pro_subscriptions')
        .select('*')
        .ilike('email', norm)
        .maybeSingle(),
      supabase
        .from('pro_requests')
        .select('*')
        .or(`email.ilike.${norm},payer_email.ilike.${norm}`)
        .order('created_at', { ascending: false })
        .limit(30),
    ]);

    const mappedRequests =
      !reqRes.error && Array.isArray(reqRes.data)
        ? reqRes.data.map((r) => mapSupabaseProRequest(r as Record<string, unknown>))
        : readLocalJson<ProPaymentRequest[]>(LS_PRO_REQS_KEY, []).filter(
            (r) => r.email.toLowerCase() === norm || r.payerEmail.toLowerCase() === norm,
          );

    if (!subRes.error) {
      if (subRes.data) {
        const sub = mapSupabaseProSubscription(subRes.data as Record<string, unknown>);
        const subsCache = readLocalJson<ProSubscriptionRecord[]>(LS_PRO_SUBS_KEY, []);
        const filtered = subsCache.filter((s) => s.email.toLowerCase() !== norm);
        writeLocalJson(LS_PRO_SUBS_KEY, [sub, ...filtered]);

        return {
          isPro: sub.isPro,
          plan: sub.isPro ? 'pro' : 'free',
          cycle: sub.cycle,
          expiresAt: sub.expiresAt ?? null,
          requests: mappedRequests,
        };
      }

      return {
        isPro: false,
        plan: 'free',
        expiresAt: null,
        requests: mappedRequests,
      };
    }
  } catch {
    // Fall back to local cache if offline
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
  const normEmail = input.email.trim().toLowerCase();
  const payerEmail = (input.payerEmail || normEmail).trim().toLowerCase();
  const cfg = getDefaultPlansConfig();
  const nowIso = new Date().toISOString();
  const amountUsd =
    input.amountUsd ?? (input.cycle === 'annual' ? cfg.proAnnualPriceUsd : cfg.proMonthlyPriceUsd);

  const created: ProPaymentRequest = {
    id: `proreq_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
    email: normEmail,
    cycle: input.cycle,
    amountUsd,
    walletMethod: input.walletMethod.trim(),
    paymentReference: input.paymentReference.trim(),
    payerEmail,
    note: input.note?.trim(),
    status: 'PENDING',
    createdAt: nowIso,
  };

  await supabase.from('pro_requests').insert({
    id: created.id,
    email: created.email,
    payer_email: created.payerEmail,
    cycle: created.cycle,
    amount_usd: created.amountUsd,
    wallet_method: created.walletMethod,
    payment_reference: created.paymentReference,
    note: created.note ?? null,
    status: 'PENDING',
    created_at: nowIso,
    updated_at: nowIso,
  });

  const current = readLocalJson<ProPaymentRequest[]>(LS_PRO_REQS_KEY, []);
  current.unshift(created);
  writeLocalJson(LS_PRO_REQS_KEY, current.slice(0, 200));

  return created;
}

export async function fetchAdminProSubscribers(): Promise<{
  subscribers: ProSubscriptionRecord[];
  requests: ProPaymentRequest[];
  supabaseConnected: boolean;
}> {
  try {
    const [reqRes, subRes] = await Promise.all([
      supabase
        .from('pro_requests')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200),
      supabase
        .from('pro_subscriptions')
        .select('*')
        .order('updated_at', { ascending: false })
        .limit(200),
    ]);

    if (!reqRes.error && !subRes.error) {
      const requests = (reqRes.data || []).map((r) =>
        mapSupabaseProRequest(r as Record<string, unknown>),
      );
      const subscribers = (subRes.data || []).map((s) =>
        mapSupabaseProSubscription(s as Record<string, unknown>),
      );
      writeLocalJson(LS_PRO_REQS_KEY, requests);
      writeLocalJson(LS_PRO_SUBS_KEY, subscribers);
      return {
        subscribers,
        requests,
        supabaseConnected: true,
      };
    }
  } catch {
    // Fall back to local cache
  }

  return {
    subscribers: readLocalJson<ProSubscriptionRecord[]>(LS_PRO_SUBS_KEY, []),
    requests: readLocalJson<ProPaymentRequest[]>(LS_PRO_REQS_KEY, []),
    supabaseConnected: false,
  };
}

export async function adminActivateProByEmail(input: {
  email: string;
  cycle: ProPlanCycle;
  note?: string;
}): Promise<{ subscriber: ProSubscriptionRecord; clerkSynced?: boolean }> {
  const normEmail = input.email.trim().toLowerCase();
  const nowIso = new Date().toISOString();
  const expiresAt = computeExpiresAt(input.cycle);

  const subs = readLocalJson<ProSubscriptionRecord[]>(LS_PRO_SUBS_KEY, []);
  const existing = subs.find((s) => s.email.toLowerCase() === normEmail);
  const subId = existing?.id || `pro_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;

  const nextRec: ProSubscriptionRecord = {
    id: subId,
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

  await supabase.from('pro_subscriptions').upsert(
    {
      id: nextRec.id,
      email: nextRec.email,
      is_pro: true,
      plan: 'pro',
      cycle: nextRec.cycle,
      activated_by: 'admin',
      activated_at: nowIso,
      expires_at: expiresAt,
      note: nextRec.note ?? null,
      updated_at: nowIso,
    },
    { onConflict: 'email' },
  );

  await supabase
    .from('pro_requests')
    .update({ status: 'APPROVED', reviewed_at: nowIso, updated_at: nowIso })
    .ilike('email', normEmail)
    .eq('status', 'PENDING');

  const idx = subs.findIndex((s) => s.email.toLowerCase() === normEmail);
  if (idx >= 0) subs[idx] = nextRec;
  else subs.unshift(nextRec);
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
  const normEmail = input.email.trim().toLowerCase();

  let existingExp: string | null | undefined;
  let existingId: string | undefined;

  const { data: sbExisting } = await supabase
    .from('pro_subscriptions')
    .select('*')
    .ilike('email', normEmail)
    .maybeSingle();

  if (sbExisting) {
    const mapped = mapSupabaseProSubscription(sbExisting as Record<string, unknown>);
    existingExp = mapped.expiresAt;
    existingId = mapped.id;
  } else {
    const subs = readLocalJson<ProSubscriptionRecord[]>(LS_PRO_SUBS_KEY, []);
    const localFound = subs.find((s) => s.email.toLowerCase() === normEmail);
    existingExp = localFound?.expiresAt;
    existingId = localFound?.id;
  }

  const nowMs = Date.now();
  const baseMs =
    existingExp && Date.parse(existingExp) > nowMs ? Date.parse(existingExp) : nowMs;
  const expiresAt = computeExpiresAt(input.cycle, baseMs);
  const nowIso = new Date().toISOString();

  const nextRec: ProSubscriptionRecord = {
    id: existingId || `pro_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
    email: normEmail,
    isPro: true,
    plan: 'pro',
    cycle: input.cycle,
    activatedBy: 'admin',
    activatedAt: nowIso,
    expiresAt,
    updatedAt: nowIso,
  };

  await supabase.from('pro_subscriptions').upsert(
    {
      id: nextRec.id,
      email: nextRec.email,
      is_pro: true,
      plan: 'pro',
      cycle: nextRec.cycle,
      activated_by: 'admin',
      activated_at: nowIso,
      expires_at: expiresAt,
      updated_at: nowIso,
    },
    { onConflict: 'email' },
  );

  const subs = readLocalJson<ProSubscriptionRecord[]>(LS_PRO_SUBS_KEY, []);
  const idx = subs.findIndex((s) => s.email.toLowerCase() === normEmail);
  if (idx >= 0) subs[idx] = nextRec;
  else subs.unshift(nextRec);
  writeLocalJson(LS_PRO_SUBS_KEY, subs);

  return { subscriber: nextRec, clerkSynced: false };
}

export async function adminDeactivateProByEmail(email: string): Promise<void> {
  const normEmail = email.trim().toLowerCase();
  const nowIso = new Date().toISOString();

  await supabase
    .from('pro_subscriptions')
    .update({ is_pro: false, plan: 'free', expires_at: nowIso, updated_at: nowIso })
    .ilike('email', normEmail);

  const subs = readLocalJson<ProSubscriptionRecord[]>(LS_PRO_SUBS_KEY, []);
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
  const nowIso = new Date().toISOString();

  let target: ProPaymentRequest | undefined;
  const { data: sbReq } = await supabase
    .from('pro_requests')
    .select('*')
    .eq('id', requestId)
    .maybeSingle();

  if (sbReq) {
    target = mapSupabaseProRequest(sbReq as Record<string, unknown>);
  } else {
    const reqs = readLocalJson<ProPaymentRequest[]>(LS_PRO_REQS_KEY, []);
    target = reqs.find((r) => r.id === requestId);
  }

  if (!target) {
    throw new Error('لم يتم العثور على طلب الاشتراك المطلوب.');
  }

  await supabase
    .from('pro_requests')
    .update({ status: 'APPROVED', reviewed_at: nowIso, updated_at: nowIso })
    .eq('id', requestId);

  target.status = 'APPROVED';
  target.reviewedAt = nowIso;

  const reqs = readLocalJson<ProPaymentRequest[]>(LS_PRO_REQS_KEY, []);
  const nextReqs = reqs.some((r) => r.id === requestId)
    ? reqs.map((r) => (r.id === requestId ? target! : r))
    : [target, ...reqs];
  writeLocalJson(LS_PRO_REQS_KEY, nextReqs);

  const act = await adminActivateProByEmail({
    email: target.email,
    cycle: target.cycle || 'monthly',
    note: `Approved request ${target.id} (${target.paymentReference})`,
  });

  return {
    request: target,
    subscriber: act.subscriber,
    clerkSynced: false,
  };
}

export async function adminRejectProRequest(requestId: string): Promise<void> {
  const nowIso = new Date().toISOString();

  await supabase
    .from('pro_requests')
    .update({ status: 'REJECTED', reviewed_at: nowIso, updated_at: nowIso })
    .eq('id', requestId);

  const reqs = readLocalJson<ProPaymentRequest[]>(LS_PRO_REQS_KEY, []);
  writeLocalJson(
    LS_PRO_REQS_KEY,
    reqs.map((r) =>
      r.id === requestId ? { ...r, status: 'REJECTED' as const, reviewedAt: nowIso } : r,
    ),
  );
}
