import React, { useMemo, useState } from 'react';
import { useUser } from '../lib/safeClerk.tsx';
import {
  CheckCircle2,
  Clock,
  Crown,
  Mail,
  RefreshCw,
  Wallet,
  XCircle,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext.tsx';
import { isAdminClerkUser } from '../lib/adminAuth.ts';
import { formatTimestamp } from '../lib/formatters.ts';
import { adminApproveProRequest, adminRejectProRequest } from '../lib/proService.ts';
import type { ProPaymentRequest } from '../types/trading.ts';

interface ProRequestsAdminPanelProps {
  requests: ProPaymentRequest[];
  busy?: boolean;
  onRefresh: () => void;
  onChanged?: (noticeMessage?: string) => void;
  onError?: (errMessage: string) => void;
}

type StatusFilter = 'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED';

export function ProRequestsAdminPanel({
  requests,
  busy = false,
  onRefresh,
  onChanged,
  onError,
}: ProRequestsAdminPanelProps) {
  const { language, user: currentUser, refreshSession } = useApp();
  const { isLoaded, isSignedIn, user: clerkUser } = useUser();
  const isAdmin = Boolean(isLoaded && isAdminClerkUser(clerkUser, isSignedIn));
  const isAr = language === 'ar';

  const [filter, setFilter] = useState<StatusFilter>('ALL');
  const [workingId, setWorkingId] = useState<string | null>(null);

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    for (const r of requests) {
      if (r.status === 'PENDING') pending += 1;
      else if (r.status === 'APPROVED') approved += 1;
      else if (r.status === 'REJECTED') rejected += 1;
    }
    return { all: requests.length, pending, approved, rejected };
  }, [requests]);

  const filteredRequests = useMemo(() => {
    if (filter === 'ALL') return requests;
    return requests.filter((r) => r.status === filter);
  }, [requests, filter]);

  const handleApprove = async (req: ProPaymentRequest) => {
    setWorkingId(req.id);
    try {
      const res = await adminApproveProRequest(req.id);
      if (currentUser?.email?.toLowerCase() === req.email.toLowerCase()) {
        await refreshSession();
      }
      const msg = isAr
        ? `تم قبول الطلب وتفعيل Pro لمدة 30 يوماً للبريد ${req.email}${res.clerkSynced ? ' (ومزامنة Clerk).' : '.'}`
        : `Request approved and 30-day Pro activated for ${req.email}.`;
      onChanged?.(msg);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Failed to approve Pro request');
    } finally {
      setWorkingId(null);
    }
  };

  const handleReject = async (req: ProPaymentRequest) => {
    setWorkingId(req.id);
    try {
      await adminRejectProRequest(req.id);
      const msg = isAr
        ? `تم رفض طلب الدفع للبريد ${req.email}.`
        : `Payment request rejected for ${req.email}.`;
      onChanged?.(msg);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Failed to reject Pro request');
    } finally {
      setWorkingId(null);
    }
  };

  if (!isAdmin) {
    return null;
  }

  return (
    <div className="bg-[#0D131F] border border-[#D4AF37]/35 rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 pb-3">
        <div className="flex items-center gap-2.5">
          <Wallet className="w-5 h-5 text-[#D4AF37]" />
          <h2 className="text-base font-bold text-[#F8FAFC]">
            {isAr ? 'طلبات اشتراك Pro' : 'Pro Subscription Requests'}
          </h2>
          <span
            className={`px-2.5 py-0.5 rounded-lg text-xs font-bold font-mono-num ${
              counts.pending > 0
                ? 'bg-[#D4AF37] text-[#070A0F]'
                : 'bg-white/10 text-slate-300'
            }`}
          >
            {isAr ? `قيد المراجعة: ${counts.pending}` : `Pending: ${counts.pending}`}
          </span>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={busy || Boolean(workingId)}
          className="px-3 py-1.5 rounded-xl bg-[#070A0F] border border-white/12 hover:border-[#D4AF37]/40 text-xs text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
          <span>{isAr ? 'تحديث الطلبات' : 'Refresh'}</span>
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {(
          [
            { key: 'ALL', labelAr: `الكل (${counts.all})`, labelEn: `All (${counts.all})` },
            {
              key: 'PENDING',
              labelAr: `قيد المراجعة (${counts.pending})`,
              labelEn: `Pending (${counts.pending})`,
            },
            {
              key: 'APPROVED',
              labelAr: `مقبول ومفعّل (${counts.approved})`,
              labelEn: `Approved (${counts.approved})`,
            },
            {
              key: 'REJECTED',
              labelAr: `مرفوض (${counts.rejected})`,
              labelEn: `Rejected (${counts.rejected})`,
            },
          ] as Array<{ key: StatusFilter; labelAr: string; labelEn: string }>
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilter(tab.key)}
            className={`px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
              filter === tab.key
                ? 'bg-[#D4AF37]/15 border-[#D4AF37]/50 text-[#E5C158]'
                : 'bg-[#070A0F] border-white/10 text-slate-400 hover:text-slate-200'
            }`}
          >
            {isAr ? tab.labelAr : tab.labelEn}
          </button>
        ))}
      </div>

      {filteredRequests.length === 0 ? (
        <div className="p-6 rounded-xl bg-[#070A0F] border border-white/8 text-center text-xs text-slate-400">
          {isAr
            ? 'لا توجد طلبات اشتراك مطابقة لهذا التصنيف حالياً.'
            : 'No Pro subscription requests match this filter.'}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredRequests.map((req) => {
            const isWorking = workingId === req.id;
            return (
              <div
                key={req.id}
                className="p-4 rounded-xl bg-[#070A0F] border border-white/10 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 font-bold text-[#F8FAFC]" dir="ltr">
                      <Mail className="w-3.5 h-3.5 text-[#D4AF37]" />
                      {req.email}
                    </span>

                    <span
                      className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold ${
                        req.status === 'APPROVED'
                          ? 'bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/30'
                          : req.status === 'REJECTED'
                            ? 'bg-[#EF4444]/15 text-[#EF4444] border border-[#EF4444]/30'
                            : 'bg-[#D4AF37]/15 text-[#E5C158] border border-[#D4AF37]/30'
                      }`}
                    >
                      {req.status === 'APPROVED'
                        ? isAr
                          ? 'مقبول ومفعّل'
                          : 'Approved & Active'
                        : req.status === 'REJECTED'
                          ? isAr
                            ? 'مرفوض'
                            : 'Rejected'
                          : isAr
                            ? 'قيد المراجعة'
                            : 'Pending Review'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-300 font-mono-num">
                    <span>
                      <span className="text-slate-500">{isAr ? 'المرجع / TxID:' : 'Ref / TxID:'}</span>{' '}
                      <strong className="text-[#E5C158]" dir="ltr">
                        {req.paymentReference}
                      </strong>
                    </span>
                    <span>
                      <span className="text-slate-500">{isAr ? 'المبلغ والطريقة:' : 'Amount & Method:'}</span>{' '}
                      <strong className="text-slate-100">
                        {req.amountUsd} USDT · {req.walletMethod}
                      </strong>
                    </span>
                    <span className="inline-flex items-center gap-1 text-slate-400">
                      <Clock className="w-3 h-3" />
                      <span>{formatTimestamp(req.createdAt, language)}</span>
                    </span>
                  </div>

                  {req.note && (
                    <div className="text-[11px] text-slate-400">
                      <span className="text-slate-500">{isAr ? 'ملاحظة:' : 'Note:'}</span> {req.note}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {req.status === 'PENDING' ? (
                    <>
                      <button
                        type="button"
                        disabled={busy || isWorking}
                        onClick={() => handleApprove(req)}
                        className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#10B981] hover:bg-[#0ea572] disabled:opacity-50 text-[#070A0F] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          {isWorking
                            ? isAr
                              ? 'جاري التفعيل...'
                              : 'Activating...'
                            : isAr
                              ? 'قبول وتفعيل Pro (30 يوماً)'
                              : 'Approve & Activate Pro (30d)'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={busy || isWorking}
                        onClick={() => handleReject(req)}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#EF4444]/15 hover:bg-[#EF4444]/25 border border-[#EF4444]/35 disabled:opacity-50 text-[#FCA5A5] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>{isAr ? 'رفض الطلب' : 'Reject'}</span>
                      </button>
                    </>
                  ) : req.status === 'APPROVED' ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#10B981]">
                      <Crown className="w-3.5 h-3.5 text-[#D4AF37]" />
                      <span>{isAr ? 'تم تفعيل Pro للمستخدم' : 'Pro Activated'}</span>
                    </span>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
