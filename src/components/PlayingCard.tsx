import React from 'react';
import { Card, isRedSuit, RANK_LABEL, Suit, SUIT_LABEL } from '../game/types';

export function SuitIcon({
  suit,
  className = 'w-4 h-4',
}: {
  suit: Suit;
  className?: string;
}) {
  switch (suit) {
    case 'spades':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12 2.2C9.5 6 4 9.7 4 14.1c0 2.5 1.9 4.4 4.3 4.4 1.3 0 2.4-.5 3.1-1.3-.1 1.6-.7 3.1-1.8 4.1-.2.2-.1.5.2.5h4.4c.3 0 .4-.3.2-.5-1.1-1-1.7-2.5-1.8-4.1.7.8 1.8 1.3 3.1 1.3 2.4 0 4.3-1.9 4.3-4.4C20 9.7 14.5 6 12 2.2z" />
        </svg>
      );
    case 'hearts':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12 21.2c-.3 0-.6-.1-.8-.3C7.2 17.5 3 13.7 3 9.2 3 6.2 5.3 4 8.1 4c1.6 0 3 .7 3.9 1.9C12.9 4.7 14.3 4 15.9 4 18.7 4 21 6.2 21 9.2c0 4.5-4.2 8.3-8.2 11.7-.2.2-.5.3-.8.3z" />
        </svg>
      );
    case 'diamonds':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12 2.4L20.6 12 12 21.6 3.4 12 12 2.4z" />
        </svg>
      );
    case 'clubs':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12 2.6a3.9 3.9 0 0 0-3.4 5.8A3.9 3.9 0 1 0 11 15.6c-.1 1.6-.6 3.2-1.7 4.4-.2.2-.1.6.2.6h5c.3 0 .4-.4.2-.6-1.1-1.2-1.6-2.8-1.7-4.4a3.9 3.9 0 1 0 2.4-7.2A3.9 3.9 0 0 0 12 2.6z" />
        </svg>
      );
  }
}

export function JokerEmblem({ className = 'w-10 h-10' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      {/* Three-point jester crown */}
      <path
        d="M9 31L12.5 14L20.5 22L24 10L27.5 22L35.5 14L39 31H9Z"
        fill="#E6B84C"
        fillOpacity="0.16"
        stroke="#B8861E"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <circle cx="12.5" cy="12" r="2.6" fill="#E6B84C" stroke="#B8861E" strokeWidth="1.5" />
      <circle cx="24" cy="8.5" r="3" fill="#E6B84C" stroke="#B8861E" strokeWidth="1.5" />
      <circle cx="35.5" cy="12" r="2.6" fill="#E6B84C" stroke="#B8861E" strokeWidth="1.5" />
      <rect x="9" y="32" width="30" height="4.5" rx="2" fill="#B8861E" />
      <path d="M24 21L27 25L24 29L21 25L24 21Z" fill="#B8861E" />
    </svg>
  );
}

interface PlayingCardProps {
  card: Card;
  selected?: boolean;
  /** Subtle indicator that this card directly contributes to the evaluated hand */
  isScoring?: boolean;
  /** Disabled when selection is full and this card is not selected */
  disabled?: boolean;
  onClick?: () => void;
  /** Compact variant for preview strips / title fan */
  size?: 'sm' | 'md' | 'lg';
  /** Wild label shown on Joker when actively assigned in hand preview */
  wildAsLabel?: string | null;
  className?: string;
  dealDelayMs?: number;
  isDealing?: boolean;
  isDiscarding?: boolean;
  isPlaying?: boolean;
  style?: React.CSSProperties;
}

const SIZE_CLASSES = {
  sm: {
    box: 'w-[56px] h-[80px] rounded-[7px]',
    rank: 'text-[13px]',
    cornerSuit: 'w-[10px] h-[10px]',
    centerSuit: 'w-[22px] h-[22px]',
    padding: 'p-1.5',
    jokerEmblem: 'w-7 h-7',
    jokerLabel: 'text-[8px]',
  },
  md: {
    box: 'w-[64px] h-[92px] sm:w-[88px] sm:h-[126px] md:w-[98px] md:h-[140px] rounded-[8px] sm:rounded-[10px]',
    rank: 'text-[14px] sm:text-[18px] md:text-[21px]',
    cornerSuit: 'w-[9px] h-[9px] sm:w-[13px] sm:h-[13px]',
    centerSuit: 'w-[22px] h-[22px] sm:w-[32px] sm:h-[32px] md:w-[36px] md:h-[36px]',
    padding: 'p-1.5 sm:p-2 md:p-2.5',
    jokerEmblem: 'w-7 h-7 sm:w-11 sm:h-11',
    jokerLabel: 'text-[8px] sm:text-[10px]',
  },
  lg: {
    box: 'w-[104px] h-[148px] rounded-[11px]',
    rank: 'text-[22px]',
    cornerSuit: 'w-[14px] h-[14px]',
    centerSuit: 'w-[40px] h-[40px]',
    padding: 'p-2.5',
    jokerEmblem: 'w-12 h-12',
    jokerLabel: 'text-[10px]',
  },
};

export function PlayingCard({
  card,
  selected = false,
  isScoring = false,
  disabled = false,
  onClick,
  size = 'md',
  wildAsLabel = null,
  className = '',
  dealDelayMs = 0,
  isDealing = false,
  isDiscarding = false,
  isPlaying = false,
  style,
}: PlayingCardProps) {
  const s = SIZE_CLASSES[size];

  const animationClass = isPlaying
    ? 'animate-card-play'
    : isDiscarding
      ? 'animate-card-discard'
      : isDealing
        ? 'animate-card-deal'
        : '';

  const motionStyle: React.CSSProperties = {
    ...(isDealing && dealDelayMs > 0 ? { animationDelay: `${dealDelayMs}ms` } : {}),
    ...style,
  };

  if (card.isJoker) {
    const label = selected
      ? `Joker wildcard, selected${wildAsLabel ? `, playing as ${wildAsLabel}` : ''}`
      : 'Joker wildcard, click to include in hand';

    const jokerClasses = [
      'relative shrink-0 select-none text-left transition-transform duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E6B84C] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1221]',
      s.box,
      'bg-gradient-to-b from-[#FCF7E8] via-[#F6EEDB] to-[#EDE0C2] border',
      selected
        ? 'border-[#E6B84C] -translate-y-4 playing-card-selected-shadow'
        : 'border-[#C99B30]/75 joker-card-shadow',
      onClick && !disabled ? 'hover:-translate-y-2 cursor-pointer' : '',
      disabled && !selected ? 'opacity-55 cursor-not-allowed' : !onClick ? 'cursor-default' : '',
      animationClass,
      className,
    ].join(' ');

    const jokerInner = (
      <div className={`w-full h-full flex flex-col justify-between ${s.padding}`}>
        <div className="flex items-start justify-between leading-none">
          <span className="font-mono font-bold text-[#8A6112] tracking-tight text-[10px] sm:text-[12px]">
            W
          </span>
          <span className={`${s.jokerLabel} font-semibold tracking-wider text-[#8A6112]/85`}>
            WILD
          </span>
        </div>

        <div className="flex flex-col items-center justify-center flex-1 -mt-1">
          <JokerEmblem className={s.jokerEmblem} />
          <span className={`${s.jokerLabel} font-bold tracking-[0.14em] text-[#7D570F] mt-0.5`}>
            JOKER
          </span>
          {wildAsLabel && (
            <span className="mt-0.5 text-[10px] font-mono font-semibold text-[#182235] bg-[#E6B84C]/35 px-1.5 py-0.5 rounded-[4px] leading-none">
              {wildAsLabel}
            </span>
          )}
        </div>

        <div className="flex justify-end leading-none">
          <span className="font-mono font-bold text-[#8A6112] tracking-tight text-[10px] sm:text-[12px] rotate-180">
            W
          </span>
        </div>
      </div>
    );

    if (!onClick) {
      return (
        <div style={motionStyle} data-card-id={card.id} className={jokerClasses}>
          {jokerInner}
        </div>
      );
    }

    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-pressed={selected}
        aria-label={label}
        data-card-id={card.id}
        data-selected={selected ? 'true' : 'false'}
        style={motionStyle}
        className={jokerClasses}
      >
        {jokerInner}
      </button>
    );
  }

  const red = isRedSuit(card.suit);
  const inkColor = red ? 'text-[#C42E2E]' : 'text-[#182235]';
  const rankText = RANK_LABEL[card.rank];
  const ariaName = `${rankText === 'A' ? 'Ace' : rankText === 'K' ? 'King' : rankText === 'Q' ? 'Queen' : rankText === 'J' ? 'Jack' : rankText} of ${SUIT_LABEL[card.suit]}${selected ? ', selected' : ''}`;

  const interactiveClasses = onClick
    ? disabled && !selected
      ? 'opacity-50 cursor-not-allowed'
      : 'cursor-pointer hover:-translate-y-2.5 active:scale-[0.98]'
    : 'cursor-default';

  const elevationClasses = selected
    ? '-translate-y-5 playing-card-selected-shadow border-[#E6B84C]'
    : 'playing-card-shadow border-[#E0D7C7]';

  const content = (
    <div className={`w-full h-full flex flex-col justify-between ${s.padding} relative`}>
      {/* Subtle scoring corner dot when selected and contributing to best hand */}
      {selected && isScoring && (
        <span
          aria-hidden="true"
          className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#D9A32B]"
        />
      )}

      {/* Top-left rank & suit */}
      <div className={`flex flex-col items-start leading-none ${inkColor}`}>
        <span
          className={`${s.rank} font-bold tracking-[-0.04em] tabular-nums`}
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {rankText}
        </span>
        <SuitIcon suit={card.suit} className={`${s.cornerSuit} mt-0.5`} />
      </div>

      {/* Center crisp suit emblem */}
      <div className={`flex items-center justify-center flex-1 ${inkColor}`}>
        <SuitIcon suit={card.suit} className={`${s.centerSuit} opacity-95`} />
      </div>

      {/* Bottom-right mirrored rank & suit */}
      <div className={`flex flex-col items-end leading-none rotate-180 self-end ${inkColor}`}>
        <span
          className={`${s.rank} font-bold tracking-[-0.04em] tabular-nums`}
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {rankText}
        </span>
        <SuitIcon suit={card.suit} className={`${s.cornerSuit} mt-0.5`} />
      </div>
    </div>
  );

  if (!onClick) {
    return (
      <div
        style={motionStyle}
        data-card-id={card.id}
        className={[
          'relative shrink-0 select-none bg-[#FBF8F1] border',
          s.box,
          elevationClasses,
          animationClass,
          className,
        ].join(' ')}
      >
        {content}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled && !selected}
      aria-pressed={selected}
      aria-label={ariaName}
      data-card-id={card.id}
      data-selected={selected ? 'true' : 'false'}
      style={motionStyle}
      className={[
        'relative shrink-0 select-none bg-[#FBF8F1] border text-left transition-transform duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E6B84C] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1221]',
        s.box,
        elevationClasses,
        interactiveClasses,
        animationClass,
        className,
      ].join(' ')}
    >
      {content}
    </button>
  );
}

/** Tactile face-down deck card for the draw stack. */
export function CardBack({
  count,
  className = '',
}: {
  count?: number;
  className?: string;
}) {
  return (
    <div
      className={`relative w-[60px] h-[86px] sm:w-[70px] sm:h-[100px] rounded-[9px] bg-[#16233B] border border-[#2C3F63] p-1.5 select-none shadow-[0_6px_16px_-4px_rgba(4,8,18,0.65)] ${className}`}
      aria-label={typeof count === 'number' ? `${count} cards remaining in deck` : 'Deck'}
    >
      <div className="w-full h-full rounded-[5px] border border-[#E6B84C]/35 flex items-center justify-center relative overflow-hidden bg-[#111C31]">
        {/* Crisp geometric diamond lattice */}
        <svg className="absolute inset-0 w-full h-full opacity-25" viewBox="0 0 60 88" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 22L30 0L60 22L30 44Z" stroke="#E6B84C" strokeWidth="0.7" fill="none" />
          <path d="M0 66L30 44L60 66L30 88Z" stroke="#E6B84C" strokeWidth="0.7" fill="none" />
          <path d="M30 0V88M0 44H60" stroke="#E6B84C" strokeWidth="0.4" opacity="0.5" />
        </svg>
        {typeof count === 'number' ? (
          <div className="relative z-10 flex flex-col items-center">
            <span className="font-mono font-bold text-[17px] sm:text-[19px] leading-none text-[#F1EDE4] tabular-nums">
              {count}
            </span>
            <span className="text-[9px] tracking-[0.12em] text-[#9FB0CB] mt-1 font-medium">
              LEFT
            </span>
          </div>
        ) : (
          <div className="relative z-10 w-3 h-3 rotate-45 border border-[#E6B84C]/70" />
        )}
      </div>
    </div>
  );
}
