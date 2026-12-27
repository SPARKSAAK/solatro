import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  ExternalLink,
  Plus,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  BotDifficulty,
  isValidRoomCode,
  normalizeRoomCode,
} from '../game/showdownTypes';
import {
  ensureAnonymousSession,
  isSupabaseConfigured,
  loadSavedDisplayName,
  saveDisplayName,
  SUPABASE_DASHBOARD_AUTH_URL,
} from '../lib/supabase';

interface ShowdownEntryProps {
  initialRoomCode?: string;
  onBack: () => void;
  onEnteredSupabase: (
    mode: 'create' | 'join',
    userId: string,
    displayName: string,
    roomCode?: string,
    initialBots?: number,
    botDifficulty?: BotDifficulty
  ) => Promise<string | null>;
  onStartLocalBots: (
    displayName: string,
    botCount: number,
    botDifficulty: BotDifficulty
  ) => void;
}

export function ShowdownEntry({
  initialRoomCode = '',
  onBack,
  onEnteredSupabase,
  onStartLocalBots,
}: ShowdownEntryProps) {
  const [displayName, setDisplayName] = useState(() => loadSavedDisplayName());
  const [roomCode, setRoomCode] = useState(() => normalizeRoomCode(initialRoomCode));
  const [botCount, setBotCount] = useState(3);
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>('balanced');
  const [busy, setBusy] = useState<null | 'create' | 'join' | 'local'>(null);
  const [error, setError] = useState<string | null>(null);
  const [anonDisabledWarning, setAnonDisabledWarning] = useState(false);

  const validateName = (): string | null => {
    const trimmed = displayName.trim();
    if (!trimmed) return 'Enter a display name to jump in.';
    if (trimmed.length > 24) return 'Display name must be 24 characters or fewer.';
    return null;
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const nameErr = validateName();
    if (nameErr) {
      setError(nameErr);
      return;
    }
    setError(null);
    saveDisplayName(displayName);
    setBusy('create');

    const auth = await ensureAnonymousSession(displayName);
    if (auth.error || !auth.userId) {
      setBusy(null);
      if (auth.providerDisabled) {
        setAnonDisabledWarning(true);
        setError('Anonymous guest login is currently turned off in Supabase Auth. Toggle it on or launch a Local Bot Showdown below.');
      } else {
        setError(auth.error ?? 'Could not connect to multiplayer.');
      }
      return;
    }

    const createErr = await onEnteredSupabase('create', auth.userId, displayName.trim(), undefined, 0, botDifficulty);
    setBusy(null);
    if (createErr) setError(createErr);
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const nameErr = validateName();
    if (nameErr) {
      setError(nameErr);
      return;
    }
    const code = normalizeRoomCode(roomCode);
    if (!isValidRoomCode(code)) {
      setError('Room code must be exactly 4 uppercase letters (e.g. KQRT).');
      return;
    }
    setError(null);
    saveDisplayName(displayName);
    setBusy('join');

    const auth = await ensureAnonymousSession(displayName);
    if (auth.error || !auth.userId) {
      setBusy(null);
      if (auth.providerDisabled) {
        setAnonDisabledWarning(true);
        setError('Anonymous guest login is currently turned off in Supabase Auth. Toggle it on or launch a Local Bot Showdown below.');
      } else {
        setError(auth.error ?? 'Could not connect to multiplayer.');
      }
      return;
    }

    const joinErr = await onEnteredSupabase('join', auth.userId, displayName.trim(), code);
    setBusy(null);
    if (joinErr) setError(joinErr);
  };

  const handleQuickBots = async () => {
    const trimmed = displayName.trim() || 'Player 1';
    setError(null);
    saveDisplayName(trimmed);
    setBusy('local');

    if (isSupabaseConfigured && !anonDisabledWarning) {
      const auth = await ensureAnonymousSession(trimmed);
      if (auth.userId) {
        const createErr = await onEnteredSupabase(
          'create',
          auth.userId,
          trimmed,
          undefined,
          botCount,
          botDifficulty
        );
        setBusy(null);
        if (!createErr) return;
        setError(createErr);
        return;
      }
      if (auth.providerDisabled) {
        setAnonDisabledWarning(true);
      }
    }

    setBusy(null);
    onStartLocalBots(trimmed, botCount, botDifficulty);
  };

  return (
    <main className="min-h-screen w-full solatro-table-surface solatro-felt-grain flex flex-col justify-between px-4 py-6 sm:px-8 sm:py-8">
      <div className="max-w-3xl w-full mx-auto flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-[9px] bg-[#152036] border border-[#24334F] text-[13px] font-medium text-[#C6D2E4] hover:text-[#FBF8F1] hover:border-[#3A4F78] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Title</span>
        </button>

        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#101829] border border-[#24334F] text-[12px] text-[#9FB0CB]">
          {isSupabaseConfigured && !anonDisabledWarning ? (
            <>
              <Wifi className="w-3.5 h-3.5 text-[#5FC489]" aria-hidden="true" />
              <span>Supabase Ready</span>
            </>
          ) : (
            <>
              <WifiOff className="w-3.5 h-3.5 text-[#E6B84C]" aria-hidden="true" />
              <span>{anonDisabledWarning ? 'Local Bots Active' : 'Offline Mode'}</span>
            </>
          )}
        </div>
      </div>

      <div className="max-w-3xl w-full mx-auto my-auto py-6">
        <div className="rounded-[18px] bg-[#152036] border border-[#263756] p-6 sm:p-8 shadow-[0_24px_60px_-16px_rgba(0,0,0,0.75)] animate-modal-rise">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-6 border-b border-[#24334F]">
            <div>
              <p className="text-[12px] font-semibold tracking-[0.16em] text-[#E6B84C]">
                2–4 PLAYER MULTIPLAYER
              </p>
              <h1
                className="text-[28px] sm:text-[36px] font-extrabold text-[#FBF8F1] leading-tight mt-1 tracking-tight"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Solatro Showdown
              </h1>
              <p className="text-[13px] text-[#9FB0CB] mt-1">
                Zero-friction guest login · 4-letter room codes · Live hands, Boss rounds &amp; Sabotage draft
              </p>
            </div>
          </div>

          {/* Display Name */}
          <div className="mt-6">
            <label
              htmlFor="showdown-display-name"
              className="block text-[13px] font-semibold text-[#F1EDE4] mb-1.5"
            >
              Display Name <span className="text-[#E6B84C]" aria-hidden="true">*</span>
            </label>
            <input
              id="showdown-display-name"
              name="displayName"
              type="text"
              required
              maxLength={24}
              autoComplete="nickname"
              enterKeyHint="next"
              value={displayName}
              onChange={(e) => {
                setDisplayName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. Ace, Maya, RiverKing"
              className="w-full min-h-[48px] px-4 py-2.5 rounded-[10px] bg-[#0E1626] border border-[#2C3F63] text-[#FBF8F1] text-[16px] placeholder-[#647696] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E6B84C] focus-visible:border-[#E6B84C]"
            />
            <p className="text-[12px] text-[#7D90B0] mt-1.5">
              No password or email needed — joins as an anonymous guest session.
            </p>
          </div>

          {/* Warning if anonymous sign-in disabled */}
          {anonDisabledWarning && (
            <div
              role="status"
              className="mt-4 p-3.5 rounded-[10px] bg-[#2B2214] border border-[#E6B84C]/50 text-[13px] text-[#F4D996] flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#E6B84C]" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-semibold">Enable Anonymous Sign-Ins for live multi-device rooms</p>
                <p className="text-[12px] text-[#E8CFA0] leading-relaxed">
                  Your Supabase project schema &amp; RLS are ready, but Anonymous Sign-Ins are toggled off.
                  Turn it on in{' '}
                  <a
                    href={SUPABASE_DASHBOARD_AUTH_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="underline text-[#FBF8F1] inline-flex items-center gap-1 hover:text-[#E6B84C]"
                  >
                    Auth Providers
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>{' '}
                  or test immediately below in Local Bot Showdown mode (same rules &amp; state machine).
                </p>
              </div>
            </div>
          )}

          {/* Error banner */}
          {error && (
            <div
              role="alert"
              aria-live="assertive"
              className="mt-4 px-3.5 py-2.5 rounded-[9px] bg-[#361A1D] border border-[#C85A53]/70 text-[13px] text-[#F8D0CC]"
            >
              {error}
            </div>
          )}

          {/* Create / Join Room Grid */}
          <div className="grid sm:grid-cols-2 gap-4 mt-6">
            <form onSubmit={handleCreateRoom} className="p-4 rounded-[12px] bg-[#101829] border border-[#24334F] flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-[#E6B84C] text-[13px] font-semibold">
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Host a New Room</span>
                </div>
                <p className="text-[12px] text-[#9FB0CB] mt-1 leading-relaxed">
                  Generates a 4-letter uppercase code to share with friends — or fill seats with CPU bots inside the lobby.
                </p>
              </div>
              <button
                type="submit"
                disabled={busy !== null}
                data-testid="create-room-btn"
                className="w-full min-h-[46px] px-5 py-2.5 rounded-[9px] bg-[#E6B84C] text-[#0B1221] font-bold text-[14px] shadow-[0_3px_0_#B88A26] hover:bg-[#F0C764] active:translate-y-[1px] transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBF8F1]"
              >
                {busy === 'create' ? 'Creating…' : 'Create Room'}
              </button>
            </form>

            <form onSubmit={handleJoinRoom} className="p-4 rounded-[12px] bg-[#101829] border border-[#24334F] flex flex-col justify-between gap-3">
              <div>
                <label
                  htmlFor="showdown-room-code"
                  className="flex items-center gap-2 text-[#9FC0F5] text-[13px] font-semibold"
                >
                  <Users className="w-4 h-4" aria-hidden="true" />
                  <span>Join with Room Code</span>
                </label>
                <input
                  id="showdown-room-code"
                  name="roomCode"
                  type="text"
                  maxLength={4}
                  pattern="[A-Za-z]{4}"
                  autoCorrect="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  enterKeyHint="go"
                  value={roomCode}
                  onChange={(e) => {
                    setRoomCode(normalizeRoomCode(e.target.value));
                    if (error) setError(null);
                  }}
                  placeholder="KQRT"
                  className="mt-2 w-full min-h-[46px] px-4 py-2 rounded-[9px] bg-[#0B1221] border border-[#2C3F63] text-[#FBF8F1] font-mono text-[20px] font-bold tracking-[0.28em] text-center uppercase placeholder-[#4E6182] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E6B84C]"
                />
              </div>
              <button
                type="submit"
                disabled={busy !== null}
                data-testid="join-room-btn"
                className="w-full min-h-[46px] px-5 py-2.5 rounded-[9px] bg-[#1D2B46] border border-[#3A507B] text-[#FBF8F1] font-bold text-[14px] hover:bg-[#243554] transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E6B84C]"
              >
                {busy === 'join' ? 'Joining…' : 'Join Room'}
              </button>
            </form>
          </div>

          {/* Instant Solo vs Bots Strip */}
          <div className="mt-5 p-4 rounded-[12px] bg-[#101829]/90 border border-[#E6B84C]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-[14px] font-bold text-[#FBF8F1]">
                <Bot className="w-4 h-4 text-[#E6B84C]" aria-hidden="true" />
                <span>Instant Test vs CPU Bots</span>
              </div>
              <p className="text-[12px] text-[#9FB0CB]">
                Test a full 2–4 player Showdown match solo — no extra browser tabs needed.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1.5">
                <div className="inline-flex rounded-[7px] bg-[#0B1221] border border-[#24334F] p-0.5" role="group" aria-label="Number of CPU opponents">
                  {[1, 2, 3].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setBotCount(n)}
                      className={`px-2.5 py-1 text-[12px] font-semibold rounded-[5px] cursor-pointer transition-colors ${
                        botCount === n
                          ? 'bg-[#E6B84C] text-[#0B1221]'
                          : 'text-[#9FB0CB] hover:text-[#FBF8F1]'
                      }`}
                    >
                      {n + 1}P
                    </button>
                  ))}
                </div>
                <div className="inline-flex rounded-[7px] bg-[#0B1221] border border-[#24334F] p-0.5" role="group" aria-label="Bot difficulty">
                  {(['relaxed', 'balanced', 'sharp'] as BotDifficulty[]).map((diff) => (
                    <button
                      key={diff}
                      type="button"
                      onClick={() => setBotDifficulty(diff)}
                      className={`px-2.5 py-1 text-[12px] font-medium capitalize rounded-[5px] cursor-pointer transition-colors ${
                        botDifficulty === diff
                          ? 'bg-[#22324D] text-[#FBF8F1]'
                          : 'text-[#8FA2C1] hover:text-[#DCE4F0]'
                      }`}
                    >
                      {diff}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={busy !== null}
              onClick={handleQuickBots}
              data-testid="quick-bots-btn"
              className="shrink-0 min-h-[46px] px-5 py-2.5 rounded-[9px] bg-[#213352] border border-[#E6B84C]/55 text-[#F2D27E] font-bold text-[14px] hover:bg-[#2A4066] hover:border-[#E6B84C] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E6B84C]"
            >
              {busy === 'local' ? 'Launching…' : `Play vs ${botCount} Bot${botCount > 1 ? 's' : ''}`}
            </button>
          </div>
        </div>
      </div>

      <footer className="text-center text-[12px] text-[#7D90B0]">
        Round flow: LOBBY → BOSS_SELECT (3, 6, 9…) → PLAYING → SHOP (Sabotage Draft) → GAME_OVER
      </footer>
    </main>
  );
}
