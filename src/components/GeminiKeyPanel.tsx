import React, { useState } from 'react';
import { Check, Eye, EyeOff, KeyRound, Trash2, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext.tsx';
import {
  clearBrowserGeminiApiKey,
  GEMINI_LOCAL_STORAGE_KEY,
  resolveBrowserGeminiApiKey,
  saveBrowserGeminiApiKey,
} from '../lib/geminiBrowser.ts';

interface GeminiKeyPanelProps {
  open: boolean;
  onClose: () => void;
  onSaved?: () => void;
}

export function GeminiKeyPanel({ open, onClose, onSaved }: GeminiKeyPanelProps) {
  const { language } = useApp();
  const isAr = language === 'ar';

  const [keyInput, setKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  if (!open) return null;

  const { source } = resolveBrowserGeminiApiKey();
  let hasStoredLocal = false;
  try {
    hasStoredLocal = Boolean(localStorage.getItem(GEMINI_LOCAL_STORAGE_KEY));
  } catch {
    hasStoredLocal = false;
  }

  const handleSave = () => {
    const cleaned = keyInput.trim();
    if (!cleaned) {
      setFeedback({
        type: 'err',
        text: isAr ? 'يرجى إدخال المفتاح قبل الحفظ.' : 'Please enter a key before saving.',
      });
      return;
    }

    try {
      saveBrowserGeminiApiKey(cleaned);
      setKeyInput('');
      setFeedback({
        type: 'ok',
        text: isAr ? 'تم حفظ المفتاح وتفعيله بنجاح.' : 'Key saved and activated.',
      });
      onSaved?.();
      onClose();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Storage error',
      });
    }
  };

  const handleClear = () => {
    clearBrowserGeminiApiKey();
    setKeyInput('');
    setFeedback({
      type: 'ok',
      text: isAr ? 'تم مسح المفتاح المحفوظ محلياً.' : 'Saved browser key removed.',
    });
  };

  return (
    <div className="bg-[#0D131F] border border-[#D4AF37]/35 rounded-2xl p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-[#E5C158]">
          <KeyRound className="w-4 h-4" />
          <span>{isAr ? 'إعداد مفتاح Gemini' : 'Gemini Key Settings'}</span>
          {source !== 'none' && (
            <span className="px-2 py-0.5 rounded bg-[#10B981]/15 text-[#10B981] text-[10px] font-semibold">
              {source === 'localStorage'
                ? isAr
                  ? 'مفعّل محلياً'
                  : 'Local Active'
                : isAr
                  ? 'مفعّل تلقائياً'
                  : 'Env Active'}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={isAr ? 'إغلاق' : 'Close'}
          className="p-1 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-white/5 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <p className="text-xs text-slate-400 leading-relaxed">
        {isAr
          ? 'أدخل مفتاح Gemini لحفظه في المتصفح وتفعيل المحلل مباشرة دون إعادة نشر.'
          : 'Enter a Gemini key to save in your browser and activate the analyzer immediately.'}
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <input
            type={showKey ? 'text' : 'password'}
            dir="ltr"
            value={keyInput}
            onChange={(e) => {
              setKeyInput(e.target.value);
              if (feedback) setFeedback(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSave();
              }
            }}
            placeholder={isAr ? 'الصق مفتاح Gemini هنا...' : 'Paste Gemini key here...'}
            className="w-full min-h-[38px] pl-3 pr-9 rounded-xl bg-[#070A0F] border border-white/15 text-xs font-mono-num text-[#F8FAFC] focus:outline-none focus:border-[#D4AF37]"
          />
          <button
            type="button"
            onClick={() => setShowKey((prev) => !prev)}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          </button>
        </div>

        <button
          type="button"
          onClick={handleSave}
          className="min-h-[38px] px-4 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#070A0F] font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Check className="w-3.5 h-3.5" />
          <span>{isAr ? 'حفظ' : 'Save'}</span>
        </button>

        {hasStoredLocal && (
          <button
            type="button"
            onClick={handleClear}
            className="min-h-[38px] px-3 rounded-xl border border-[#EF4444]/35 bg-[#EF4444]/10 hover:bg-[#EF4444]/20 text-[#FCA5A5] font-semibold text-xs inline-flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{isAr ? 'مسح' : 'Clear'}</span>
          </button>
        )}
      </div>

      {feedback && (
        <div
          className={`text-xs ${
            feedback.type === 'ok' ? 'text-[#10B981]' : 'text-[#FCA5A5]'
          }`}
        >
          {feedback.text}
        </div>
      )}
    </div>
  );
}
