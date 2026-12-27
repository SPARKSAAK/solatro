import React, { useEffect, useId, useRef, useState } from 'react';
import { Bot, Check, Copy, RefreshCw, Swords, Trophy, Users, X, Zap } from 'lucide-react';
import { generateRoomCode } from '../game/engine';
import { sound } from '../game/audio';
import { DuelOpponentType, MatchConfig, SEVEN_ROUND_LIMIT } from '../game/types';

function copyTextFallback(text: string): boolean {
  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const field = Object.assign(document.createElement('textarea'), { value: text });
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

export function RoomModal({
  open,
  initialConfig,
  onClose,
  onCreate,
}: {
  open: boolean;
  initialConfig: MatchConfig;
  onClose: () => void;
  onCreate: (config: MatchConfig) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const roomNameId = useId();
  const sevenRoundId = useId();
  const duelId = useId();
  const lastAnnouncementRef = useRef('');
  const copyTimerRef = useRef<number | null>(null);

  const [roomName, setRoomName] = useState(initialConfig.roomName);
  const [roomCode, setRoomCode] = useState(initialConfig.roomCode);
  const [sevenRoundMatch, setSevenRoundMatch] = useState(initialConfig.sevenRoundMatch);
  const [singleDeckDuel, setSingleDeckDuel] = useState(initialConfig.singleDeckDuel);
  const [opponentType, setOpponentType] = useState<DuelOpponentType>(initialConfig.opponentType);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [copyAnnouncement, setCopyAnnouncement] = useState('');

  useEffect(() => {
    if (open) {
      setRoomName(initialConfig.roomName);
      setRoomCode(initialConfig.roomCode);
      setSevenRoundMatch(initialConfig.sevenRoundMatch);
      setSingleDeckDuel(initialConfig.singleDeckDuel);
      setOpponentType(initialConfig.opponentType);
      setCopyStatus('idle');
      setCopyAnnouncement('');
    }
  }, [open, initialConfig]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Light dismiss fallback for browsers lacking closedby="any"
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    let pressedOutside = false;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e) && dialog.open) {
        dialog.close();
      }
      pressedOutside = false;
    };
    const onCloseEvent = () => {
      dialog.returnValue = '';
      onClose();
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    dialog.addEventListener('close', onCloseEvent);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
      dialog.removeEventListener('close', onCloseEvent);
    };
  }, [onClose]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleCopyCode = async () => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(roomCode);
      ok = true;
    } catch {
      try {
        ok = copyTextFallback(roomCode);
      } catch {
        ok = false;
      }
    }
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    setCopyStatus(ok ? 'copied' : 'failed');
    let msg = ok ? `Copied ${roomCode}` : 'Copy failed';
    if (msg === lastAnnouncementRef.current) msg += '\u00A0';
    lastAnnouncementRef.current = msg;
    setCopyAnnouncement('');
    requestAnimationFrame(() => setCopyAnnouncement(msg));
    if (ok) sound.chipClink(0, 1.15);
    copyTimerRef.current = window.setTimeout(() => {
      setCopyStatus('idle');
      setCopyAnnouncement('');
    }, 2000);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sound.chipClink(0, 1.0);
    onCreate({
      roomName: roomName.trim() || 'High-Stakes Table',
      roomCode,
      sevenRoundMatch,
      singleDeckDuel,
      opponentType,
    });
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="solatro-dialog"
      data-testid="room-creation-modal"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="w-full rounded-[18px] bg-[#152036] border border-[#2A3B5B] shadow-[0_28px_70px_-14px_rgba(0,0,0,0.85)] overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-[#24334F] bg-[#111B2F]">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.14em] text-[#E6B84C] uppercase">
              Table Setup
            </p>
            <h1
              id={titleId}
              className="text-[22px] font-extrabold text-[#FBF8F1] leading-tight mt-0.5 tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Create Match Room
            </h1>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close room creation modal"
            className="w-9 h-9 rounded-[8px] flex items-center justify-center text-[#9FB0CB] hover:text-[#FBF8F1] hover:bg-[#1E2C47] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Room Name & Code */}
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-end">
            <div>
              <label
                htmlFor={roomNameId}
                className="block text-[12px] font-medium text-[#9FB0CB] mb-1.5"
              >
                Room Name
              </label>
              <input
                id={roomNameId}
                type="text"
                autoFocus
                maxLength={32}
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder="High-Stakes Table"
                className="w-full px-3.5 py-2.5 rounded-[10px] bg-[#0D1526] border border-[#2C3F63] text-[#FBF8F1] text-[14px] placeholder-[#5F7394] focus:outline-none focus:border-[#E6B84C] focus:ring-1 focus:ring-[#E6B84C]"
              />
            </div>

            <div className="flex flex-col">
              <span className="text-[12px] font-medium text-[#9FB0CB] mb-1.5">Room Code</span>
              <div className="relative flex items-center gap-1.5 px-3 py-2 rounded-[10px] bg-[#0D1526] border border-[#2C3F63]">
                <span
                  className="font-mono font-bold text-[14px] text-[#E6B84C] tracking-wider tabular-nums"
                  data-testid="room-code-display"
                >
                  {roomCode}
                </span>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  aria-label={`Copy room code ${roomCode}`}
                  className="min-w-7 min-h-7 rounded-[6px] flex items-center justify-center text-[#9FB0CB] hover:text-[#FBF8F1] hover:bg-[#1B2843] transition-colors cursor-pointer"
                >
                  {copyStatus === 'copied' ? (
                    <Check className="w-3.5 h-3.5 text-[#5BD68A]" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRoomCode(generateRoomCode());
                    sound.cardFlip(1.1);
                  }}
                  aria-label="Generate new room code"
                  title="New code"
                  className="min-w-7 min-h-7 rounded-[6px] flex items-center justify-center text-[#9FB0CB] hover:text-[#FBF8F1] hover:bg-[#1B2843] transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <span
                  role="status"
                  className={`absolute -top-6 right-0 text-[11px] font-medium px-2 py-0.5 rounded bg-[#1D2A44] border border-[#E6B84C]/40 text-[#F2D27E] transition-opacity duration-150 pointer-events-none whitespace-nowrap ${
                    copyAnnouncement ? 'opacity-100' : 'opacity-0'
                  }`}
                >
                  {copyAnnouncement}
                </span>
              </div>
            </div>
          </div>

          {/* Match Format Toggles */}
          <div className="space-y-3">
            {/* 7-Round Match Toggle */}
            <label
              htmlFor={sevenRoundId}
              className={`flex items-center justify-between gap-4 p-4 rounded-[12px] border cursor-pointer transition-colors ${
                sevenRoundMatch
                  ? 'bg-[#192640] border-[#E6B84C]/55'
                  : 'bg-[#101829] border-[#24334F] hover:border-[#344970]'
              }`}
            >
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-[9px] bg-[#1D2C49] border border-[#2E4266] flex items-center justify-center shrink-0 mt-0.5">
                  <Trophy
                    className={`w-4.5 h-4.5 ${sevenRoundMatch ? 'text-[#E6B84C]' : 'text-[#8FA2C1]'}`}
                    aria-hidden="true"
                  />
                </div>
                <div>
                  <span
                    className="block text-[14px] font-bold text-[#FBF8F1]"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    7-Round Match
                  </span>
                  <span className="block text-[12px] text-[#9FB0CB] mt-0.5 leading-snug">
                    Sprint to clear Round {SEVEN_ROUND_LIMIT} for victory instead of endless escalation.
                  </span>
                </div>
              </div>

              <span className="relative inline-flex items-center shrink-0">
                <input
                  id={sevenRoundId}
                  type="checkbox"
                  role="switch"
                  data-testid="toggle-seven-round"
                  checked={sevenRoundMatch}
                  onChange={(e) => {
                    setSevenRoundMatch(e.target.checked);
                    sound.cardFlip(e.target.checked ? 1.16 : 0.9);
                  }}
                  className="sr-only"
                  {...({ switch: '' } as Record<string, string>)}
                />
                <span className="solatro-switch-track" aria-hidden="true">
                  <span className="solatro-switch-thumb" />
                </span>
              </span>
            </label>

            {/* Single-Deck 2-Player Duel Toggle */}
            <label
              htmlFor={duelId}
              className={`flex items-center justify-between gap-4 p-4 rounded-[12px] border cursor-pointer transition-colors ${
                singleDeckDuel
                  ? 'bg-[#192640] border-[#E6B84C]/55'
                  : 'bg-[#101829] border-[#24334F] hover:border-[#344970]'
              }`}
            >
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-[9px] bg-[#1D2C49] border border-[#2E4266] flex items-center justify-center shrink-0 mt-0.5">
                  <Swords
                    className={`w-4.5 h-4.5 ${singleDeckDuel ? 'text-[#E6B84C]' : 'text-[#8FA2C1]'}`}
                    aria-hidden="true"
                  />
                </div>
                <div>
                  <span
                    className="block text-[14px] font-bold text-[#FBF8F1]"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    Single-Deck 2-Player Duel
                  </span>
                  <span className="block text-[12px] text-[#9FB0CB] mt-0.5 leading-snug">
                    Both players draw from one shared 54-card deck per round and trade Sabotage plays.
                  </span>
                </div>
              </div>

              <span className="relative inline-flex items-center shrink-0">
                <input
                  id={duelId}
                  type="checkbox"
                  role="switch"
                  data-testid="toggle-single-deck-duel"
                  checked={singleDeckDuel}
                  onChange={(e) => {
                    setSingleDeckDuel(e.target.checked);
                    sound.cardFlip(e.target.checked ? 1.16 : 0.9);
                  }}
                  className="sr-only"
                  {...({ switch: '' } as Record<string, string>)}
                />
                <span className="solatro-switch-track" aria-hidden="true">
                  <span className="solatro-switch-thumb" />
                </span>
              </span>
            </label>

            {/* Opponent Mode Selector when Duel is enabled */}
            {singleDeckDuel && (
              <div className="grid grid-cols-2 gap-2.5 pl-1 pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setOpponentType('bot');
                    sound.cardFlip(1.05);
                  }}
                  aria-pressed={opponentType === 'bot'}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-[10px] text-[13px] font-semibold border transition-colors cursor-pointer ${
                    opponentType === 'bot'
                      ? 'bg-[#223354] border-[#E6B84C]/65 text-[#FBF8F1]'
                      : 'bg-[#0F1729] border-[#24334F] text-[#9FB0CB] hover:text-[#FBF8F1]'
                  }`}
                >
                  <Bot className="w-4 h-4 text-[#E6B84C]" aria-hidden="true" />
                  <span>vs Rival Bot</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpponentType('local');
                    sound.cardFlip(1.05);
                  }}
                  aria-pressed={opponentType === 'local'}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-[10px] text-[13px] font-semibold border transition-colors cursor-pointer ${
                    opponentType === 'local'
                      ? 'bg-[#223354] border-[#E6B84C]/65 text-[#FBF8F1]'
                      : 'bg-[#0F1729] border-[#24334F] text-[#9FB0CB] hover:text-[#FBF8F1]'
                  }`}
                >
                  <Users className="w-4 h-4 text-[#E6B84C]" aria-hidden="true" />
                  <span>Local 2P Duel</span>
                </button>
              </div>
            )}
          </div>

          {/* Rules Summary Strip */}
          <div className="flex flex-wrap items-center gap-2 px-3.5 py-2.5 rounded-[10px] bg-[#0D1526] border border-[#22324D] text-[12px] text-[#9FB0CB]">
            <Zap className="w-3.5 h-3.5 text-[#E6B84C] shrink-0" aria-hidden="true" />
            <span>
              {sevenRoundMatch ? `${SEVEN_ROUND_LIMIT}-Round Match` : 'Endless Run'}
              {' · '}
              {singleDeckDuel
                ? `2P Single-Deck (${opponentType === 'bot' ? 'vs Bot' : 'Pass & Play'}) · Sabotage ON`
                : 'Solo Table · 54-card deck'}
            </span>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="px-4 py-2.5 rounded-[10px] text-[14px] font-medium text-[#9FB0CB] hover:text-[#FBF8F1] hover:bg-[#1E2C47] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="create-room-submit"
              className="px-6 py-2.5 rounded-[10px] bg-[#E6B84C] text-[#0B1221] font-bold text-[14px] shadow-[0_3px_0_#B88A26] hover:bg-[#F0C764] active:translate-y-[1px] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBF8F1]"
            >
              Create &amp; Start
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
