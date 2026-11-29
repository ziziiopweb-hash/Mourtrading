import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Crown,
  Loader2,
  ScanLine,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext.tsx';
import { ApiError, apiFetch, isEndpointUnavailableError } from '../lib/api.ts';
import { AiReportView } from '../components/AiReportView.tsx';
import type {
  AiAnalysisReport,
  ChartDetectionStatus,
  ChartRecognizedInfo,
  Timeframe,
} from '../types/trading.ts';

const TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '1h', '4h', '1d', '1w'];

function formatTfOptionLabel(tf: Timeframe): string {
  if (tf === '1d') return '1D';
  if (tf === '1w') return '1W';
  return tf;
}

export function ChartVisionPage() {
  const { language, t, navigate, user, isPro } = useApp();
  const isAr = language === 'ar';

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string>('');
  const [mimeType, setMimeType] = useState<'image/png' | 'image/jpeg' | 'image/webp'>('image/png');

  const [confirmedSymbol, setConfirmedSymbol] = useState('');
  const [confirmedTimeframe, setConfirmedTimeframe] = useState<Timeframe | ''>('');
  const [pairManuallyEdited, setPairManuallyEdited] = useState(false);
  const [tfManuallyEdited, setTfManuallyEdited] = useState(false);

  const [autoPairStatus, setAutoPairStatus] = useState<ChartDetectionStatus | null>(null);
  const [autoTfStatus, setAutoTfStatus] = useState<ChartDetectionStatus | null>(null);
  const [detectedInfo, setDetectedInfo] = useState<ChartRecognizedInfo | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [detectWarning, setDetectWarning] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [upgradeRequired, setUpgradeRequired] = useState(false);
  const [report, setReport] = useState<AiAnalysisReport | null>(null);

  const detectSeqRef = useRef(0);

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
  ) => {
    if (!user) {
      setDetectWarning(
        isAr
          ? 'سجّل الدخول لتفعيل التعرّف التلقائي بالذكاء الاصطناعي فور رفع الصورة.'
          : 'Sign in to enable automatic AI pair & timeframe detection on upload.',
      );
      return;
    }

    const seq = ++detectSeqRef.current;
    setDetecting(true);
    setDetectWarning(null);
    try {
      const res = await apiFetch<{ detected: ChartRecognizedInfo }>('/api/ai/detect-chart', {
        method: 'POST',
        body: JSON.stringify({
          imageBase64: base64,
          mimeType: imgMime,
          language,
        }),
      });
      if (seq !== detectSeqRef.current) return;
      applyDetectedMetadata(res.detected);
    } catch (err) {
      if (seq !== detectSeqRef.current) return;
      if (isEndpointUnavailableError(err)) {
        setDetectWarning(
          isAr
            ? 'خدمة الفحص التلقائي غير متصلة حالياً — يمكنك كتابة الزوج أو الإطار يدوياً.'
            : 'Auto-detection service is unavailable right now — you can enter pair/timeframe manually.',
        );
      } else {
        setDetectWarning(
          err instanceof Error
            ? err.message
            : isAr
              ? 'تعذر فحص الصورة تلقائياً؛ يمكنك التحليل مباشرة أو الإدخال يدوياً.'
              : 'Could not auto-detect chart metadata; you can still enter manually or run analysis.',
        );
      }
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

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setPreviewUrl(dataUrl);
      const base64 = dataUrl.split(',')[1] || '';
      setImageBase64(base64);
      if (base64) {
        void runAutoDetection(base64, nextMime);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAnalyzeImage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      navigate('/login');
      return;
    }
    if (!imageBase64) {
      setError(
        isAr ? 'يرجى اختيار صورة الشارت أولاً' : 'Please upload a chart image first',
      );
      return;
    }
    setLoading(true);
    setError(null);
    setUpgradeRequired(false);
    try {
      const res = await apiFetch<{ report: AiAnalysisReport }>('/api/ai/analyze-image', {
        method: 'POST',
        body: JSON.stringify({
          imageBase64,
          mimeType,
          confirmedSymbol: confirmedSymbol.trim()
            ? confirmedSymbol.trim().toUpperCase()
            : undefined,
          confirmedTimeframe: confirmedTimeframe || undefined,
          language,
        }),
      });
      setReport(res.report);
      if (res.report.recognizedChartInfo) {
        applyDetectedMetadata(res.report.recognizedChartInfo);
      }
    } catch (err) {
      if (isEndpointUnavailableError(err)) {
        setError(
          isAr
            ? 'خدمة تحليل الشارت بالرؤية الذكية تتطلب تشغيل الخادم الخلفي.'
            : 'Chart Vision AI analysis requires the backend API server.',
        );
      } else {
        if (err instanceof ApiError && err.status === 429) {
          setUpgradeRequired(true);
        }
        setError(
          err instanceof ApiError || err instanceof Error
            ? err.message
            : 'Vision analysis failed',
        );
      }
    } finally {
      setLoading(false);
    }
  };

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
      <div>
        <h1 className="text-2xl font-bold text-[#F8FAFC] flex items-center gap-2.5">
          <ScanLine className="w-6 h-6 text-[#D4AF37]" />
          <span>{t.ai.visionTitle}</span>
          {isPro && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-gradient-to-r from-[#D4AF37] to-[#E5C158] text-[#070A0F] text-xs font-extrabold">
              <Crown className="w-3.5 h-3.5" />
              <span>PRO</span>
            </span>
          )}
        </h1>
        <p className="text-xs text-slate-400 mt-1">{t.ai.uploadPrompt}</p>
      </div>

      <form
        onSubmit={handleAnalyzeImage}
        className="bg-[#0D131F] border border-white/10 rounded-xl p-6 space-y-5"
      >
        <label className="flex flex-col items-center justify-center border border-dashed border-white/20 hover:border-[#D4AF37]/60 rounded-xl p-6 cursor-pointer bg-[#070A0F]/60 transition-colors">
          <Upload className="w-7 h-7 text-[#D4AF37] mb-2" />
          <span className="text-sm font-medium text-slate-200">
            {isAr ? 'اضغط لاختيار لقطة شاشة للشارت' : 'Click to select chart screenshot'}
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
          <div className="rounded-xl overflow-hidden border border-white/10 bg-[#070A0F] max-h-80 flex items-center justify-center">
            <img src={previewUrl} alt="Uploaded chart preview" className="max-h-80 object-contain" />
          </div>
        )}

        {/* Auto-detection progress or summary banner */}
        {detecting && (
          <div className="p-3 rounded-xl bg-[#D4AF37]/10 border border-[#D4AF37]/30 text-xs text-[#E5C158] flex items-center gap-2.5">
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            <span>
              {isAr
                ? 'جاري فحص صورة الشارت بالذكاء الاصطناعي للتعرف التلقائي على زوج العملة والإطار الزمني...'
                : 'Scanning uploaded chart image to auto-detect trading pair & timeframe...'}
            </span>
          </div>
        )}

        {!detecting && detectWarning && (
          <div className="p-3 rounded-xl bg-white/5 border border-white/10 text-xs text-slate-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-[#D4AF37] shrink-0" />
            <span>{detectWarning}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-start">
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
                  <span>{isAr ? 'تم التعرّف تلقائياً (تقديري)' : 'Auto-detected (est.)'}</span>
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
              placeholder={isAr ? 'مثال: BTCUSDT (تلقائي أو يدوي)' : 'e.g. BTCUSDT (auto or manual)'}
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#070A0F] border border-white/12 text-sm font-mono-num text-[#F8FAFC]"
            />
            {autoPairStatus === 'NOT_VISIBLE' && !confirmedSymbol && (
              <div className="text-[11px] text-amber-300/90">
                {isAr
                  ? 'زوج العملة غير ظاهر بوضوح في الصورة — يمكنك كتابته يدوياً أو المتابعة بالتحليل البصري.'
                  : 'Pair not clearly visible in image — enter manually or run visual-only analysis.'}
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
                    ? `تم اكتشاف ${detectedInfo.pair} من الصورة — اضغط لاعتماده`
                    : `Detected ${detectedInfo.pair} in chart — click to adopt`}
                </span>
              </button>
            )}
          </div>

          {/* Timeframe Confirmation Field */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <label className="block text-xs text-slate-300">
                {isAr ? 'تأكيد الإطار الزمني (اختياري)' : 'Confirm Timeframe (optional)'}
              </label>
              {autoTfStatus === 'CONFIRMED' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#10B981]/15 border border-[#10B981]/35 text-[10px] font-bold text-[#10B981]">
                  <Sparkles className="w-3 h-3" />
                  <span>
                    {isAr ? 'تم التعرّف تلقائياً' : 'Auto-detected'}
                    {detectedInfo?.timeframe &&
                    detectedInfo.timeframe.toLowerCase() !== confirmedTimeframe
                      ? ` (${detectedInfo.timeframe})`
                      : ''}
                  </span>
                </span>
              )}
              {autoTfStatus === 'ESTIMATED' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#D4AF37]/15 border border-[#D4AF37]/35 text-[10px] font-bold text-[#E5C158]">
                  <Sparkles className="w-3 h-3" />
                  <span>
                    {isAr ? 'تم التعرّف تلقائياً (تقديري)' : 'Auto-detected (est.)'}
                    {detectedInfo?.timeframe ? ` (${detectedInfo.timeframe})` : ''}
                  </span>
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
              <option value="">Auto-detect</option>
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
                    : `Detected timeframe ${detectedInfo.timeframe} — click to adopt`}
                </span>
              </button>
            )}
          </div>

          <div className="sm:pt-[22px]">
            <button
              type="submit"
              disabled={loading || detecting}
              className="w-full min-h-[42px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] disabled:opacity-50 text-[#070A0F] font-bold text-sm cursor-pointer"
            >
              {loading
                ? t.common.loading
                : user
                  ? isAr
                    ? 'تحليل الصورة بالذكاء'
                    : 'Analyze Chart Image'
                  : t.nav.login}
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#EF4444] flex flex-wrap items-center justify-between gap-3">
            <span>{error}</span>
            {upgradeRequired && !isPro && (
              <button
                type="button"
                onClick={() => navigate('/pricing')}
                className="px-3.5 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#E5C158] text-[#070A0F] font-bold cursor-pointer"
              >
                {isAr ? 'الترقية إلى خطة Pro' : 'Upgrade to Pro'}
              </button>
            )}
          </div>
        )}
      </form>

      {report && <AiReportView report={report} />}
    </div>
  );
}
