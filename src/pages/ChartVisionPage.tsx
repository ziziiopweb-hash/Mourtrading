import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  Crown,
  KeyRound,
  Loader2,
  ScanLine,
  Sparkles,
  Upload,
} from 'lucide-react';
import { AiReportView } from '../components/AiReportView.tsx';
import { GeminiKeyPanel } from '../components/GeminiKeyPanel.tsx';
import { useApp } from '../contexts/AppContext.tsx';
import {
  GEMINI_KEY_UPDATED_EVENT,
  detectChartMetadataBrowser,
  extractMetadataFromFileName,
  formatGeminiApiError,
  getBrowserAiQuota,
  hasBrowserGeminiKey,
  normalizeUsdtPair,
  recordBrowserAiUsage,
  runChartVisionAnalysisBrowser,
  runMarketAnalysisBrowser,
  type BrowserAiQuota,
  type SpotTradingStyle,
} from '../lib/geminiBrowser.ts';
import type {
  AiAnalysisReport,
  ChartDetectionStatus,
  ChartRecognizedInfo,
  Timeframe,
} from '../types/trading.ts';

const TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '1h', '4h', '1d', '1w'];
const QUICK_PAIRS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT'] as const;

function formatTfOptionLabel(tf: Timeframe): string {
  if (tf === '1d') return '1D';
  if (tf === '1w') return '1W';
  return tf;
}

export function ChartVisionPage() {
  const { language, t, navigate, route, user, isPro, isAdmin } = useApp();
  const isAr = language === 'ar';
  const hasProAccess = Boolean(isPro || isAdmin);
  const [geminiReady, setGeminiReady] = useState<boolean>(() => hasBrowserGeminiKey());
  const [keySettingsOpen, setKeySettingsOpen] = useState(false);

  useEffect(() => {
    const syncKey = () => {
      const ready = hasBrowserGeminiKey();
      setGeminiReady(ready);
      if (ready) {
        setError(null);
        setDetectWarning(null);
      }
    };
    window.addEventListener(GEMINI_KEY_UPDATED_EVENT, syncKey);
    window.addEventListener('storage', syncKey);
    return () => {
      window.removeEventListener(GEMINI_KEY_UPDATED_EVENT, syncKey);
      window.removeEventListener('storage', syncKey);
    };
  }, []);

  const initialSymbolParam = useMemo(() => {
    const raw = new URLSearchParams(route.split('?')[1] || '').get('symbol') || '';
    return normalizeUsdtPair(raw);
  }, [route]);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string>('');
  const [uploadedFileName, setUploadedFileName] = useState<string>('');
  const [mimeType, setMimeType] = useState<'image/png' | 'image/jpeg' | 'image/webp'>('image/png');

  const [confirmedSymbol, setConfirmedSymbol] = useState(initialSymbolParam);
  const [confirmedTimeframe, setConfirmedTimeframe] = useState<Timeframe | ''>(
    initialSymbolParam ? '4h' : '',
  );
  const [tradingStyle, setTradingStyle] = useState<SpotTradingStyle>('SPOT_SWING');
  const [pairManuallyEdited, setPairManuallyEdited] = useState(Boolean(initialSymbolParam));
  const [tfManuallyEdited, setTfManuallyEdited] = useState(false);

  const [autoPairStatus, setAutoPairStatus] = useState<ChartDetectionStatus | null>(null);
  const [autoTfStatus, setAutoTfStatus] = useState<ChartDetectionStatus | null>(null);
  const [detectedInfo, setDetectedInfo] = useState<ChartRecognizedInfo | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [detectWarning, setDetectWarning] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quota, setQuota] = useState<BrowserAiQuota>(() =>
    getBrowserAiQuota(user?.uid, hasProAccess),
  );
  const [report, setReport] = useState<AiAnalysisReport | null>(null);

  const detectSeqRef = useRef(0);

  useEffect(() => {
    setQuota(getBrowserAiQuota(user?.uid, hasProAccess));
  }, [user?.uid, hasProAccess]);

  useEffect(() => {
    if (initialSymbolParam) {
      setConfirmedSymbol(initialSymbolParam);
      setPairManuallyEdited(true);
      if (!confirmedTimeframe) setConfirmedTimeframe('4h');
    }
  }, [initialSymbolParam]);

  const applyDetectedMetadata = (
    info: ChartRecognizedInfo,
    opts?: { forcePairOverride?: boolean; forceTfOverride?: boolean },
  ) => {
    setDetectedInfo(info);

    const hasDetectedPair = Boolean(info.pair && info.pairStatus !== 'NOT_VISIBLE');
    if (hasDetectedPair && info.pair) {
      const canAutoFillPair =
        opts?.forcePairOverride || !pairManuallyEdited || !confirmedSymbol.trim();
      if (canAutoFillPair) {
        setConfirmedSymbol(info.pair);
        setPairManuallyEdited(false);
        setAutoPairStatus(info.pairStatus || 'CONFIRMED');
      }
    } else if (!pairManuallyEdited) {
      setConfirmedSymbol('');
      setAutoPairStatus('NOT_VISIBLE');
    }

    const hasDetectedTf = Boolean(
      info.normalizedTimeframe && info.timeframeStatus !== 'NOT_VISIBLE',
    );
    if (hasDetectedTf && info.normalizedTimeframe) {
      const canAutoFillTf =
        opts?.forceTfOverride || !tfManuallyEdited || !confirmedTimeframe;
      if (canAutoFillTf) {
        setConfirmedTimeframe(info.normalizedTimeframe);
        setTfManuallyEdited(false);
        setAutoTfStatus(info.timeframeStatus || 'CONFIRMED');
      }
    } else if (!tfManuallyEdited) {
      setConfirmedTimeframe('');
      setAutoTfStatus('NOT_VISIBLE');
    }
  };

  const runAutoDetection = async (
    base64: string,
    imgMime: 'image/png' | 'image/jpeg' | 'image/webp',
    fileName?: string,
  ) => {
    const fileHint = extractMetadataFromFileName(fileName);
    if (fileHint.pair || fileHint.timeframe) {
      applyDetectedMetadata({
        coin: fileHint.pair ? fileHint.pair.replace(/USDT$/, '') : '',
        pair: fileHint.pair,
        pairStatus: fileHint.pair ? 'ESTIMATED' : 'NOT_VISIBLE',
        timeframe: fileHint.timeframe ? fileHint.timeframe.toUpperCase() : '',
        normalizedTimeframe: fileHint.timeframe,
        timeframeStatus: fileHint.timeframe ? 'ESTIMATED' : 'NOT_VISIBLE',
        confidence: fileHint.pair ? 'MEDIUM' : 'LOW',
      });
    }

    if (!hasBrowserGeminiKey()) {
      return;
    }

    const seq = ++detectSeqRef.current;
    setDetecting(true);
    setDetectWarning(null);
    try {
      const detected = await detectChartMetadataBrowser(base64, imgMime, language);
      if (seq !== detectSeqRef.current) return;
      if (detected.pair || detected.normalizedTimeframe) {
        applyDetectedMetadata(detected);
      }
    } catch {
      // Silently rely on filename or live-market auto-selection without blocking notice
    } finally {
      if (seq === detectSeqRef.current) {
        setDetecting(false);
      }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError(
        isAr
          ? 'يرجى رفع صورة بصيغة PNG أو JPEG أو WebP'
          : 'Please upload PNG, JPEG, or WebP image',
      );
      return;
    }
    if (file.size > 4.5 * 1024 * 1024) {
      setError(
        isAr
          ? 'الحد الأقصى لحجم الصورة 4.5 ميجابايت'
          : 'Maximum image size is 4.5MB',
      );
      return;
    }
    const nextMime = file.type as 'image/png' | 'image/jpeg' | 'image/webp';
    setError(null);
    setDetectWarning(null);
    setReport(null);
    setDetectedInfo(null);
    setAutoPairStatus(null);
    setAutoTfStatus(null);
    setMimeType(nextMime);
    setUploadedFileName(file.name);

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setPreviewUrl(dataUrl);
      const base64 = dataUrl.split(',')[1] || '';
      setImageBase64(base64);
      if (base64) {
        void runAutoDetection(base64, nextMime, file.name);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      navigate('/login');
      return;
    }

    const currentQuota = getBrowserAiQuota(user.uid, hasProAccess);
    setQuota(currentQuota);
    if (!currentQuota.unlimited && (currentQuota.remaining24h ?? 0) <= 0) {
      setError(
        isAr
          ? 'لقد استنفدت الحد اليومي المجاني (3 تحليلات / 24 ساعة). قم بالترقية إلى Pro للحصول على تحليلات غير محدودة.'
          : 'Daily free AI limit reached (3 analyses / 24h). Upgrade to Pro for unlimited analyses.',
      );
      return;
    }

    setLoading(true);
    setError(null);
    try {
      let generated: AiAnalysisReport;
      if (imageBase64) {
        generated = await runChartVisionAnalysisBrowser({
          imageBase64,
          mimeType,
          fileName: uploadedFileName || undefined,
          confirmedSymbol: confirmedSymbol.trim() || undefined,
          confirmedTimeframe: confirmedTimeframe || undefined,
          tradingStyle,
          language,
        });
        if (generated.recognizedChartInfo) {
          applyDetectedMetadata(generated.recognizedChartInfo);
        }
      } else {
        generated = await runMarketAnalysisBrowser({
          symbol: confirmedSymbol.trim(),
          timeframe: (confirmedTimeframe || '4h') as Timeframe,
          tradingStyle,
          language,
        });
        if (!pairManuallyEdited && !confirmedSymbol.trim() && generated.symbol) {
          setConfirmedSymbol(generated.symbol);
          setAutoPairStatus('CONFIRMED');
        }
      }

      setReport(generated);
      const updatedQuota = recordBrowserAiUsage(user.uid, hasProAccess);
      setQuota(updatedQuota);

      try {
        const histKey = `mourtrading_ai_history_v1:${user.uid}`;
        const rawHist = localStorage.getItem(histKey);
        const prev = rawHist ? (JSON.parse(rawHist) as AiAnalysisReport[]) : [];
        const nextHist = [generated, ...(Array.isArray(prev) ? prev : []).filter((h) => h.id !== generated.id)].slice(0, 12);
        localStorage.setItem(histKey, JSON.stringify(nextHist));
      } catch {
        // ignore storage limit
      }
    } catch (err) {
      setError(formatGeminiApiError(err, language));
    } finally {
      setLoading(false);
    }
  };

  const freeLimitExhausted = Boolean(
    user && !hasProAccess && !quota.unlimited && (quota.remaining24h ?? 3) <= 0,
  );

  const showPairSuggestionChip =
    Boolean(detectedInfo?.pair && detectedInfo.pairStatus !== 'NOT_VISIBLE') &&
    pairManuallyEdited &&
    confirmedSymbol.trim().toUpperCase() !== detectedInfo?.pair;

  const showTfSuggestionChip =
    Boolean(detectedInfo?.normalizedTimeframe && detectedInfo.timeframeStatus !== 'NOT_VISIBLE') &&
    tfManuallyEdited &&
    confirmedTimeframe !== detectedInfo?.normalizedTimeframe;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#F8FAFC] flex items-center gap-2.5">
            <ScanLine className="w-6 h-6 text-[#D4AF37]" />
            <span>{isAr ? 'المحلل · قراءة الشارت والتداول الفوري (Spot)' : 'Analyzer · Chart & Spot Structure'}</span>
            {hasProAccess && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-gradient-to-r from-[#D4AF37] to-[#E5C158] text-[#070A0F] text-xs font-extrabold">
                <Crown className="w-3.5 h-3.5" />
                <span>PRO</span>
              </span>
            )}
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            {isAr
              ? 'ارفع صورة الشارت أو اختر الزوج مباشرة للتحليل عبر Gemini وبيانات Binance الحية — بدون أرقام مختلقة.'
              : 'Upload a chart screenshot or select a Spot pair for direct Gemini + live Binance analysis — zero fabricated levels.'}
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono-num">
          <div className="px-3 py-1.5 rounded-xl bg-[#0D131F] border border-white/10 text-slate-300">
            {hasProAccess || quota.unlimited
              ? isAr
                ? 'الحصة: غير محدود (PRO)'
                : 'Quota: Unlimited (PRO)'
              : isAr
                ? `المتبقي اليوم: ${quota.remaining24h ?? 3} / 3`
                : `Remaining 24h: ${quota.remaining24h ?? 3} / 3`}
          </div>
          <button
            type="button"
            onClick={() => setKeySettingsOpen((prev) => !prev)}
            className={`min-h-[34px] px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              geminiReady
                ? 'border-white/12 bg-[#0D131F] hover:border-[#D4AF37]/40 text-slate-300'
                : 'border-[#D4AF37]/50 bg-[#D4AF37]/10 hover:bg-[#D4AF37]/20 text-[#E5C158]'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>{isAr ? 'إعداد المفتاح' : 'Key Settings'}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/ai')}
            className="min-h-[34px] px-3 py-1.5 rounded-xl border border-[#D4AF37]/35 bg-[#0D131F] hover:bg-[#D4AF37]/10 text-xs font-semibold text-[#E5C158] flex items-center gap-1.5 cursor-pointer"
          >
            <Bot className="w-3.5 h-3.5" />
            <span>{t.nav.ai}</span>
          </button>
        </div>
      </div>

      <GeminiKeyPanel
        open={keySettingsOpen}
        onClose={() => setKeySettingsOpen(false)}
        onSaved={() => {
          setGeminiReady(true);
          setError(null);
          setDetectWarning(null);
          if (imageBase64) {
            void runAutoDetection(imageBase64, mimeType, uploadedFileName);
          }
        }}
      />

      <form
        onSubmit={handleAnalyze}
        className="bg-[#0D131F] border border-white/10 rounded-2xl p-5 sm:p-6 space-y-5"
      >
        {/* Chart Upload Box */}
        <label className="flex flex-col items-center justify-center border border-dashed border-white/20 hover:border-[#D4AF37]/60 rounded-xl p-5 cursor-pointer bg-[#070A0F]/60 transition-colors">
          <Upload className="w-6 h-6 text-[#D4AF37] mb-2" />
          <span className="text-sm font-medium text-slate-200">
            {previewUrl
              ? isAr
                ? 'تغيير صورة الشارت المرفوعة'
                : 'Replace uploaded chart image'
              : isAr
                ? 'ارفع صورة الشارت (PNG, JPEG, WebP) أو اختر زوجاً أدناه للتحليل الحي'
                : 'Upload chart screenshot (PNG, JPEG, WebP) or pick a pair below'}
          </span>
          <span className="text-xs text-slate-500 mt-1">PNG / JPEG / WebP (max 4.5MB)</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={handleFileChange}
          />
        </label>

        {previewUrl && (
          <div className="space-y-2">
            <div className="rounded-xl overflow-hidden border border-white/10 bg-[#070A0F] max-h-80 flex items-center justify-center">
              <img src={previewUrl} alt="Uploaded chart preview" className="max-h-80 object-contain" />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setPreviewUrl(null);
                  setImageBase64('');
                  setUploadedFileName('');
                  setDetectedInfo(null);
                  setAutoPairStatus(null);
                  setAutoTfStatus(null);
                }}
                className="text-xs text-slate-400 hover:text-[#FCA5A5] cursor-pointer"
              >
                {isAr ? 'إزالة الصورة والتحليل من السوق الحي فقط' : 'Remove image & analyze live Binance data only'}
              </button>
            </div>
          </div>
        )}

        {/* Auto-detection progress or summary banner */}
        {detecting && (
          <div className="p-3 rounded-xl bg-[#D4AF37]/10 border border-[#D4AF37]/30 text-xs text-[#E5C158] flex items-center gap-2.5">
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            <span>
              {isAr
                ? 'جاري فحص صورة الشارت للتعرف التلقائي على زوج العملة والإطار الزمني...'
                : 'Scanning chart screenshot to auto-detect pair & timeframe...'}
            </span>
          </div>
        )}

        {!detecting && detectWarning && (
          <div className="p-3 rounded-xl bg-white/5 border border-white/10 text-xs text-slate-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-[#D4AF37] shrink-0" />
            <span>{detectWarning}</span>
          </div>
        )}

        {/* Quick Pair Chips: Auto Detect, BTC, ETH, SOL, BNB, XRP */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-slate-300">
            {isAr ? 'اختيار سريع لزوج العملة:' : 'Quick Pair Selection:'}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setConfirmedSymbol('');
                setPairManuallyEdited(false);
                setAutoPairStatus(detectedInfo?.pairStatus || null);
                if (detectedInfo?.pair) setConfirmedSymbol(detectedInfo.pair);
              }}
              className={`min-h-[34px] px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                !pairManuallyEdited
                  ? 'bg-[#D4AF37] text-[#070A0F] border-[#D4AF37]'
                  : 'bg-[#070A0F] text-slate-300 border-white/12 hover:border-[#D4AF37]/40'
              }`}
            >
              {isAr ? 'اكتشاف تلقائي' : 'Auto-detect'}
            </button>

            {QUICK_PAIRS.map((pair) => {
              const base = pair.replace('USDT', '');
              const selected = confirmedSymbol.trim().toUpperCase() === pair;
              return (
                <button
                  key={pair}
                  type="button"
                  onClick={() => {
                    setConfirmedSymbol(pair);
                    setPairManuallyEdited(true);
                    setAutoPairStatus(null);
                  }}
                  className={`min-h-[34px] px-3.5 py-1.5 rounded-xl text-xs font-mono-num font-bold border cursor-pointer transition-colors ${
                    selected
                      ? 'bg-[#D4AF37]/20 text-[#E5C158] border-[#D4AF37]'
                      : 'bg-[#070A0F] text-slate-300 border-white/12 hover:border-white/25'
                  }`}
                >
                  {base}
                </button>
              );
            })}
          </div>
        </div>

        {/* Pair Input + Timeframe + Trading Style */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
          {/* Pair Confirmation Field */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <label className="block text-xs text-slate-300">{t.ai.confirmPairLabel}</label>
              {autoPairStatus === 'CONFIRMED' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#10B981]/15 border border-[#10B981]/35 text-[10px] font-bold text-[#10B981]">
                  <Sparkles className="w-3 h-3" />
                  <span>{isAr ? 'تم التعرّف تلقائياً' : 'Auto-detected'}</span>
                </span>
              )}
              {autoPairStatus === 'ESTIMATED' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#D4AF37]/15 border border-[#D4AF37]/35 text-[10px] font-bold text-[#E5C158]">
                  <Sparkles className="w-3 h-3" />
                  <span>{isAr ? 'تقديري' : 'Estimated'}</span>
                </span>
              )}
            </div>
            <input
              type="text"
              dir="ltr"
              value={confirmedSymbol}
              onChange={(e) => {
                const nextVal = e.target.value.toUpperCase();
                setConfirmedSymbol(nextVal);
                setPairManuallyEdited(nextVal.trim().length > 0);
                setAutoPairStatus(null);
              }}
              placeholder={isAr ? 'مثال: BTCUSDT (تلقائي أو يدوي)' : 'e.g. BTCUSDT'}
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#070A0F] border border-white/12 text-sm font-mono-num text-[#F8FAFC]"
            />
            {autoPairStatus === 'NOT_VISIBLE' && !confirmedSymbol && (
              <div className="text-[11px] text-amber-300/90">
                {isAr
                  ? 'زوج العملة غير ظاهر بوضوح — يمكنك اختياره من الأزرار أعلاه أو كتابته يدوياً.'
                  : 'Pair not visible — pick a quick coin above or type manually.'}
              </div>
            )}
            {showPairSuggestionChip && detectedInfo?.pair && (
              <button
                type="button"
                onClick={() => {
                  setConfirmedSymbol(detectedInfo.pair!);
                  setPairManuallyEdited(false);
                  setAutoPairStatus(detectedInfo.pairStatus || 'CONFIRMED');
                }}
                className="text-[11px] text-[#E5C158] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <CheckCircle2 className="w-3 h-3" />
                <span>
                  {isAr
                    ? `تم اكتشاف ${detectedInfo.pair} — اضغط لاعتماده`
                    : `Detected ${detectedInfo.pair} — click to adopt`}
                </span>
              </button>
            )}
          </div>

          {/* Timeframe Selector */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <label className="block text-xs text-slate-300">
                {isAr ? 'الإطار الزمني' : 'Timeframe'}
              </label>
              {autoTfStatus === 'CONFIRMED' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#10B981]/15 border border-[#10B981]/35 text-[10px] font-bold text-[#10B981]">
                  <Sparkles className="w-3 h-3" />
                  <span>{isAr ? 'تم التعرّف تلقائياً' : 'Auto-detected'}</span>
                </span>
              )}
            </div>
            <select
              value={confirmedTimeframe}
              onChange={(e) => {
                const nextTf = (e.target.value as Timeframe | '') || '';
                setConfirmedTimeframe(nextTf);
                setTfManuallyEdited(nextTf !== '');
                setAutoTfStatus(null);
              }}
              dir="ltr"
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#070A0F] border border-white/12 text-sm font-mono-num text-[#F8FAFC]"
            >
              <option value="">{isAr ? 'Auto-detect (اكتشاف تلقائي)' : 'Auto-detect'}</option>
              {TIMEFRAMES.map((tf) => (
                <option key={tf} value={tf}>
                  {formatTfOptionLabel(tf)}
                </option>
              ))}
            </select>
            {autoTfStatus === 'NOT_VISIBLE' && !confirmedTimeframe && (
              <div className="text-[11px] text-amber-300/90">
                {isAr
                  ? 'الإطار الزمني غير ظاهر بوضوح في الصورة.'
                  : 'Timeframe not clearly visible in image.'}
              </div>
            )}
            {showTfSuggestionChip && detectedInfo?.normalizedTimeframe && (
              <button
                type="button"
                onClick={() => {
                  setConfirmedTimeframe(detectedInfo.normalizedTimeframe!);
                  setTfManuallyEdited(false);
                  setAutoTfStatus(detectedInfo.timeframeStatus || 'CONFIRMED');
                }}
                className="text-[11px] text-[#E5C158] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <CheckCircle2 className="w-3 h-3" />
                <span>
                  {isAr
                    ? `تم اكتشاف الفريم ${detectedInfo.timeframe} — اضغط لاعتماده`
                    : `Detected ${detectedInfo.timeframe} — click to adopt`}
                </span>
              </button>
            )}
          </div>

          {/* Trading Style Selector */}
          <div className="space-y-1.5">
            <label className="block text-xs text-slate-300">
              {isAr ? 'أسلوب التداول (Spot فقط)' : 'Trading Style (Spot Only)'}
            </label>
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#070A0F] border border-white/12">
              {(
                [
                  { id: 'SPOT_SWING', label: isAr ? 'سبوت سوينغ' : 'Swing' },
                  { id: 'SPOT_SCALP', label: isAr ? 'سبوت لحظي' : 'Scalp' },
                  { id: 'SPOT_GENERAL', label: isAr ? 'سبوت عام' : 'General' },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setTradingStyle(st.id)}
                  className={`min-h-[34px] px-2 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                    tradingStyle === st.id
                      ? 'bg-[#D4AF37] text-[#070A0F]'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Submit Button */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-[11px] text-slate-400">
            {imageBase64
              ? isAr
                ? 'وضع التحليل: قراءة صورة الشارت + التحقق من السعر الحي عند تأكيد الزوج'
                : 'Mode: Chart screenshot vision + live Binance cross-check when pair confirmed'
              : isAr
                ? 'وضع التحليل: قراءة بيانات Binance Spot والمؤشرات الحية للزوج المختار'
                : 'Mode: Live Binance Spot market & indicator analysis for selected pair'}
          </div>

          <button
            type="submit"
            disabled={loading || detecting || freeLimitExhausted}
            className="min-h-[44px] px-7 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] disabled:opacity-50 text-[#070A0F] font-bold text-sm cursor-pointer"
          >
            {loading
              ? isAr
                ? 'جاري التحليل...'
                : 'Analyzing...'
              : user
                ? imageBase64
                  ? isAr
                    ? 'تحليل الشارت الآن'
                    : 'Analyze Chart'
                  : isAr
                    ? 'تحليل الزوج الآن'
                    : 'Analyze Pair Now'
                : t.nav.login}
          </button>
        </div>

        {freeLimitExhausted && (
          <div className="p-4 rounded-xl bg-gradient-to-r from-[#D4AF37]/15 via-[#D4AF37]/8 to-[#0D131F] border border-[#D4AF37]/45 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-200">
              {isAr
                ? 'استنفدت الحد المجاني اليومي (3 تحليلات / 24 ساعة). اشترك في Pro لتحليلات غير محدودة.'
                : 'Daily free quota reached (3/24h). Upgrade to Pro for unlimited analyses.'}
            </div>
            <button
              type="button"
              onClick={() => navigate('/pricing')}
              className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#070A0F] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Crown className="w-3.5 h-3.5" />
              <span>{isAr ? 'الترقية إلى Pro (5 USDT)' : 'Upgrade to Pro (5 USDT)'}</span>
            </button>
          </div>
        )}

        {error && !freeLimitExhausted && (
          <div className="p-3.5 rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#FCA5A5]">
            {error}
          </div>
        )}
      </form>

      {report && <AiReportView report={report} />}
    </div>
  );
}
