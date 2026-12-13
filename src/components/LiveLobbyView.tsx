import { useState } from 'react';
import { ArrowRight, Check, Copy, LogOut, UserCheck, Users } from 'lucide-react';
import type { LiveRoomState, ThemeMode } from '../types/game';
import { ThemeToggle } from './ThemeToggle';

interface LiveLobbyViewProps {
  room: LiveRoomState;
  errorMessage: string | null;
  themeMode: ThemeMode;
  onChangeThemeMode: (mode: ThemeMode) => void;
  onStartRound: () => void;
  onLeaveRoom: () => void;
}

export function LiveLobbyView({
  room,
  errorMessage,
  themeMode,
  onChangeThemeMode,
  onStartRound,
  onLeaveRoom,
}: LiveLobbyViewProps) {
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const isHost = room.youAre === 0;
  const p1 = room.players[0];
  const p2 = room.players[1];
  const bothPresent = Boolean(p1.connected && p2 && p2.connected);

  const inviteUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?room=${room.code}`
      : `?room=${room.code}`;

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      setCopiedCode(false);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      setCopiedLink(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-between px-5 sm:px-8 py-6 sm:py-8 max-w-5xl mx-auto">
      <header className="flex items-center justify-between gap-4 pb-5 border-b border-[var(--color-hairline)]">
        <span className="font-[family-name:var(--font-display)] font-semibold text-base sm:text-lg tracking-tight text-[var(--color-ink)] whitespace-nowrap truncate">
          Name, Place, Animal, Thing &amp; Tech
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <ThemeToggle themeMode={themeMode} onChange={onChangeThemeMode} />
          <button
            type="button"
            onClick={onLeaveRoom}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-[var(--color-slate-ink)] hover:text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)] transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-sage)]"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">Leave Room</span>
          </button>
        </div>
      </header>

      <main className="my-auto py-10">
        <div className="max-w-2xl mx-auto bg-[var(--color-surface)] border border-[var(--color-hairline)] rounded-2xl shadow-[var(--shadow-sheet)] overflow-hidden">
          {/* Room Code Hero Band */}
          <section className="p-7 sm:p-9 text-center bg-gradient-to-b from-[var(--color-sage-tint)]/40 to-transparent border-b border-[var(--color-hairline)]">
            <p className="text-xs sm:text-sm text-[var(--color-slate-ink)] mb-3">
              Live Simultaneous Room · Share this code with Player 2
            </p>

            <div className="inline-block relative px-8 py-3 rounded-2xl bg-[var(--color-surface)] border border-[var(--color-sage-border)] shadow-[var(--shadow-tile)]">
              <div className="font-[family-name:var(--font-mono)] font-semibold text-4xl sm:text-5xl tracking-[0.2em] text-[var(--color-ink)] select-all pl-[0.2em]">
                {room.code}
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl border border-[var(--color-hairline)] bg-[var(--color-surface)] hover:border-[var(--color-hairline-strong)] text-sm font-medium text-[var(--color-ink)] transition-colors cursor-pointer"
              >
                {copiedCode ? (
                  <>
                    <Check
                      className="w-4 h-4 text-[var(--color-sage-text)]"
                      aria-hidden="true"
                    />
                    <span>Code Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" aria-hidden="true" />
                    <span>Copy Code</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl border border-[var(--color-hairline)] bg-[var(--color-surface)] hover:border-[var(--color-hairline-strong)] text-sm font-medium text-[var(--color-ink)] transition-colors cursor-pointer"
              >
                {copiedLink ? (
                  <>
                    <Check
                      className="w-4 h-4 text-[var(--color-sage-text)]"
                      aria-hidden="true"
                    />
                    <span>Invite Link Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" aria-hidden="true" />
                    <span>Copy Invite Link</span>
                  </>
                )}
              </button>
            </div>
          </section>

          {/* Players Presence Split */}
          <section className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[var(--color-hairline)] border-b border-[var(--color-hairline)]">
            <div className="p-5 sm:px-6 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs text-[var(--color-slate-soft)] mb-0.5">
                  Player 1 · Host {room.youAre === 0 ? '(You)' : ''}
                </p>
                <p className="font-medium text-lg text-[var(--color-ink)] truncate">
                  {p1.name}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-sage-text)] shrink-0">
                <UserCheck className="w-4 h-4" aria-hidden="true" />
                <span>{p1.connected ? 'Ready' : 'Reconnecting'}</span>
              </span>
            </div>

            <div className="p-5 sm:px-6 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs text-[var(--color-slate-soft)] mb-0.5">
                  Player 2 · Guest {room.youAre === 1 ? '(You)' : ''}
                </p>
                <p
                  className={`font-medium text-lg truncate ${
                    p2 ? 'text-[var(--color-ink)]' : 'text-[var(--color-slate-soft)]'
                  }`}
                >
                  {p2 ? p2.name : 'Waiting to join...'}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-slate-ink)] shrink-0">
                <Users className="w-4 h-4" aria-hidden="true" />
                <span>
                  {p2 ? (p2.connected ? 'Ready' : 'Offline') : 'Empty'}
                </span>
              </span>
            </div>
          </section>

          {/* Rules Summary */}
          <section className="px-6 py-4 space-y-1 border-b border-[var(--color-hairline)]">
            <p className="text-sm text-[var(--color-ink)]">
              {room.settings.durationSec}s simultaneous timer ·{' '}
              {room.settings.letterPool === 'all'
                ? 'Full A–Z'
                : 'Standard letters'}{' '}
              · Players decide on reveal
            </p>
            <p className="text-xs text-[var(--color-slate-soft)]">
              Categories ({room.settings.categories.length}):{' '}
              {room.settings.categories.map((c) => c.title).join(' · ')}
            </p>
          </section>

          {/* Footer Action */}
          <div className="px-6 py-5 bg-[var(--color-surface-muted)]/35 flex flex-col items-center gap-3">
            {errorMessage && (
              <p className="text-sm text-[var(--color-clay)] text-center">
                {errorMessage}
              </p>
            )}

            {isHost ? (
              <button
                type="button"
                disabled={!bothPresent}
                onClick={onStartRound}
                className={`group inline-flex items-center justify-center gap-2.5 min-h-[48px] px-8 py-3 rounded-xl font-medium text-base transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[var(--color-sage)] ${
                  bothPresent
                    ? 'bg-[var(--color-sage)] hover:bg-[var(--color-sage-hover)] text-white shadow-[0_6px_16px_-6px_rgba(88,116,99,0.55)] hover:-translate-y-[1px] cursor-pointer'
                    : 'bg-[var(--color-surface)] text-[var(--color-slate-soft)] border border-[var(--color-hairline)] cursor-not-allowed'
                }`}
              >
                <span>
                  {bothPresent
                    ? 'Start Simultaneous Round'
                    : 'Waiting for Player 2 to Join'}
                </span>
                {bothPresent && (
                  <ArrowRight
                    className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                )}
              </button>
            ) : (
              <p className="text-sm text-[var(--color-slate-ink)] py-2">
                Connected! Waiting for {p1.name} to start the round...
              </p>
            )}
          </div>
        </div>
      </main>

      <footer className="pt-4 border-t border-[var(--color-hairline)] text-center text-xs text-[var(--color-slate-soft)]">
        Both players get the same random letter and timer at the exact same moment
      </footer>
    </div>
  );
}
