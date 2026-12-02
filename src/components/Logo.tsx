import React from 'react';

export function MourLogo({
  compact = false,
  showSubtitle = false,
}: {
  compact?: boolean;
  showSubtitle?: boolean;
}) {
  return (
    <div className="inline-flex items-center gap-2.5 sm:gap-3 shrink-0 select-none">
      {/* Faceted Interlocking Geometric Gold M Emblem */}
      <div className="relative w-10 h-10 sm:w-11 sm:h-11 flex items-center justify-center shrink-0">
        <svg
          viewBox="0 0 64 64"
          className="w-full h-full drop-shadow-[0_2px_10px_rgba(212,175,55,0.35)]"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="mourGoldA" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFE48F" />
              <stop offset="50%" stopColor="#E2B23B" />
              <stop offset="100%" stopColor="#A97914" />
            </linearGradient>
            <linearGradient id="mourGoldB" x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#FFF0B8" />
              <stop offset="55%" stopColor="#D4AF37" />
              <stop offset="100%" stopColor="#8E620C" />
            </linearGradient>
          </defs>
          {/* Outer sharp M ribbon */}
          <path
            d="M8 50 L8 15 L17 9 L32 25 L47 9 L56 15 L56 50 L47 45 L47 22 L32 37 L17 22 L17 45 Z"
            fill="url(#mourGoldA)"
          />
          {/* Inner interlocking V chevron */}
          <path
            d="M21 38 L32 49 L43 38 L43 47 L32 58 L21 47 Z"
            fill="url(#mourGoldB)"
          />
        </svg>
      </div>

      {!compact && (
        <div className="flex flex-col items-start min-w-0">
          <span
            dir="ltr"
            className="text-[17px] sm:text-xl font-bold tracking-tight text-[#F8FAFC] whitespace-nowrap leading-none"
          >
            Mouri<span className="text-[#EAB949]">Trading</span>
          </span>
          {showSubtitle && (
            <span
              dir="ltr"
              className="text-[10px] sm:text-[11px] text-slate-300/85 font-normal tracking-wide whitespace-nowrap mt-1 leading-none"
            >
              Smart Market Analysis
            </span>
          )}
        </div>
      )}
    </div>
  );
}
