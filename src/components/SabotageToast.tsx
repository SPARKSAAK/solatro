import React, { useEffect, useState } from 'react';
import { ShieldAlert, X, Zap } from 'lucide-react';
import { SabotageNotice } from '../game/types';

const AUTO_DISMISS_MS = 3800;

export function SabotageToast({
  notice,
  onDismiss,
  placement = 'top-center',
}: {
  notice: SabotageNotice | null;
  onDismiss: () => void;
  placement?: 'top-center' | 'bottom-right';
}) {
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (!notice || paused) return;
    const id = window.setTimeout(onDismiss, AUTO_DISMISS_MS);
    return () => window.clearTimeout(id);
  }, [notice, paused, onDismiss]);

  useEffect(() => {
    setPaused(false);
  }, [notice?.id]);

  if (!notice) return null;

  const incoming = notice.incoming;
  const posClass =
    placement === 'bottom-right'
      ? 'fixed bottom-4 right-4 z-50 w-[min(92vw,390px)] animate-modal-rise'
      : 'fixed top-4 left-1/2 z-50 w-[min(92vw,420px)] animate-sabotage-banner';

  return (
    <div
      key={notice.id}
      role={incoming ? 'alert' : 'status'}
      aria-live={incoming ? 'assertive' : 'polite'}
      data-testid="sabotage-toast"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={`${posClass} overflow-hidden rounded-[13px] border shadow-[0_18px_46px_-10px_rgba(0,0,0,0.85)] ${
        incoming
          ? 'bg-gradient-to-r from-[#36161B] via-[#261420] to-[#1A1629] border-[#E05A5A]/75'
          : 'bg-gradient-to-r from-[#2D2016] via-[#1D2436] to-[#152036] border-[#E6B84C]/70'
      }`}
    >
      {/* Subtle animated sheen sweep (compositor-only) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-transparent via-white/18 to-transparent animate-sabotage-sheen"
      />

      <div className="relative z-10 flex items-start gap-3 px-4 py-3">
        <div
          className={`w-9 h-9 rounded-[9px] flex items-center justify-center shrink-0 border ${
            incoming
              ? 'bg-[#4B1D24] border-[#E05A5A]/60 text-[#FF9B9B]'
              : 'bg-[#362815] border-[#E6B84C]/55 text-[#F2D27E]'
          }`}
        >
          {incoming ? (
            <ShieldAlert className="w-4.5 h-4.5" aria-hidden="true" />
          ) : (
            <Zap className="w-4.5 h-4.5" aria-hidden="true" />
          )}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`text-[13px] font-extrabold tracking-[0.06em] uppercase ${
                incoming ? 'text-[#FFC5C5]' : 'text-[#F2D27E]'
              }`}
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Sabotage Applied
            </span>
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-mono font-bold border whitespace-nowrap ${
                incoming
                  ? 'bg-[#5A1F28] border-[#E05A5A]/60 text-[#FFDCDC]'
                  : 'bg-[#3C2D16] border-[#E6B84C]/55 text-[#FFE8A3]'
              }`}
            >
              {notice.effectLabel}
            </span>
          </div>
          <p className="text-[12px] text-[#DCE4F0]/90 mt-0.5 leading-snug">
            {notice.detail}
          </p>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss sabotage notice"
          className="w-7 h-7 rounded-[7px] flex items-center justify-center text-[#B7C6DD] hover:text-[#FBF8F1] hover:bg-white/10 transition-colors cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Drain indicator bar */}
      <div
        aria-hidden="true"
        className={`h-[3px] w-full origin-left animate-sabotage-drain ${
          paused ? 'animate-sabotage-drain-paused' : ''
        } ${incoming ? 'bg-[#E05A5A]' : 'bg-[#E6B84C]'}`}
      />
    </div>
  );
}
