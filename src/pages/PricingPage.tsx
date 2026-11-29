import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Crown,
  Download,
  QrCode,
  Send,
  Wallet,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext.tsx';
import { formatTimestamp } from '../lib/formatters.ts';
import {
  fetchPlansConfig,
  fetchUserProStatus,
  getDefaultPlansConfig,
  submitProEWalletRequest,
  subscribeToProRealtime,
} from '../lib/proService.ts';
import type { AppConfig, ProPaymentRequest } from '../types/trading.ts';

const BEP20_WALLET_ADDRESS = '0x36d0f5f076cacaf4ea65b5fb0b0cca92f2ab30de';

export function PricingPage() {
  const { language, t, navigate, user, isPro, openClerkSignIn } = useApp();
  const isAr = language === 'ar';

  const [config, setConfig] = useState<AppConfig>(() => getDefaultPlansConfig());
  const [cycle, setCycle] = useState<'monthly' | 'annual'>('monthly');
  const [showCheckout, setShowCheckout] = useState(false);

  const [payerEmail, setPayerEmail] = useState('');
  const [walletMethod, setWalletMethod] = useState('Binance Pay');
  const [paymentReference, setPaymentReference] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [copiedWallet, setCopiedWallet] = useState(false);

  const [myRequests, setMyRequests] = useState<ProPaymentRequest[]>([]);

  useEffect(() => {
    fetchPlansConfig()
      .then((cfg) => {
        setConfig(cfg);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!user?.email) return;
    setPayerEmail((prev) => prev || user.email);
    const loadMyReqs = () => {
      fetchUserProStatus(user.email)
        .then((res) => setMyRequests(res.requests))
        .catch(() => {});
    };
    loadMyReqs();
    const unsub = subscribeToProRealtime(loadMyReqs);
    return () => {
      unsub();
    };
  }, [user]);

  const freeLimit = config.freeDailyAiLimit ?? 3;
  const priceDisplay =
    cycle === 'monthly' ? config.proMonthlyPriceUsd ?? 5 : config.proAnnualPriceUsd ?? 50;
  const durationLabelAr = cycle === 'monthly' ? `${config.proDurationDays || 30} يوماً` : 'سنة كاملة';
  const durationLabelEn = cycle === 'monthly' ? `${config.proDurationDays || 30} days` : '1 year';

  const handleCopyWallet = () => {
    navigator.clipboard?.writeText(BEP20_WALLET_ADDRESS).catch(() => {});
    setCopiedWallet(true);
    window.setTimeout(() => setCopiedWallet(false), 2500);
  };

  const handleOpenCheckout = () => {
    setShowCheckout(true);
    window.setTimeout(() => {
      document.getElementById('binance-pay-checkout')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitSuccess(null);

    const targetEmail = (payerEmail || user?.email || '').trim().toLowerCase();
    if (!targetEmail || !targetEmail.includes('@')) {
      setSubmitError(
        isAr
          ? 'يرجى إدخال البريد الإلكتروني المسجل به في التطبيق لتفعيل ميزة Pro عليه.'
          : 'Please enter your registered app email address for Pro activation.',
      );
      return;
    }

    if (!paymentReference.trim() || paymentReference.trim().length < 3) {
      setSubmitError(
        isAr
          ? 'يرجى إدخال رقم العملية (Order ID / TxID) أو اسم الحساب المحوِّل في Binance.'
          : 'Please enter the Binance Order ID / TxID or sender account name.',
      );
      return;
    }

    setSubmitting(true);
    try {
      const created = await submitProEWalletRequest({
        email: targetEmail,
        payerEmail: targetEmail,
        cycle,
        walletMethod: walletMethod.trim() || 'Binance Pay (USDT)',
        paymentReference: paymentReference.trim(),
        note: note.trim() || undefined,
        amountUsd: priceDisplay,
      });
      setMyRequests((prev) => [created, ...prev]);
      setPaymentReference('');
      setNote('');
      setSubmitSuccess(
        isAr
          ? `تم إرسال طلبك بنجاح (المرجع: ${created.paymentReference}) وهو قيد مراجعة المالك لتفعيل خطة Pro لمدة ${durationLabelAr} على بريدك الإلكتروني (${created.email}).`
          : `Your request (Ref: ${created.paymentReference}) was submitted successfully and is pending owner review to activate Pro (${durationLabelEn}) on ${created.email}.`,
      );
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to submit payment reference');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#F8FAFC] flex items-center gap-2.5">
            <CreditCard className="w-6 h-6 text-[#D4AF37]" />
            <span>{isAr ? 'الاشتراك في خطة Pro عبر المحفظة الإلكترونية' : t.nav.pricing}</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            {isAr
              ? 'اختر الخطة المناسبة وادفع بسهولة عبر المحفظة الإلكترونية مع تفعيل مباشر لحسابك.'
              : 'Choose your plan, pay via E-Wallet, and get Pro unlocked directly on your account email.'}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#0D131F] border border-white/10 rounded-xl">
          <button
            type="button"
            onClick={() => setCycle('monthly')}
            className={`px-3 py-1.5 text-xs rounded-lg cursor-pointer ${
              cycle === 'monthly' ? 'bg-[#D4AF37] text-[#070A0F] font-bold' : 'text-slate-400'
            }`}
          >
            {isAr ? 'شهري' : 'Monthly'}
          </button>
          <button
            type="button"
            onClick={() => setCycle('annual')}
            className={`px-3 py-1.5 text-xs rounded-lg cursor-pointer ${
              cycle === 'annual' ? 'bg-[#D4AF37] text-[#070A0F] font-bold' : 'text-slate-400'
            }`}
          >
            {isAr ? 'سنوي (خصم)' : 'Annual'}
          </button>
        </div>
      </div>

      {/* Active Pro Banner if subscribed */}
      {user && isPro && (
        <div className="p-4 rounded-2xl bg-[#10B981]/12 border border-[#10B981]/35 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Crown className="w-6 h-6 text-[#E5C158] shrink-0" />
            <div>
              <div className="text-sm font-bold text-[#F8FAFC]">
                {isAr ? 'عضوية PRO مفعّلة على حسابك' : 'Your PRO Subscription is Active'}
              </div>
              <div className="text-xs text-slate-300 mt-0.5">
                {user.email}
                {user.proExpiresAt
                  ? ` · ${isAr ? 'تنتهي في:' : 'Expires:'} ${formatTimestamp(user.proExpiresAt, language)}`
                  : user.proCycle === 'lifetime'
                    ? ` · ${isAr ? 'صلاحية دائمة' : 'Lifetime'}`
                    : ''}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/ai')}
            className="px-4 py-2 rounded-xl bg-[#D4AF37] text-[#070A0F] text-xs font-bold cursor-pointer"
          >
            {isAr ? 'استخدم أدوات Pro الآن' : 'Open Pro AI Tools'}
          </button>
        </div>
      )}

      {/* Plans Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* FREE PLAN */}
        <div className="bg-[#0D131F] border border-white/10 rounded-2xl p-6 space-y-5 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="text-xs font-semibold text-slate-400">FREE PLAN</div>
            <div className="text-3xl font-bold font-mono-num text-[#F8FAFC]">$0</div>
            <p className="text-xs text-slate-400">
              {isAr
                ? `${freeLimit} تحليلات ذكاء اصطناعي يومياً • الإشارات العامة فقط`
                : `${freeLimit} AI Analyses / day • Public signals only`}
            </p>
            <ul className="space-y-2.5 pt-2 text-sm text-slate-300">
              {(config.freeFeatures || []).map((f, i) => (
                <li key={i} className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-[#10B981] shrink-0" />
                  <span>{f}</span>
                </li>
              ))}
            </ul>
          </div>

          <button
            type="button"
            onClick={() => (user ? navigate('/dashboard') : openClerkSignIn())}
            className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#070A0F] text-sm font-semibold text-slate-200 cursor-pointer"
          >
            {user && !isPro
              ? isAr
                ? 'خطتك الحالية'
                : 'Current Plan'
              : isAr
                ? 'ابدأ مجاناً'
                : 'Get Started Free'}
          </button>
        </div>

        {/* PRO PLAN */}
        <div className="bg-[#0D131F] border border-[#D4AF37]/50 rounded-2xl p-6 space-y-5 flex flex-col justify-between shadow-lg">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#D4AF37] flex items-center gap-1.5">
                <Crown className="w-4 h-4" />
                <span>PRO PLAN</span>
              </span>
              <span className="text-[11px] px-2.5 py-0.5 rounded-lg bg-[#D4AF37]/15 text-[#E5C158] font-semibold">
                {isAr ? 'تفعيل بالمحفظة الإلكترونية' : 'E-Wallet Activation'}
              </span>
            </div>
            <div className="text-3xl font-bold font-mono-num text-[#F8FAFC]">
              ${priceDisplay}{' '}
              <span className="text-xs font-normal text-slate-400">
                / {cycle === 'monthly' ? (isAr ? 'شهر' : 'month') : isAr ? 'سنة' : 'year'}
              </span>
            </div>
            <p className="text-xs text-[#E5C158]">
              {isAr
                ? 'تحليلات ذكاء اصطناعي غير محدودة + جميع مزايا Pro'
                : 'Unlimited AI Analyses + Full Pro Privileges'}
            </p>
            <ul className="space-y-2.5 pt-2 text-sm text-slate-200">
              {(config.proFeatures || []).map((f, i) => (
                <li key={i} className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-[#D4AF37] shrink-0" />
                  <span>{f}</span>
                </li>
              ))}
            </ul>
          </div>

          <button
            type="button"
            onClick={handleOpenCheckout}
            className="w-full min-h-[44px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#070A0F] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Wallet className="w-4 h-4" />
            <span>
              {isPro
                ? isAr
                  ? 'تجديد أو إرسال دفعة محفظة إلكترونية'
                  : 'Renew via E-Wallet'
                : isAr
                  ? 'اشترك في Pro عبر المحفظة الإلكترونية'
                  : 'Subscribe to Pro via E-Wallet'}
            </span>
          </button>
        </div>
      </div>

      {/* Binance Pay QR & Payment Confirmation Section */}
      {(showCheckout || !isPro) && (
        <div
          id="binance-pay-checkout"
          className="bg-[#0D131F] border border-[#D4AF37]/35 rounded-2xl p-5 sm:p-6 space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 pb-4">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#F8FAFC] flex items-center gap-2">
                <QrCode className="w-5 h-5 text-[#D4AF37]" />
                <span>
                  {isAr
                    ? 'الدفع عبر Binance Pay وتفعيل خطة Pro'
                    : 'Binance Pay Checkout & Pro Activation'}
                </span>
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                {config.eWalletInstructions ||
                  (isAr
                    ? 'امسح رمز الاستجابة السريعة أو استخدم عنوان محفظة USDT (BEP-20) لإرسال 5 USDT، ثم أرسل تأكيد الدفع أدناه لتفعيل Pro لمدة 30 يوماً.'
                    : 'Scan the QR code or use the USDT (BEP-20) wallet address to send the plan amount, then confirm below for Pro activation.')}
              </p>
            </div>
            <div className="px-3.5 py-1.5 rounded-xl bg-[#070A0F] border border-[#D4AF37]/40 text-xs font-mono-num text-[#E5C158] font-bold">
              {priceDisplay} USDT · {cycle === 'monthly' ? (isAr ? '30 يوماً' : '30 Days') : isAr ? 'سنوي' : 'Annual'}
            </div>
          </div>

          {/* QR Code + Scan Instructions + Download + Pay ID Copy */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center bg-[#070A0F] border border-white/10 rounded-2xl p-4 sm:p-6">
            {/* Pure White Clean QR Container */}
            <div className="lg:col-span-5 flex flex-col items-center justify-center">
              <div className="bg-white p-3 sm:p-4 rounded-2xl shadow-xl border-2 border-[#D4AF37]/30 w-fit mx-auto">
                <img
                  src="/binance-pay-qr.png"
                  alt="Binance Pay QR Code"
                  className="w-52 h-52 sm:w-60 sm:h-60 object-contain block"
                />
              </div>
              <span className="mt-2.5 text-[11px] font-semibold text-[#E5C158] tracking-wide">
                Binance Pay QR · {priceDisplay} USDT
              </span>
            </div>

            {/* Instructions, Download QR, and Copyable Binance Pay ID */}
            <div className="lg:col-span-7 space-y-4">
              <div className="p-3.5 rounded-xl bg-[#D4AF37]/10 border border-[#D4AF37]/30 text-xs sm:text-sm font-semibold text-[#F8FAFC] leading-relaxed">
                {isAr
                  ? cycle === 'monthly'
                    ? 'امسح الرمز عبر تطبيق Binance Pay لدفع 5 USDT (اشتراك Pro لمدة 30 يوماً).'
                    : `امسح الرمز عبر تطبيق Binance Pay لدفع ${priceDisplay} USDT (اشتراك Pro سنوي).`
                  : cycle === 'monthly'
                    ? 'Scan the code via the Binance Pay app to pay 5 USDT (30-day Pro subscription).'
                    : `Scan the code via the Binance Pay app to pay ${priceDisplay} USDT (Annual Pro subscription).`}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <a
                  href="/binance-pay-qr.png"
                  download="MouriTrading-Binance-Pay-QR.png"
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#070A0F] text-xs font-bold inline-flex items-center gap-2 transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>{isAr ? 'تحميل رمز QR' : 'Download QR Code'}</span>
                </a>
                <span className="text-[11px] text-slate-400">
                  {isAr
                    ? 'احفظ الصورة على هاتفك وافتحها من داخل ماسح Binance Pay إذا كنت تتصفح من نفس الجهاز.'
                    : 'Save the QR image to scan directly from your phone gallery inside Binance.'}
                </span>
              </div>

              {/* Fixed Read-Only USDT (BNB Smart Chain / BEP-20) Wallet Address */}
              <div className="p-4 rounded-xl bg-[#0D131F] border border-[#D4AF37]/25 space-y-3">
                <div className="text-xs font-bold text-[#F8FAFC]">
                  {isAr
                    ? 'أو الدفع عبر عنوان المحفظة (USDT - شبكة BNB Smart Chain / BEP-20)'
                    : 'Or pay via Wallet Address (USDT - BNB Smart Chain / BEP-20)'}
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 p-2.5 rounded-xl bg-[#070A0F] border border-white/12">
                  <div
                    dir="ltr"
                    className="flex-1 text-xs font-mono-num text-[#F8FAFC] select-all break-all px-1.5 py-1"
                  >
                    {BEP20_WALLET_ADDRESS}
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyWallet}
                    className="min-h-[38px] px-4 rounded-lg bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 border border-[#D4AF37]/40 text-xs font-bold text-[#E5C158] inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{isAr ? 'نسخ العنوان' : 'Copy Address'}</span>
                  </button>
                </div>

                {copiedWallet && (
                  <div className="px-3 py-2 rounded-lg bg-[#10B981]/12 border border-[#10B981]/35 text-xs font-semibold text-[#10B981] flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{isAr ? 'تم نسخ العنوان بنجاح' : 'Address copied successfully'}</span>
                  </div>
                )}

                <div className="px-3 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/35 text-[11px] sm:text-xs font-medium text-amber-300 leading-relaxed">
                  {isAr
                    ? `تنبيه: يرجى الإرسال عبر شبكة BNB Smart Chain (BEP-20) وبعملة USDT فقط (المبلغ: ${priceDisplay} USDT) لضمان وصول الدفعة.`
                    : `Notice: Please send only USDT via the BNB Smart Chain (BEP-20) network (Amount: ${priceDisplay} USDT) to ensure delivery.`}
                </div>
              </div>
            </div>
          </div>

          {/* Payment Confirmation Form */}
          <form onSubmit={handleSubmitProof} className="space-y-4 pt-1">
            <div className="text-xs font-bold text-[#F8FAFC] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#D4AF37]" />
              <span>
                {isAr
                  ? 'نموذج تأكيد الدفع وطلب تفعيل Pro'
                  : 'Payment Confirmation & Activation Form'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-slate-300 mb-1">
                  {isAr
                    ? 'البريد الإلكتروني المسجل به في التطبيق (لتفعيل Pro لمدة 30 يوماً) *'
                    : 'Registered App Email (for 30-day Pro activation) *'}
                </label>
                <input
                  type="email"
                  required
                  dir="ltr"
                  value={payerEmail}
                  onChange={(e) => setPayerEmail(e.target.value)}
                  placeholder="trader@example.com"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#070A0F] border border-white/12 text-xs text-[#F8FAFC]"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-300 mb-1">
                  {isAr ? 'طريقة التحويل المستخدمة *' : 'Transfer Method *'}
                </label>
                <select
                  value={walletMethod}
                  onChange={(e) => setWalletMethod(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#070A0F] border border-white/12 text-xs text-[#F8FAFC]"
                >
                  <option value="Binance Pay">Binance Pay ({priceDisplay} USDT)</option>
                  <option value="USDT BEP-20 (BNB Smart Chain)">
                    USDT - BNB Smart Chain (BEP-20) ({priceDisplay} USDT)
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-slate-300 mb-1">
                  {isAr
                    ? 'رقم العملية (Order ID / TxID) أو اسم الحساب المحوِّل في Binance *'
                    : 'Binance Order ID / TxID or Sender Account Name *'}
                </label>
                <input
                  type="text"
                  required
                  dir="ltr"
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                  placeholder={isAr ? 'مثال: Order ID 324918... أو اسم حسابك في Binance' : 'e.g. Order ID / TxID or Binance Name'}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#070A0F] border border-white/12 text-xs font-mono-num text-[#F8FAFC]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                {isAr ? 'ملاحظة إضافية أو اسم المرسل (اختياري)' : 'Additional Note / Sender Name (Optional)'}
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={isAr ? 'تفاصيل إضافية تساعد في تسريع المراجعة...' : 'Any extra transfer details...'}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#070A0F] border border-white/12 text-xs text-[#F8FAFC]"
              />
            </div>

            {submitError && (
              <div className="p-3 rounded-xl bg-[#EF4444]/12 border border-[#EF4444]/35 text-xs text-[#FCA5A5]">
                {submitError}
              </div>
            )}

            {submitSuccess && (
              <div className="p-3.5 rounded-xl bg-[#10B981]/12 border border-[#10B981]/35 text-xs text-[#10B981] flex items-center gap-2 leading-relaxed">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{submitSuccess}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] disabled:opacity-50 text-[#070A0F] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {submitting
                  ? isAr
                    ? 'جاري إرسال التأكيد...'
                    : 'Submitting Confirmation...'
                  : isAr
                    ? 'تأكيد الدفع وطلب التفعيل'
                    : 'Confirm Payment & Request Activation'}
              </span>
            </button>
          </form>

          {/* Submitted Payment Requests History */}
          {myRequests.length > 0 && (
            <div className="border-t border-white/10 pt-4 space-y-2">
              <div className="text-xs font-bold text-[#F8FAFC] flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>{isAr ? 'سجل طلبات تفعيل Pro الخاصة بك' : 'Your Pro Activation Requests'}</span>
              </div>
              <div className="divide-y divide-white/8 text-xs font-mono-num">
                {myRequests.map((req) => (
                  <div key={req.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-slate-200">{req.walletMethod}</span>
                    <span className="text-slate-400" dir="ltr">
                      {req.paymentReference}
                    </span>
                    <span className="text-[#E5C158]">{req.amountUsd} USDT</span>
                    <span className="text-slate-500 text-[11px]">
                      {formatTimestamp(req.createdAt, language)}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded font-semibold ${
                        req.status === 'APPROVED'
                          ? 'bg-[#10B981]/15 text-[#10B981]'
                          : req.status === 'REJECTED'
                            ? 'bg-[#EF4444]/15 text-[#EF4444]'
                            : 'bg-[#D4AF37]/15 text-[#E5C158]'
                      }`}
                    >
                      {req.status === 'APPROVED'
                        ? isAr
                          ? 'مقبول ومفعّل'
                          : 'APPROVED'
                        : req.status === 'REJECTED'
                          ? isAr
                            ? 'مرفوض'
                            : 'REJECTED'
                          : isAr
                            ? 'قيد المراجعة'
                            : 'PENDING'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
