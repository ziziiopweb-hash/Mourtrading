import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Eye, EyeOff, KeyRound } from 'lucide-react';
import { useApp } from '../contexts/AppContext.tsx';
import { saveBrowserGeminiApiKey } from '../lib/geminiBrowser.ts';

interface GeminiKeySetupNoticeProps {
  title?: string;
  message?: string;
  onActivated?: () => void;
}

export function GeminiKeySetupNotice({
  title,
  message,
  onActivated,
}: GeminiKeySetupNoticeProps) {
  const { language } = useApp();
  const isAr = language === 'ar';

  const [keyInput, setKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [inputError, setInputError] = useState<string | null>(null);

  const handleSaveAndActivate = () => {
    const cleaned = keyInput.trim();
    if (!cleaned) {
      setInputError(
        isAr
          ? 'يرجى لصق مفتاح Gemini API أولاً.'
          : 'Please paste a Gemini API key first.',
      );
      return;
    }

    try {
      saveBrowserGeminiApiKey(cleaned);
      setInputError(null);
      setKeyInput('');
      onActivated?.();
    } catch {
      setInputError(
        isAr
          ? 'تعذر حفظ المفتاح في المتصفح.'
          : 'Failed to save key in browser storage.',
      );
    }
  };

  return (
    <div className="bg-[#0D131F] border border-[#D4AF37]/40 rounded-2xl p-5 text-sm space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <AlertTriangle className="w-5 h-5 text-[#D4AF37] shrink-0 mt-0.5" />
          <div className="space-y-1.5 min-w-0">
            <h3 className="font-bold text-[#F8FAFC]">
              {title || (isAr ? 'مفتاح Gemini AI غير متوفر' : 'Gemini API Key Missing')}
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              {message ||
                (isAr
                  ? 'لم يتم العثور على مفتاح في متغيرات البيئة (VITE_GEMINI_API_KEY / GEMINI_API_KEY). يمكنك لصق المفتاح هنا لحفظه محلياً في المتصفح وتفعيل المحلل فوراً.'
                  : 'No Gemini key was detected in environment variables (VITE_GEMINI_API_KEY / GEMINI_API_KEY). Paste your key here to save it locally in your browser and activate the Analyzer immediately.')}
            </p>
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5" dir="ltr">
              <span className="text-[11px] text-slate-400 mr-1">
                {isAr ? 'يدعم:' : 'Supports:'}
              </span>
              {['VITE_GEMINI_API_KEY', 'GEMINI_API_KEY'].map((envName) => (
                <code
                  key={envName}
                  className="px-1.5 py-0.5 text-[11px] font-mono-num bg-[#070A0F] border border-white/10 rounded text-[#E5C158]"
                >
                  {envName}
                </code>
              ))}
            </div>
          </div>
        </div>

        {/* Quick Local Activation Box */}
        <div className="w-full lg:w-[390px] shrink-0 bg-[#070A0F]/80 border border-white/10 rounded-xl p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#E5C158]">
            <KeyRound className="w-3.5 h-3.5" />
            <span>
              {isAr
                ? 'تفعيل سريع على هذا الجهاز (localStorage)'
                : 'Quick Device Activation (localStorage)'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <input
                type={showKey ? 'text' : 'password'}
                dir="ltr"
                value={keyInput}
                onChange={(e) => {
                  setKeyInput(e.target.value);
                  if (inputError) setInputError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSaveAndActivate();
                  }
                }}
                placeholder="AIza..."
                aria-label={isAr ? 'مفتاح Gemini API' : 'Gemini API Key'}
                className="w-full min-h-[38px] pl-3 pr-9 rounded-lg bg-[#0D131F] border border-white/15 text-xs font-mono-num text-[#F8FAFC] focus:outline-none focus:border-[#D4AF37]"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? (isAr ? 'إخفاء المفتاح' : 'Hide key') : (isAr ? 'إظهار المفتاح' : 'Show key')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer p-1"
              >
                {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>

            <button
              type="button"
              onClick={handleSaveAndActivate}
              className="min-h-[38px] px-3.5 rounded-lg bg-[#D4AF37] hover:bg-[#E5C158] text-[#070A0F] font-bold text-xs inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{isAr ? 'حفظ وتفعيل' : 'Save & Activate'}</span>
            </button>
          </div>
          {inputError && (
            <p className="text-[11px] text-[#FCA5A5]">{inputError}</p>
          )}
        </div>
      </div>
    </div>
  );
}
