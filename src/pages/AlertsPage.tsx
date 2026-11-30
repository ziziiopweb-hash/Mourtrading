import React, { useEffect, useState } from 'react';
import { BellPlus, Trash2 } from 'lucide-react';
import { useApp } from '../contexts/AppContext.tsx';
import {
  ALERTS_UPDATED_EVENT,
  createLocalAlert,
  deleteLocalAlert,
  evaluateAlertsAgainstTickers,
  readLocalAlerts,
  resolveAlertsScopeUid,
} from '../lib/alertsStorage.ts';
import { formatPrice, formatTimestamp } from '../lib/formatters.ts';
import type { PriceAlert } from '../types/trading.ts';

export function AlertsPage() {
  const { language, t, user, tickers, tickerMap, route } = useApp();
  const isAr = language === 'ar';
  const scopeUid = resolveAlertsScopeUid(user?.uid);

  const querySymbol = new URLSearchParams(route.split('?')[1] || '').get('symbol')?.toUpperCase() || '';
  const initialSymbol = querySymbol || 'BTCUSDT';

  const [alerts, setAlerts] = useState<PriceAlert[]>(() => readLocalAlerts(user?.uid));
  const [symbol, setSymbol] = useState(initialSymbol);
  const [condition, setCondition] = useState<PriceAlert['condition']>('ABOVE');
  const [targetPrice, setTargetPrice] = useState('');
  const [targetPriceUpper, setTargetPriceUpper] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (querySymbol) {
      setSymbol(querySymbol);
    }
  }, [querySymbol]);

  useEffect(() => {
    setAlerts(readLocalAlerts(user?.uid));
    if (typeof window === 'undefined') return;

    const syncAlerts = () => {
      setAlerts(readLocalAlerts(user?.uid));
    };

    const handleStorage = (event: StorageEvent) => {
      if (!event.key || event.key.endsWith(`:${scopeUid}`)) {
        syncAlerts();
      }
    };

    window.addEventListener(ALERTS_UPDATED_EVENT, syncAlerts);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(ALERTS_UPDATED_EVENT, syncAlerts);
      window.removeEventListener('storage', handleStorage);
    };
  }, [user?.uid, scopeUid]);

  // Client-side live trigger evaluation for locally persisted alerts
  useEffect(() => {
    if (alerts.length === 0 || tickerMap.size === 0) return;
    const result = evaluateAlertsAgainstTickers(user?.uid, alerts, tickerMap);
    if (result.changed) {
      setAlerts(result.alerts);
    }
  }, [user?.uid, alerts, tickerMap]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const numTarget = Number(targetPrice);
    const numUpper = condition === 'ENTRY_ZONE' && targetPriceUpper ? Number(targetPriceUpper) : undefined;

    setLoading(true);
    try {
      const result = createLocalAlert({
        uid: user?.uid,
        symbol,
        condition,
        targetPrice: numTarget,
        targetPriceUpper: numUpper,
      });

      if (result.error === 'INVALID_INPUT') {
        setError(isAr ? 'يرجى إدخال رمز العملة والسعر المستهدف بشكل صحيح.' : 'Please enter a valid pair and target price.');
        return;
      }
      if (result.error === 'DUPLICATE') {
        setError(
          isAr
            ? 'يوجد تنبيه نشط مطابق مسجل مسبقاً لهذا السعر.'
            : 'An identical active alert already exists for this price.',
        );
        return;
      }

      setAlerts(result.alerts);
      setTargetPrice('');
      setTargetPriceUpper('');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    const next = deleteLocalAlert(user?.uid, id);
    setAlerts(next);
  };

  const livePrice = tickerMap.get(symbol)?.lastPrice;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#F8FAFC] flex items-center gap-2.5">
          <BellPlus className="w-6 h-6 text-[#D4AF37]" />
          <span>{t.nav.alerts}</span>
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          {isAr
            ? 'مراقبة محلية مستمرة للأسعار ومناطق الدخول والأهداف ووقف الخسارة بدون تكرار'
            : 'Live browser-monitored price, entry zone, TP, and SL alerts with duplicate prevention'}
        </p>
      </div>

      <form
        onSubmit={handleCreate}
        className="bg-[#0D131F] border border-white/10 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end"
      >
        <div>
          <label className="block text-xs text-slate-300 mb-1">
            {t.markets.pair} {livePrice ? `(Live: $${formatPrice(livePrice)})` : ''}
          </label>
          <input
            type="text"
            dir="ltr"
            list="alert-pairs"
            value={symbol}
            onChange={(e) => setSymbol(e.target.value.toUpperCase())}
            className="w-full min-h-[42px] px-3 rounded-xl bg-[#070A0F] border border-white/12 text-sm font-mono-num text-[#F8FAFC]"
          />
          <datalist id="alert-pairs">
            {tickers.slice(0, 100).map((tk) => (
              <option key={tk.symbol} value={tk.symbol} />
            ))}
          </datalist>
        </div>

        <div>
          <label className="block text-xs text-slate-300 mb-1">{isAr ? 'الشرط' : 'Condition'}</label>
          <select
            value={condition}
            onChange={(e) => setCondition(e.target.value as PriceAlert['condition'])}
            className="w-full min-h-[42px] px-3 rounded-xl bg-[#070A0F] border border-white/12 text-sm text-[#F8FAFC]"
          >
            <option value="ABOVE">{isAr ? 'السعر أعلى من (ABOVE)' : 'Price Above'}</option>
            <option value="BELOW">{isAr ? 'السعر أقل من (BELOW)' : 'Price Below'}</option>
            <option value="ENTRY_ZONE">{isAr ? 'دخول منطقة الدخول (ENTRY ZONE)' : 'Entry Zone'}</option>
            <option value="TP_TARGET">{isAr ? 'وصول هدف جني الأرباح (TP)' : 'TP Target Hit'}</option>
            <option value="SL_TARGET">{isAr ? 'وصول وقف الخسارة (SL)' : 'SL Target Hit'}</option>
          </select>
        </div>

        <div>
          <label className="block text-xs text-slate-300 mb-1">
            {condition === 'ENTRY_ZONE'
              ? isAr
                ? 'الحد الأدنى للسعر'
                : 'Lower Bound'
              : isAr
                ? 'السعر المستهدف'
                : 'Target Price'}
          </label>
          <input
            type="number"
            step="any"
            required
            dir="ltr"
            value={targetPrice}
            onChange={(e) => setTargetPrice(e.target.value)}
            placeholder={livePrice ? String(livePrice) : '62000'}
            className="w-full min-h-[42px] px-3 rounded-xl bg-[#070A0F] border border-white/12 text-sm font-mono-num text-[#F8FAFC]"
          />
        </div>

        {condition === 'ENTRY_ZONE' ? (
          <div>
            <label className="block text-xs text-slate-300 mb-1">{isAr ? 'الحد الأعلى للسعر' : 'Upper Bound'}</label>
            <input
              type="number"
              step="any"
              required
              dir="ltr"
              value={targetPriceUpper}
              onChange={(e) => setTargetPriceUpper(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl bg-[#070A0F] border border-white/12 text-sm font-mono-num text-[#F8FAFC]"
            />
          </div>
        ) : (
          <div className="text-[11px] text-slate-500 min-h-[42px] flex items-center">
            {isAr ? 'إشعار داخل التطبيق مفعّل تلقائياً' : 'In-app notification enabled'}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="min-h-[42px] px-4 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#070A0F] text-xs font-bold cursor-pointer"
        >
          {loading ? t.common.loading : isAr ? 'إنشاء التنبيه' : 'Create Alert'}
        </button>
      </form>

      {error && (
        <div className="p-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#EF4444]">
          {error}
        </div>
      )}

      <div className="bg-[#0D131F] border border-white/10 rounded-xl divide-y divide-white/8">
        {alerts.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            {isAr ? 'لا توجد تنبيهات أسعار مسجلة حالياً.' : 'No price alerts configured yet.'}
          </div>
        ) : (
          alerts.map((al) => (
            <div key={al.id} className="p-4 flex flex-wrap items-center justify-between gap-3 font-mono-num text-xs">
              <div>
                <div className="text-sm font-bold text-[#F8FAFC]">{al.symbol}</div>
                <div className="text-slate-400 mt-0.5">
                  {al.condition} @ ${formatPrice(al.targetPrice)}
                  {al.targetPriceUpper ? ` – $${formatPrice(al.targetPriceUpper)}` : ''}
                </div>
              </div>
              <div className="flex items-center gap-4">
                <span className={al.status === 'TRIGGERED' ? 'text-[#10B981] font-bold' : 'text-[#E5C158]'}>
                  {al.status}
                </span>
                <span className="text-slate-500 hidden sm:inline">
                  {formatTimestamp(al.createdAt, language)}
                </span>
                <button
                  onClick={() => handleDelete(al.id)}
                  className="p-1.5 text-slate-500 hover:text-[#EF4444] cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
