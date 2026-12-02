import React, { useEffect, useState } from 'react';
import { Bell, CheckCheck, Newspaper } from 'lucide-react';
import { useApp } from '../contexts/AppContext.tsx';
import { formatTimestamp } from '../lib/formatters.ts';
import {
  NEWS_NOTIFICATION_TITLE,
  prefsStorageKey,
} from '../lib/newsNotifications.ts';

export function NotificationsPage() {
  const {
    language,
    t,
    navigate,
    user,
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    newsNotificationsEnabled,
    setNewsNotificationsEnabled,
  } = useApp();
  const isAr = language === 'ar';

  const [emailAlertsEnabled, setEmailAlertsEnabled] = useState(true);
  const [priceAlertsEnabled, setPriceAlertsEnabled] = useState(true);
  const [signalNotificationsEnabled, setSignalNotificationsEnabled] = useState(true);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [browserPerm, setBrowserPerm] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') return 'unsupported';
    return Notification.permission;
  });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(prefsStorageKey(user?.uid));
      if (raw) {
        const p = JSON.parse(raw) as Record<string, boolean>;
        if (typeof p.emailAlertsEnabled === 'boolean') setEmailAlertsEnabled(p.emailAlertsEnabled);
        if (typeof p.priceAlertsEnabled === 'boolean') setPriceAlertsEnabled(p.priceAlertsEnabled);
        if (typeof p.signalNotificationsEnabled === 'boolean') {
          setSignalNotificationsEnabled(p.signalNotificationsEnabled);
        }
      }
    } catch {
      // ignore
    }
  }, [user?.uid]);

  const requestPush = async () => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
    try {
      const res = await Notification.requestPermission();
      setBrowserPerm(res);
    } catch {
      // ignore
    }
  };

  const savePrefs = async () => {
    setSavedMsg(null);
    const payload = {
      emailAlertsEnabled,
      priceAlertsEnabled,
      signalNotificationsEnabled,
      newsNotificationsEnabled,
      updatedAt: new Date().toISOString(),
    };
    try {
      localStorage.setItem(prefsStorageKey(user?.uid), JSON.stringify(payload));
    } catch {
      // ignore
    }
    setNewsNotificationsEnabled(newsNotificationsEnabled);
    setSavedMsg(isAr ? 'تم حفظ تفضيلات الإشعارات.' : 'Notification preferences saved.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-[#F8FAFC] flex items-center gap-2.5">
          <Bell className="w-6 h-6 text-[#D4AF37]" />
          <span>{t.nav.notifications}</span>
        </h1>

        <div className="flex flex-wrap items-center gap-2">
          {browserPerm === 'default' && (
            <button
              type="button"
              onClick={() => void requestPush()}
              className="min-h-[38px] px-4 rounded-xl border border-[#D4AF37]/40 bg-[#0D131F] text-xs font-semibold text-[#F2C95D] flex items-center gap-1.5 cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>{isAr ? 'تفعيل إشعارات المتصفح' : 'Enable Browser Notifications'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={markAllNotificationsRead}
            className="min-h-[38px] px-4 rounded-xl border border-white/12 bg-[#0D131F] text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <CheckCheck className="w-4 h-4 text-[#10B981]" />
            <span>{isAr ? 'تحديد الكل كمقروء' : 'Mark All Read'}</span>
          </button>
        </div>
      </div>

      {/* Preferences */}
      <div className="bg-[#0D131F] border border-white/10 rounded-xl p-5 space-y-4">
        <h2 className="text-sm font-bold text-[#F8FAFC]">
          {isAr ? 'تفضيلات الإشعارات' : 'Notification Preferences'}
        </h2>
        <div className="flex flex-wrap gap-6 text-xs text-slate-300">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={newsNotificationsEnabled}
              onChange={(e) => setNewsNotificationsEnabled(e.target.checked)}
              className="accent-[#D4AF37]"
            />
            <span>
              {isAr
                ? `إشعارات الأخبار المهمة (${NEWS_NOTIFICATION_TITLE})`
                : `Market News Alerts (${NEWS_NOTIFICATION_TITLE})`}
            </span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={priceAlertsEnabled}
              onChange={(e) => setPriceAlertsEnabled(e.target.checked)}
              className="accent-[#D4AF37]"
            />
            <span>{isAr ? 'تنبيهات الأسعار داخل التطبيق' : 'In-App Price Alerts'}</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={signalNotificationsEnabled}
              onChange={(e) => setSignalNotificationsEnabled(e.target.checked)}
              className="accent-[#D4AF37]"
            />
            <span>{isAr ? 'تحديثات الإشارات' : 'Signal Updates'}</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={emailAlertsEnabled}
              onChange={(e) => setEmailAlertsEnabled(e.target.checked)}
              className="accent-[#D4AF37]"
            />
            <span>{isAr ? 'إشعارات البريد الإلكتروني' : 'Email Notifications'}</span>
          </label>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void savePrefs()}
            className="px-4 py-2 rounded-lg bg-[#D4AF37] text-[#070A0F] text-xs font-bold cursor-pointer"
          >
            {t.common.save}
          </button>
          {savedMsg && <span className="text-xs text-[#10B981]">{savedMsg}</span>}
        </div>
      </div>

      {/* Feed */}
      <div className="bg-[#0D131F] border border-white/10 rounded-xl divide-y divide-white/8">
        {notifications.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            {isAr
              ? 'لا توجد إشعارات حالياً. ستصلك إشعارات "News · أبرز تطورات السوق" تلقائياً عند توفر أخبار مهمة.'
              : 'No notifications yet. "News · أبرز تطورات السوق" alerts arrive automatically as market headlines update.'}
          </div>
        ) : (
          notifications.map((n) => {
            const isNews = n.type === 'MARKET_NEWS';
            return (
              <div
                key={n.id}
                onClick={() => {
                  if (!n.read) markNotificationRead(n.id);
                  if (n.targetPath) navigate(n.targetPath);
                }}
                className={`p-4 flex items-start justify-between gap-4 transition-colors cursor-pointer hover:bg-white/[0.03] ${
                  n.read ? 'opacity-70' : 'bg-white/[0.02]'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  {isNews && (
                    <div className="w-9 h-9 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center shrink-0 mt-0.5">
                      <Newspaper className="w-4 h-4 text-[#F2C95D]" />
                    </div>
                  )}
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-sm font-bold ${
                          isNews ? 'text-[#F2C95D]' : 'text-[#F8FAFC]'
                        }`}
                      >
                        {n.title}
                      </span>
                      {n.importance === 'HIGH' && (
                        <span className="px-2 py-0.5 rounded bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[10px] font-bold text-[#F2C95D]">
                          {isAr ? 'مهم' : 'High Impact'}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-300 leading-relaxed">{n.message}</div>
                  </div>
                </div>
                <div className="text-end shrink-0">
                  <div className="text-[11px] font-mono-num text-slate-500">
                    {formatTimestamp(n.createdAt, language)}
                  </div>
                  {!n.read && (
                    <span className="text-[10px] font-semibold text-[#D4AF37]">
                      {isAr ? 'جديد' : 'Unread'}
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
