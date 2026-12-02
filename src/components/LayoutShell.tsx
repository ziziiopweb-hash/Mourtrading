import React, { useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  Bot,
  Briefcase,
  Calculator,
  CandlestickChart,
  CreditCard,
  Globe,
  GraduationCap,
  Home,
  LayoutDashboard,
  LayoutGrid,
  LineChart,
  LogOut,
  Menu,
  Newspaper,
  ScanLine,
  ShieldCheck,
  Signal,
  Star,
  User,
  Users,
  X,
} from 'lucide-react';
import { Show, UserButton, useUser } from '../lib/safeClerk.tsx';
import { useApp } from '../contexts/AppContext.tsx';
import { isAdminClerkUser } from '../lib/adminAuth.ts';
import { fetchAdminProSubscribers, subscribeToProRealtime } from '../lib/proService.ts';
import { MourLogo } from './Logo.tsx';
import { OfflineIndicator, PWAInstallBanner } from './PWAInstallPrompt.tsx';

export function LayoutShell({ children }: { children: React.ReactNode }) {
  const {
    language,
    setLanguage,
    t,
    route,
    navigate,
    user,
    isPro,
    clerkActive,
    openClerkSignIn,
    logout,
    wsConnected,
    unreadCount,
    announcement,
    activeNewsToast,
    dismissNewsToast,
    markNotificationRead,
  } = useApp();
  const { isLoaded, isSignedIn, user: clerkUser } = useUser();
  const hasAdminMetadata = Boolean(
    isLoaded && isAdminClerkUser(clerkUser, isSignedIn),
  );

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [pendingProCount, setPendingProCount] = useState(0);
  const currentPath = route.split('?')[0];

  useEffect(() => {
    if (!hasAdminMetadata) {
      setPendingProCount(0);
      return;
    }
    let active = true;
    const refreshCount = () => {
      fetchAdminProSubscribers()
        .then((res) => {
          if (!active) return;
          setPendingProCount((res.requests || []).filter((r) => r.status === 'PENDING').length);
        })
        .catch(() => {});
    };
    refreshCount();
    const unsub = subscribeToProRealtime(refreshCount);
    return () => {
      active = false;
      unsub();
    };
  }, [hasAdminMetadata, currentPath]);

  interface NavItem {
    path: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }

  const navGroups: Array<{ items: NavItem[] }> = [
    {
      items: [
        { path: '/', label: t.nav.home, icon: Home },
        { path: '/dashboard', label: t.nav.dashboard, icon: LayoutDashboard },
        { path: '/markets', label: t.nav.markets, icon: Activity },
        { path: '/charts', label: t.nav.charts, icon: CandlestickChart },
        { path: '/ai/vision', label: t.nav.vision, icon: ScanLine },
        { path: '/ai', label: t.nav.ai, icon: Bot },
        { path: '/signals', label: t.nav.signals, icon: Signal },
        { path: '/news', label: t.nav.news, icon: Newspaper },
        { path: '/learn', label: t.nav.learn, icon: GraduationCap },
      ],
    },
    {
      items: [
        { path: '/watchlist', label: t.nav.watchlist, icon: Star },
        { path: '/portfolio', label: t.nav.portfolio, icon: Briefcase },
        { path: '/calculator', label: t.nav.calculator, icon: Calculator },
        { path: '/alerts', label: t.nav.alerts, icon: LineChart },
        { path: '/notifications', label: t.nav.notifications, icon: Bell, badge: unreadCount },
        { path: '/pricing', label: t.nav.pricing, icon: CreditCard },
      ],
    },
    {
      items: [
        { path: '/profile', label: t.nav.profile, icon: User },
        ...(hasAdminMetadata
          ? [
              { path: '/admin/signals', label: t.nav.adminSignals, icon: Signal },
              { path: '/admin/users', label: t.nav.adminUsers, icon: Users },
              { path: '/admin', label: t.nav.admin, icon: ShieldCheck, badge: pendingProCount },
            ]
          : []),
      ],
    },
  ];

  // Exact 4-tab mobile bottom bar matching screenshot: الرئيسية | المفضلة | الأخبار | المزيد
  const mobileTabs = [
    { path: '/', label: t.nav.home, icon: Home },
    { path: '/watchlist', label: t.nav.watchlist, icon: Star },
    { path: '/news', label: t.nav.news, icon: Newspaper },
  ];

  const primaryPaths = new Set(['/', '/watchlist', '/news']);
  const isMoreActive = !primaryPaths.has(currentPath) || moreSheetOpen;

  const go = (path: string) => {
    setMobileMenuOpen(false);
    setMoreSheetOpen(false);
    navigate(path);
  };

  return (
    <div className="min-h-screen bg-[#060A13] text-[#F1F5F9] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-[#080E1A] border-e border-white/8 sticky top-0 h-screen">
        <div className="px-5 h-16 flex items-center justify-between border-b border-white/8">
          <button onClick={() => go('/')} className="cursor-pointer focus:outline-none text-start">
            <MourLogo showSubtitle />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-5">
          {navGroups.map((group, gi) => (
            <div key={gi} className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = currentPath === item.path;
                return (
                  <button
                    key={item.path}
                    onClick={() => go(item.path)}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-[#D4AF37]/12 text-[#F2C95D] border border-[#D4AF37]/30'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-white/5 border border-transparent'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <span className="font-mono-num text-xs font-semibold text-[#F2C95D]">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
              {gi < navGroups.length - 1 && <div className="border-t border-white/6 my-2" />}
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-white/8 text-xs text-slate-500 flex items-center justify-between gap-2">
          <button onClick={() => go('/privacy')} className="hover:text-slate-300 cursor-pointer">
            {t.nav.privacy}
          </button>
          <span aria-hidden="true">·</span>
          <button onClick={() => go('/terms')} className="hover:text-slate-300 cursor-pointer">
            {t.nav.terms}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-0">
        {/* Top Header */}
        <header className="sticky top-0 z-30 h-16 bg-[#060B15]/92 backdrop-blur-md border-b border-white/8 px-4 lg:px-6 flex items-center justify-between gap-3">
          {/* Mobile Start: Logo + Subtitle | Desktop Start: Live Connection Indicator */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="lg:hidden shrink-0">
              <button onClick={() => go('/')} className="cursor-pointer flex items-center text-start">
                <MourLogo showSubtitle />
              </button>
            </div>
            <div className="hidden lg:flex items-center gap-2 text-xs text-slate-400">
              <span
                className={`w-2 h-2 rounded-full ${wsConnected ? 'bg-[#10B981]' : 'bg-[#D4AF37]'}`}
                aria-hidden="true"
              />
              <span>{wsConnected ? t.status.liveWs : t.status.reconnecting}</span>
              <span aria-hidden="true">·</span>
              <span>{t.status.binanceSource}</span>
            </div>
          </div>

          {/* Mobile End: Bell + Hamburger Menu (exact screenshot match) */}
          <div className="flex lg:hidden items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => go('/notifications')}
              className="relative min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-slate-100 hover:bg-white/5 cursor-pointer"
              aria-label={t.nav.notifications}
            >
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 end-1.5 px-1 min-w-[16px] h-4 rounded-full bg-[#D4AF37] text-[#070A0F] text-[10px] font-mono-num font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-slate-100 hover:bg-white/5 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-6 h-6" />
            </button>
          </div>

          {/* Desktop End: Language, Notifications, Clerk Auth */}
          <div className="hidden lg:flex items-center gap-3 shrink-0">
            <button
              onClick={() => setLanguage(language === 'ar' ? 'en' : 'ar')}
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-white/10 bg-[#0D131F] text-xs font-medium text-slate-200 hover:border-[#D4AF37]/40 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>{language === 'ar' ? 'EN' : 'العربية'}</span>
            </button>

            <button
              onClick={() => go('/notifications')}
              className="relative min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-white/10 bg-[#0D131F] text-slate-300 hover:text-[#E5C158] cursor-pointer shrink-0"
              aria-label={t.nav.notifications}
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -end-1 px-1 min-w-[16px] h-4 rounded-full bg-[#D4AF37] text-[#070A0F] text-[10px] font-mono-num font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            {user ? (
              <>
                {clerkActive && (
                  <Show when="signed-in">
                    <div className="flex items-center shrink-0">
                      <UserButton
                        appearance={{
                          elements: {
                            avatarBox: 'w-9 h-9 border border-[#D4AF37]/40',
                          },
                        }}
                      />
                    </div>
                  </Show>
                )}
                <button
                  onClick={logout}
                  aria-label={t.nav.logout}
                  className="inline-flex min-h-[38px] px-3 py-1.5 rounded-lg border border-white/10 bg-[#0D131F] text-xs font-medium text-slate-300 hover:text-white items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{t.nav.logout}</span>
                </button>
              </>
            ) : (
              <button
                onClick={() => openClerkSignIn()}
                className="min-h-[38px] px-4 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#E5C158] text-[#070A0F] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                {t.nav.login}
              </button>
            )}
          </div>
        </header>

        {/* Smart Dismissible PWA Install Banner */}
        <PWAInstallBanner />

        {/* Optional Announcement */}
        {announcement && (
          <div className="bg-[#0D131F] border-b border-[#D4AF37]/25 px-4 lg:px-6 py-2 text-xs text-[#E5C158] text-center">
            {announcement}
          </div>
        )}

        {/* Page Viewport */}
        <main className="flex-1 w-full max-w-[1400px] mx-auto px-4 lg:px-8 py-4 sm:py-6">
          {children}
        </main>
        <OfflineIndicator />

        {/* Live 'News · أبرز تطورات السوق' Toast Banner */}
        {activeNewsToast && (
          <div
            role="status"
            aria-live="polite"
            className="fixed top-20 end-4 z-50 w-[calc(100vw-2rem)] max-w-sm rounded-2xl bg-[#0B1324]/95 backdrop-blur-md border border-[#D4AF37]/55 shadow-[0_14px_38px_rgba(0,0,0,0.75)] p-3.5 space-y-2"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center shrink-0">
                  <Newspaper className="w-4 h-4 text-[#F2C95D]" />
                </div>
                <span className="text-xs font-extrabold text-[#F2C95D] truncate">
                  {activeNewsToast.title}
                </span>
              </div>
              <button
                type="button"
                onClick={dismissNewsToast}
                className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer shrink-0"
                aria-label={language === 'ar' ? 'إغلاق الإشعار' : 'Dismiss alert'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-200 leading-relaxed line-clamp-3">
              {activeNewsToast.message}
            </p>
            <div className="flex items-center justify-end gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  markNotificationRead(activeNewsToast.id);
                  const dest = activeNewsToast.targetPath || '/news';
                  dismissNewsToast();
                  go(dest);
                }}
                className="px-3 py-1.5 rounded-lg mour-gold-btn text-[#070A0F] text-[11px] font-bold cursor-pointer"
              >
                {language === 'ar' ? 'عرض تطورات السوق' : 'Open Market News'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Mobile Slide-out Drawer (Full Access to Account, Language, Pro, & All Pages) */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-76 max-w-[85vw] bg-[#080E1B] border-e border-white/12 h-full flex flex-col">
            <div className="px-4 h-16 flex items-center justify-between border-b border-white/10">
              <MourLogo showSubtitle />
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
                aria-label="Close menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Auth + Language Header inside Drawer */}
            <div className="p-3.5 border-b border-white/10 space-y-2.5 bg-[#0B1222]">
              {user ? (
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {clerkActive && (
                      <Show when="signed-in">
                        <UserButton
                          appearance={{
                            elements: {
                              avatarBox: 'w-9 h-9 border border-[#D4AF37]/40',
                            },
                          }}
                        />
                      </Show>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#F8FAFC] truncate">
                        {user.displayName || user.email}
                      </div>
                      <div className="text-[11px] font-semibold text-[#EAB949]">
                        {isPro ? 'PRO Member' : language === 'ar' ? 'الحساب المجاني' : 'Free Plan'}
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => setLanguage(language === 'ar' ? 'en' : 'ar')}
                    className="min-h-[34px] px-2.5 rounded-lg border border-white/12 bg-[#070B14] text-xs font-semibold text-slate-200 inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Globe className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>{language === 'ar' ? 'EN' : 'العربية'}</span>
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      setMobileMenuOpen(false);
                      openClerkSignIn();
                    }}
                    className="flex-1 min-h-[40px] rounded-xl mour-gold-btn text-[#070A0F] text-xs font-bold cursor-pointer"
                  >
                    {t.nav.login}
                  </button>
                  <button
                    onClick={() => setLanguage(language === 'ar' ? 'en' : 'ar')}
                    className="min-h-[40px] px-3 rounded-xl border border-white/12 bg-[#070B14] text-xs font-semibold text-slate-200 inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Globe className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>{language === 'ar' ? 'EN' : 'العربية'}</span>
                  </button>
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-1">
              {navGroups.flatMap((g) => g.items).map((item) => {
                const Icon = item.icon;
                const active = currentPath === item.path;
                return (
                  <button
                    key={item.path}
                    onClick={() => go(item.path)}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-sm font-medium cursor-pointer ${
                      active ? 'bg-[#D4AF37]/15 text-[#F2C95D]' : 'text-slate-300 hover:bg-white/5'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <span className="font-mono-num text-xs font-bold text-[#F2C95D]">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}

              <div className="pt-3 mt-2 border-t border-white/10 space-y-1">
                {user && (
                  <button
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void logout();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-semibold text-[#FCA5A5] hover:bg-white/5 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4 shrink-0" />
                    <span>{t.nav.logout}</span>
                  </button>
                )}
                <button
                  onClick={() => go('/privacy')}
                  className="w-full text-start px-3 py-2.5 text-xs text-slate-400 cursor-pointer"
                >
                  {t.nav.privacy}
                </button>
                <button
                  onClick={() => go('/terms')}
                  className="w-full text-start px-3 py-2.5 text-xs text-slate-400 cursor-pointer"
                >
                  {t.nav.terms}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile More / All Features Bottom Sheet */}
      {moreSheetOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setMoreSheetOpen(false)}
          />
          <div className="relative z-10 bg-[#080E1B] border-t border-[#D4AF37]/25 rounded-t-2xl p-4 pb-6 space-y-4 max-h-[84vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2 text-sm font-bold text-[#F8FAFC]">
                <LayoutGrid className="w-4 h-4 text-[#EAB949]" />
                <span>{language === 'ar' ? 'جميع الأدوات والحساب' : 'All Tools & Account'}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setLanguage(language === 'ar' ? 'en' : 'ar')}
                  className="min-h-[34px] px-2.5 rounded-lg border border-white/12 bg-[#0D131F] text-xs font-semibold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Globe className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>{language === 'ar' ? 'EN' : 'العربية'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMoreSheetOpen(false)}
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white cursor-pointer"
                  aria-label="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {!user && (
              <button
                type="button"
                onClick={() => {
                  setMoreSheetOpen(false);
                  openClerkSignIn();
                }}
                className="w-full min-h-[44px] rounded-xl mour-gold-btn text-[#070A0F] text-xs font-extrabold cursor-pointer"
              >
                {t.nav.login}
              </button>
            )}

            <div className="grid grid-cols-2 gap-2">
              {[
                { path: '/ai/vision', label: t.nav.vision, icon: ScanLine },
                { path: '/ai', label: t.nav.ai, icon: Bot },
                { path: '/markets', label: t.nav.markets, icon: Activity },
                { path: '/signals', label: t.nav.signals, icon: Signal },
                { path: '/charts', label: t.nav.charts, icon: CandlestickChart },
                { path: '/dashboard', label: t.nav.dashboard, icon: LayoutDashboard },
                { path: '/learn', label: t.nav.learn, icon: GraduationCap },
                { path: '/pricing', label: t.nav.pricing, icon: CreditCard },
                { path: '/portfolio', label: t.nav.portfolio, icon: Briefcase },
                { path: '/calculator', label: t.nav.calculator, icon: Calculator },
                { path: '/alerts', label: t.nav.alerts, icon: LineChart },
                { path: '/profile', label: t.nav.profile, icon: User },
                { path: '/notifications', label: t.nav.notifications, icon: Bell, badge: unreadCount },
                ...(hasAdminMetadata
                  ? [{ path: '/admin', label: t.nav.admin, icon: ShieldCheck, badge: pendingProCount }]
                  : []),
              ].map((item) => {
                const Icon = item.icon;
                const active = currentPath === item.path;
                return (
                  <button
                    key={item.path}
                    type="button"
                    onClick={() => go(item.path)}
                    className={`min-h-[44px] px-3 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer ${
                      active
                        ? 'bg-[#D4AF37]/15 border-[#D4AF37]/40 text-[#F2C95D]'
                        : 'bg-[#0D131F] border-white/10 text-slate-200'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Icon className="w-4 h-4 shrink-0 text-[#EAB949]" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <span className="font-mono-num text-[11px] font-bold text-[#F2C95D]">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Fixed 4-Tab Bottom Navigation: الرئيسية | المفضلة | الأخبار | المزيد */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#070C17]/95 backdrop-blur-md border-t border-white/10 grid grid-cols-4 divide-x divide-white/8 rtl:divide-x-reverse h-[62px]"
        aria-label="Mobile Navigation"
      >
        {mobileTabs.map((tab) => {
          const Icon = tab.icon;
          const active = currentPath === tab.path && !moreSheetOpen;
          return (
            <button
              key={tab.path}
              type="button"
              onClick={() => go(tab.path)}
              className={`relative min-h-[44px] flex flex-col items-center justify-center gap-1 px-1 transition-colors cursor-pointer ${
                active
                  ? 'text-[#F2C95D] bg-[radial-gradient(circle_at_bottom,rgba(234,185,73,0.16),transparent_70%)]'
                  : 'text-slate-300/80 hover:text-white'
              }`}
            >
              <Icon className="w-5 h-5 shrink-0" />
              <span className="text-[11px] font-semibold truncate max-w-full leading-tight">
                {tab.label}
              </span>
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 inset-x-4 h-[2px] rounded-full bg-gradient-to-r from-transparent via-[#F2C95D] to-transparent shadow-[0_0_10px_#F2C95D]"
                />
              )}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setMoreSheetOpen((v) => !v)}
          className={`relative min-h-[44px] flex flex-col items-center justify-center gap-1 px-1 transition-colors cursor-pointer ${
            isMoreActive
              ? 'text-[#F2C95D] bg-[radial-gradient(circle_at_bottom,rgba(234,185,73,0.16),transparent_70%)]'
              : 'text-slate-300/80 hover:text-white'
          }`}
        >
          <LayoutGrid className="w-5 h-5 shrink-0" />
          <span className="text-[11px] font-semibold truncate max-w-full leading-tight">
            {language === 'ar' ? 'المزيد' : 'More'}
          </span>
          {isMoreActive && (
            <span
              aria-hidden="true"
              className="absolute bottom-0 inset-x-4 h-[2px] rounded-full bg-gradient-to-r from-transparent via-[#F2C95D] to-transparent shadow-[0_0_10px_#F2C95D]"
            />
          )}
        </button>
      </nav>
    </div>
  );
}
