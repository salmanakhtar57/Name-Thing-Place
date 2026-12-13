import React, { useEffect, useRef, useState } from 'react';
import { Check, Clock, Volume2, VolumeX } from 'lucide-react';
import type {
  CategoryMeta,
  PlayerAnswers,
  ThemeMode,
  TimerPreset,
} from '../types/game';
import {
  countFilledCategories,
  createEmptyAnswers,
  matchesRoundLetter,
} from '../utils/scoring';
import { soundEngine } from '../utils/audio';
import { LetterTile } from './LetterTile';
import { ThemeToggle } from './ThemeToggle';

interface RoundViewProps {
  mode: 'pass-and-play' | 'live';
  playerIndex: 0 | 1;
  playerName: string;
  opponentName?: string;
  opponentLockedIn?: boolean;
  opponentFilledCount?: number;
  isLockedInWaiting?: boolean;
  roundLetter: string;
  categories: CategoryMeta[];
  durationSec: TimerPreset;
  endsAt?: number | null;
  soundEnabled: boolean;
  themeMode: ThemeMode;
  onToggleSound: () => void;
  onChangeThemeMode: (mode: ThemeMode) => void;
  onProgress?: (filledCount: number) => void;
  onCompleteTurn: (answers: PlayerAnswers, remainingSec: number) => void;
}

function formatClock(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds);
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function RoundView({
  mode,
  playerIndex,
  playerName,
  opponentName,
  opponentLockedIn = false,
  opponentFilledCount = 0,
  isLockedInWaiting = false,
  roundLetter,
  categories,
  durationSec,
  endsAt = null,
  soundEnabled,
  themeMode,
  onToggleSound,
  onChangeThemeMode,
  onProgress,
  onCompleteTurn,
}: RoundViewProps) {
  const [answers, setAnswers] = useState<PlayerAnswers>(() =>
    createEmptyAnswers(categories)
  );
  const [remainingMs, setRemainingMs] = useState<number>(() =>
    endsAt ? Math.max(0, endsAt - Date.now()) : durationSec * 1000
  );

  const answersRef = useRef<PlayerAnswers>(answers);
  const submittedRef = useRef<boolean>(false);
  const deadlineRef = useRef<number>(endsAt ?? Date.now() + durationSec * 1000);
  const lastTickSecondRef = useRef<number>(durationSec);
  const lastReportedFillRef = useRef<number>(0);
  const soundEnabledRef = useRef<boolean>(soundEnabled);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    answersRef.current = answers;
    if (onProgress && !submittedRef.current) {
      const filled = countFilledCategories(answers, categories);
      if (filled !== lastReportedFillRef.current) {
        lastReportedFillRef.current = filled;
        onProgress(filled);
      }
    }
  }, [answers, categories, onProgress]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      inputRefs.current[0]?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const deadline = endsAt ?? Date.now() + durationSec * 1000;
    deadlineRef.current = deadline;
    lastTickSecondRef.current = Math.ceil((deadline - Date.now()) / 1000);

    const interval = window.setInterval(() => {
      const left = Math.max(0, deadline - Date.now());
      setRemainingMs(left);

      const ceilSec = Math.ceil(left / 1000);
      if (ceilSec < lastTickSecondRef.current) {
        lastTickSecondRef.current = ceilSec;
        if (ceilSec > 0 && ceilSec <= 5 && !submittedRef.current) {
          soundEngine.playTick(soundEnabledRef.current);
        }
      }

      if (left <= 0 && !submittedRef.current) {
        submittedRef.current = true;
        window.clearInterval(interval);
        onCompleteTurn(answersRef.current, 0);
      }
    }, 100);

    return () => window.clearInterval(interval);
  }, [durationSec, endsAt, onCompleteTurn]);

  const handleFieldChange = (id: string, value: string) => {
    if (isLockedInWaiting || submittedRef.current) return;
    setAnswers((prev) => ({
      ...prev,
      [id]: value,
    }));
  };

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (submittedRef.current || isLockedInWaiting) return;
    submittedRef.current = true;
    const secsLeft = Math.max(
      0,
      Math.ceil((deadlineRef.current - Date.now()) / 1000)
    );
    onCompleteTurn(answersRef.current, secsLeft);
  };

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    idx: number
  ) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (idx < categories.length - 1) {
        inputRefs.current[idx + 1]?.focus();
      } else {
        handleSubmit();
      }
    }
  };

  const remainingSeconds = Math.ceil(remainingMs / 1000);
  const progressRatio = Math.max(
    0,
    Math.min(1, remainingMs / (durationSec * 1000))
  );
  const isUrgent = remainingSeconds <= 10;
  const filledCount = countFilledCategories(answers, categories);

  return (
    <div className="min-h-screen flex flex-col px-5 sm:px-8 py-6 max-w-5xl mx-auto">
      {/* Subtle Top HUD */}
      <header className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-sm text-[var(--color-slate-ink)] min-w-0">
            <span className="font-semibold text-[var(--color-ink)] truncate">
              {playerName}
            </span>
            <span aria-hidden="true">·</span>
            {mode === 'pass-and-play' ? (
              <span className="whitespace-nowrap shrink-0">
                Turn {playerIndex + 1} of 2
              </span>
            ) : (
              <span className="truncate">
                {opponentLockedIn
                  ? `${opponentName ?? 'Opponent'} locked in`
                  : `${opponentName ?? 'Opponent'}: ${opponentFilledCount}/${categories.length} filled`}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <ThemeToggle themeMode={themeMode} onChange={onChangeThemeMode} />

            <button
              type="button"
              onClick={onToggleSound}
              className="p-2 rounded-lg text-[var(--color-slate-ink)] hover:text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-sage)]"
              aria-label={soundEnabled ? 'Mute sound' : 'Enable sound'}
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4" aria-hidden="true" />
              ) : (
                <VolumeX className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <div
              className={`font-[family-name:var(--font-mono)] tabular-nums text-lg sm:text-xl font-medium transition-colors ${
                isUrgent
                  ? 'text-[var(--color-clay)]'
                  : 'text-[var(--color-ink)]'
              }`}
              aria-live="off"
              aria-label={`${remainingSeconds} seconds remaining`}
            >
              {formatClock(remainingSeconds)}
            </div>
          </div>
        </div>

        {/* Hairline Countdown Progress Track */}
        <div className="w-full h-[2px] bg-[var(--color-hairline)] overflow-hidden rounded-full">
          <div
            className={`h-full origin-left transition-colors duration-200 ${
              isUrgent ? 'bg-[var(--color-clay)]' : 'bg-[var(--color-sage)]'
            }`}
            style={{ transform: `scaleX(${progressRatio})` }}
          />
        </div>
      </header>

      {/* Signature Focal Point: Oversized Centered Round Letter Tile */}
      <section
        className="pt-7 pb-7 sm:pt-8 sm:pb-8 flex flex-col items-center text-center"
        aria-label={`Round letter ${roundLetter}`}
      >
        <LetterTile
          letter={roundLetter}
          size="hero"
          label={mode === 'live' ? 'Simultaneous Round Letter' : 'Round Letter'}
        />
      </section>

      {isLockedInWaiting ? (
        <div className="w-full max-w-xl mx-auto my-auto bg-[var(--color-surface)] border border-[var(--color-hairline)] rounded-2xl shadow-[var(--shadow-sheet)] p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-[var(--color-sage-tint)] border border-[var(--color-sage-border)] flex items-center justify-center mx-auto text-[var(--color-sage-text)]">
            <Clock className="w-5 h-5" aria-hidden="true" />
          </div>
          <h2 className="font-[family-name:var(--font-display)] font-bold text-2xl text-[var(--color-ink)]">
            Answers locked in
          </h2>
          <p className="text-sm text-[var(--color-slate-ink)]">
            Waiting for {opponentName ?? 'Player 2'} to finish or for the clock
            to reach 00:00 ({formatClock(remainingSeconds)} left).
          </p>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="w-full max-w-3xl mx-auto flex-1 flex flex-col justify-between pb-4"
        >
          <div className="space-y-3">
            {categories.map((category, idx) => {
              const value = answers[category.id] ?? '';
              const hasText = value.trim().length > 0;
              const letterMatches = hasText
                ? matchesRoundLetter(value, roundLetter)
                : false;

              return (
                <div
                  key={category.id}
                  onClick={() => inputRefs.current[idx]?.focus()}
                  className={`group bg-[var(--color-surface)] border rounded-xl px-5 py-3.5 sm:py-4 transition-all duration-150 cursor-text focus-within:-translate-y-[1px] focus-within:border-[var(--color-sage)] focus-within:shadow-[0_10px_28px_-14px_rgba(88,116,99,0.3)] ${
                    hasText && letterMatches
                      ? 'border-[var(--color-sage-border)]'
                      : 'border-[var(--color-hairline)] hover:border-[var(--color-hairline-strong)]'
                  }`}
                >
                  <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr_auto] items-baseline gap-1.5 sm:gap-5">
                    <div className="flex items-baseline gap-2.5">
                      <span
                        className={`font-[family-name:var(--font-mono)] text-xs tabular-nums transition-colors ${
                          hasText && letterMatches
                            ? 'text-[var(--color-sage-text)] font-medium'
                            : 'text-[var(--color-slate-soft)]'
                        }`}
                      >
                        {category.indexLabel}
                      </span>
                      <label
                        htmlFor={`cat-input-${category.id}`}
                        className="font-[family-name:var(--font-display)] font-semibold text-base text-[var(--color-ink)] cursor-pointer"
                      >
                        {category.title}
                      </label>
                    </div>

                    <input
                      ref={(el) => {
                        inputRefs.current[idx] = el;
                      }}
                      id={`cat-input-${category.id}`}
                      type="text"
                      autoComplete="off"
                      autoCorrect="off"
                      spellCheck={false}
                      maxLength={48}
                      value={value}
                      onChange={(e) =>
                        handleFieldChange(category.id, e.target.value)
                      }
                      onKeyDown={(e) => handleKeyDown(e, idx)}
                      placeholder={`${roundLetter}... (${category.cue})`}
                      className="w-full bg-transparent text-base sm:text-lg text-[var(--color-ink)] placeholder:text-[var(--color-slate-soft)]/75 focus:outline-none"
                    />

                    <div className="sm:text-right min-w-[98px]">
                      {hasText ? (
                        letterMatches ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-sage-text)]">
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Starts with {roundLetter}</span>
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-[var(--color-clay)]">
                            Needs {roundLetter}
                          </span>
                        )
                      ) : (
                        <span className="text-xs text-[var(--color-slate-soft)] hidden sm:inline">
                          {idx < categories.length - 1 ? 'Enter ↵' : 'Done'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-7 pt-5 border-t border-[var(--color-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-sm text-[var(--color-slate-ink)] tabular-nums">
              {filledCount} of {categories.length} categories filled
            </p>

            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 min-h-[46px] px-7 py-2.5 rounded-xl bg-[var(--color-ink)] text-[var(--color-surface)] hover:bg-[var(--color-sage)] hover:text-white font-medium text-sm sm:text-base transition-all shadow-[0_6px_16px_-6px_rgba(27,29,32,0.35)] hover:-translate-y-[1px] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[var(--color-sage)]"
            >
              <Check className="w-4 h-4" aria-hidden="true" />
              <span>
                {mode === 'live'
                  ? 'Lock In Answers'
                  : playerIndex === 0
                    ? 'Lock In & Pass Device'
                    : 'Finish & Reveal'}
              </span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
