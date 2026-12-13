import { Lock, ArrowRight } from 'lucide-react';
import type { ThemeMode, TimerPreset } from '../types/game';
import { ThemeToggle } from './ThemeToggle';

interface HandoffViewProps {
  player1Name: string;
  player2Name: string;
  filledCount: number;
  totalCategories: number;
  durationSec: TimerPreset;
  themeMode: ThemeMode;
  onChangeThemeMode: (mode: ThemeMode) => void;
  onStartPlayer2: () => void;
}

export function HandoffView({
  player1Name,
  player2Name,
  filledCount,
  totalCategories,
  durationSec,
  themeMode,
  onChangeThemeMode,
  onStartPlayer2,
}: HandoffViewProps) {
  return (
    <div className="min-h-screen flex flex-col justify-between px-5 sm:px-8 py-6 sm:py-8 max-w-5xl mx-auto">
      <header className="flex items-center justify-between gap-4 pb-5 border-b border-[var(--color-hairline)]">
        <span className="font-[family-name:var(--font-display)] font-semibold text-base sm:text-lg tracking-tight text-[var(--color-ink)] whitespace-nowrap truncate">
          Name, Place, Animal, Thing &amp; Tech
        </span>
        <div className="flex items-center gap-3 shrink-0">
          <ThemeToggle themeMode={themeMode} onChange={onChangeThemeMode} />
          <span className="hidden sm:inline text-sm text-[var(--color-slate-ink)] whitespace-nowrap">
            Privacy Handoff
          </span>
        </div>
      </header>

      <main className="my-auto py-12">
        <div className="max-w-xl mx-auto bg-[var(--color-surface)] border border-[var(--color-hairline)] rounded-2xl shadow-[var(--shadow-sheet)] overflow-hidden text-center">
          <div className="p-8 sm:p-11 bg-gradient-to-b from-[var(--color-sage-tint)]/40 to-transparent">
            <div className="relative w-14 h-14 rounded-2xl bg-[var(--color-surface)] border border-[var(--color-sage-border)] shadow-[var(--shadow-tile)] flex items-center justify-center mx-auto mb-6 text-[var(--color-sage-text)]">
              <div
                aria-hidden="true"
                className="absolute inset-1 rounded-xl border border-[var(--color-sage-border)]/60 bg-[var(--color-sage-tint)]/55 pointer-events-none"
              />
              <Lock className="relative z-10 w-5 h-5" aria-hidden="true" />
            </div>

            <p className="text-xs sm:text-sm font-medium text-[var(--color-slate-ink)] mb-2.5">
              {player1Name} locked in · {filledCount} of {totalCategories} filled
            </p>

            <h1 className="font-[family-name:var(--font-display)] font-bold text-2xl sm:text-4xl tracking-[-0.02em] text-[var(--color-ink)] text-balance">
              Pass the device to {player2Name}
            </h1>

            <p className="mt-4 text-base text-[var(--color-slate-ink)] leading-relaxed max-w-md mx-auto">
              {player1Name}&apos;s answers stay hidden until both turns finish.
              You face the same letter across {totalCategories}{' '}
              {totalCategories === 1 ? 'category' : 'categories'} in{' '}
              {durationSec}s.
            </p>
          </div>

          <div className="px-8 py-6 bg-[var(--color-surface-muted)]/35 border-t border-[var(--color-hairline)] flex flex-col items-center gap-3">
            <button
              type="button"
              onClick={onStartPlayer2}
              className="group w-full sm:w-auto inline-flex items-center justify-center gap-2.5 min-h-[48px] px-8 py-3 rounded-xl bg-[var(--color-sage)] hover:bg-[var(--color-sage-hover)] text-white font-medium text-base transition-all shadow-[0_6px_16px_-6px_rgba(88,116,99,0.55)] hover:-translate-y-[1px] whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[var(--color-sage)]"
            >
              <span>Start {player2Name}&apos;s Turn</span>
              <ArrowRight
                className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </button>
            <p className="text-xs text-[var(--color-slate-soft)]">
              The round letter appears as soon as you tap above
            </p>
          </div>
        </div>
      </main>

      <footer className="pt-4 border-t border-[var(--color-hairline)] text-center text-xs text-[var(--color-slate-soft)]">
        Answers stay sealed until {player2Name} completes Turn 2
      </footer>
    </div>
  );
}
