import React from 'react';
import { SignIn, UserButton, UserProfile, useClerk, useUser } from '../lib/safeClerk.tsx';
import {
  Bell,
  Briefcase,
  Calculator,
  CheckCircle2,
  CreditCard,
  Crown,
  LogOut,
  ShieldCheck,
  Signal,
  Star,
  User,
  Users,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext.tsx';
import { isAdminClerkUser } from '../lib/adminAuth.ts';
import { formatTimestamp } from '../lib/formatters.ts';
import { CLERK_DARK_APPEARANCE } from './AuthPages.tsx';
import { AdminQuickHub } from '../components/AdminQuickHub.tsx';
import { PWAProfileInstallCard } from '../components/PWAInstallPrompt.tsx';

function ClerkAdminConsoleButton() {
  const { user, isLoaded, isSignedIn } = useUser();
  const { language, navigate } = useApp();
  const isAr = language === 'ar';

  if (!isLoaded || !isAdminClerkUser(user, isSignedIn)) {
    return null;
  }

  return (
    <div className="bg-[#0D131F] border border-[#D4AF37]/35 rounded-2xl p-4 space-y-3">
      <div className="text-xs font-bold text-[#E5C158] flex items-center gap-2">
        <ShieldCheck className="w-4 h-4" />
        <span>{isAr ? 'أدوات المشرف (Admin Controls)' : 'Administrator Controls'}</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => navigate('/admin/signals')}
          className="p-3 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 hover:bg-[#D4AF37]/25 text-xs font-bold text-[#E5C158] flex items-center justify-center gap-2 cursor-pointer"
        >
          <Signal className="w-4 h-4" />
          <span>{isAr ? 'لوحة تحكم الإشارات' : 'Signals Control Panel'}</span>
        </button>

        <button
          type="button"
          onClick={() => navigate('/admin/users')}
          className="p-3 rounded-xl bg-[#10B981]/12 border border-[#10B981]/35 hover:bg-[#10B981]/20 text-xs font-bold text-[#10B981] flex items-center justify-center gap-2 cursor-pointer"
        >
          <Users className="w-4 h-4" />
          <span>{isAr ? 'تفعيل خطط Pro للمستخدمين' : 'Activate Pro Users'}</span>
        </button>

        <button
          type="button"
          onClick={() => navigate('/admin')}
          className="p-3 rounded-xl bg-white/8 border border-white/15 hover:bg-white/15 text-xs font-bold text-slate-200 flex items-center justify-center gap-2 cursor-pointer"
        >
          <ShieldCheck className="w-4 h-4 text-[#D4AF37]" />
          <span>{isAr ? 'لوحة الإدارة الشاملة' : 'Admin Dashboard'}</span>
        </button>
      </div>
    </div>
  );
}

export function ProfilePage() {
  const { language, t, navigate, logout, user: appUser, isPro } = useApp();
  const { isLoaded, isSignedIn, user } = useUser();
  const clerk = useClerk();
  const isAr = language === 'ar';

  const handleOpenSignIn = () => {
    try {
      clerk.openSignIn({ fallbackRedirectUrl: '/profile' });
    } catch (err) {
      console.error('[Clerk openSignIn error]', err);
    }
  };

  const handleSignOut = async () => {
    try {
      await clerk.signOut();
      await logout();
    } catch (err) {
      console.error('[Clerk signOut error]', err);
    }
  };

  const displayName = user?.fullName || user?.firstName || '';
  const email = user?.primaryEmailAddress?.emailAddress || '';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-[#F8FAFC] flex items-center gap-2.5">
          <User className="w-6 h-6 text-[#D4AF37]" />
          <span>{t.nav.profile}</span>
        </h1>
        {isSignedIn && user && (
          <div className="flex items-center gap-3">
            <UserButton />
            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-[40px] px-4 rounded-xl border border-white/12 bg-[#0D131F] text-xs text-slate-300 hover:text-white flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>{t.nav.logout}</span>
            </button>
          </div>
        )}
      </div>

      {!isLoaded ? (
        <div className="bg-[#0D131F] border border-white/10 rounded-xl p-6 text-sm text-slate-400">
          {t.common.loading}
        </div>
      ) : !(isSignedIn && user) ? (
        <div className="space-y-5">
          <div className="bg-[#0D131F] border border-white/10 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <p className="text-sm text-slate-300">{t.common.signInRequired}</p>
            <button
              type="button"
              onClick={handleOpenSignIn}
              className="px-4 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#070A0F] text-xs font-bold cursor-pointer"
            >
              {t.nav.login}
            </button>
          </div>

          <div className="flex justify-center" dir="ltr">
            <SignIn
              routing="hash"
              signUpUrl="/register"
              fallbackRedirectUrl="/profile"
              appearance={CLERK_DARK_APPEARANCE}
            />
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Official Clerk User Info Card */}
          <div className="bg-[#0D131F] border border-white/10 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              {user.imageUrl ? (
                <img
                  src={user.imageUrl}
                  alt={displayName || email || 'User'}
                  className="w-14 h-14 rounded-full border-2 border-[#D4AF37]/50 object-cover shrink-0"
                />
              ) : (
                <div className="w-14 h-14 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] font-bold text-lg shrink-0">
                  {(displayName || email || 'M').slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-bold text-[#F8FAFC] truncate">
                    {displayName || (isAr ? 'مستخدم MouriTrading' : 'MouriTrading User')}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-extrabold tracking-wide ${
                      isPro
                        ? 'bg-gradient-to-r from-[#D4AF37] to-[#E5C158] text-[#070A0F] shadow-sm shadow-[#D4AF37]/25'
                        : 'bg-white/8 border border-white/12 text-slate-300'
                    }`}
                  >
                    {isPro && <Crown className="w-3.5 h-3.5" />}
                    <span>{isPro ? (isAr ? 'عضو PRO' : 'PRO MEMBER') : 'FREE'}</span>
                  </span>
                </div>
                {email && (
                  <div className="text-xs font-mono-num text-slate-400 truncate" dir="ltr">
                    {email}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <UserButton />
              <button
                type="button"
                onClick={handleSignOut}
                className="min-h-[40px] px-4 rounded-xl bg-[#EF4444]/12 border border-[#EF4444]/30 hover:bg-[#EF4444]/20 text-xs font-bold text-[#FCA5A5] flex items-center gap-2 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{t.nav.logout}</span>
              </button>
            </div>
          </div>

          {/* Pro Subscription Status Card */}
          <div
            className={`rounded-2xl p-5 border flex flex-wrap items-center justify-between gap-4 ${
              isPro
                ? 'bg-gradient-to-br from-[#D4AF37]/12 via-[#10B981]/8 to-[#0D131F] border-[#D4AF37]/45'
                : 'bg-[#0D131F] border-white/10'
            }`}
          >
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                {isPro ? (
                  <Crown className="w-5 h-5 text-[#E5C158]" />
                ) : (
                  <Crown className="w-5 h-5 text-slate-400" />
                )}
                <h2 className="text-sm font-bold text-[#F8FAFC]">
                  {isPro
                    ? isAr
                      ? 'عضو PRO — الاشتراك مفعّل'
                      : 'PRO Member — Subscription Active'
                    : isAr
                      ? 'الخطة الحالية: المجانية (Free)'
                      : 'Current Plan: Free Tier'}
                </h2>
                {isPro && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#10B981]/15 border border-[#10B981]/35 text-[11px] font-bold text-[#10B981]">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>{isAr ? 'حالة الاشتراك: نشط' : 'Status: Active'}</span>
                  </span>
                )}
              </div>

              {isPro ? (
                <div className="space-y-1 text-xs text-slate-300">
                  <p>
                    {isAr
                      ? 'المزايا المفتوحة: تحليلات ذكاء اصطناعي غير محدودة، مناطق الدعم والمقاومة ونسبة العائد للمخاطرة، جميع إشارات Pro والتنبيهات الصوتية لـ TP و SL.'
                      : 'Unlocked: Unlimited AI analyses, Support/Resistance & Risk/Reward details, all Pro Signals, and TP/SL sound alerts.'}
                  </p>
                  <div className="text-[11px] font-mono-num text-[#E5C158]">
                    {isAdminClerkUser(user, isSignedIn)
                      ? isAr
                        ? 'صلاحية المشرف الكاملة (Admin Auto-Pro)'
                        : 'Full Administrator Pro Access'
                      : appUser?.proExpiresAt
                        ? `${isAr ? 'تاريخ انتهاء الاشتراك:' : 'Subscription Expires:'} ${formatTimestamp(appUser.proExpiresAt, language)}`
                        : appUser?.proCycle === 'lifetime'
                          ? isAr
                            ? 'مدة الاشتراك: صلاحية دائمة'
                            : 'Plan Duration: Lifetime'
                          : isAr
                            ? 'حالة الاشتراك: مفعّل عبر الإدارة'
                            : 'Subscription Status: Activated by Admin'}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  {isAr
                    ? 'اشترك في خطة Pro عبر المحفظة الإلكترونية (5$ شهرياً) لفتح جميع إشارات Pro وتحليلات الذكاء الاصطناعي غير المحدودة.'
                    : 'Upgrade to Pro via E-Wallet ($5/mo) for unlimited AI analyses and full Pro Signals.'}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => navigate(isPro ? '/signals' : '/pricing')}
              className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                isPro
                  ? 'bg-[#D4AF37] text-[#070A0F] hover:bg-[#E5C158]'
                  : 'bg-[#D4AF37] text-[#070A0F] hover:bg-[#E5C158]'
              }`}
            >
              {isPro
                ? isAr
                  ? 'فتح إشارات Pro'
                  : 'Open Pro Signals'
                : isAr
                  ? 'الترقية إلى Pro عبر المحفظة'
                  : 'Upgrade to Pro'}
            </button>
          </div>

          <ClerkAdminConsoleButton />

          {isLoaded && isAdminClerkUser(user, isSignedIn) && (
            <AdminQuickHub initialTab="ALL" />
          )}

          <div className="bg-[#0D131F] border border-white/10 rounded-2xl p-4 sm:p-6 space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-[#F8FAFC]">
                {isAr ? 'إدارة الحساب عبر Clerk' : 'Clerk Account & Active Sessions'}
              </h2>
              <p className="text-xs text-slate-400">
                {isAr
                  ? 'يمكنك تعديل بياناتك، الصورة الشخصية، وإدارة الجلسات مباشرة عبر مكون Clerk الرسمي.'
                  : 'Manage your profile details, avatar, and active Clerk sessions below.'}
              </p>
            </div>
            <div className="overflow-x-auto" dir="ltr">
              <UserProfile routing="hash" appearance={CLERK_DARK_APPEARANCE} />
            </div>
          </div>
        </div>
      )}

      {/* Quick Tools Navigation Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {[
          { path: '/portfolio', label: t.nav.portfolio, icon: Briefcase },
          { path: '/calculator', label: t.nav.calculator, icon: Calculator },
          { path: '/watchlist', label: t.nav.watchlist, icon: Star },
          { path: '/alerts', label: t.nav.alerts, icon: Bell },
          { path: '/pricing', label: t.nav.pricing, icon: CreditCard },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.path}
              onClick={() => navigate(item.path)}
              className="p-4 rounded-xl bg-[#0D131F] border border-white/10 hover:border-[#D4AF37]/40 text-start flex items-center gap-3 cursor-pointer"
            >
              <Icon className="w-4 h-4 text-[#D4AF37] shrink-0" />
              <span className="text-xs font-semibold text-slate-200">{item.label}</span>
            </button>
          );
        })}
      </div>

      <PWAProfileInstallCard />
    </div>
  );
}
