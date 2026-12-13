import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Equal,
  FastForward,
  Loader2,
  LogOut,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type {
  AiVerdictMap,
  AnswerStatus,
  CategoryMeta,
  EvaluatedCell,
  ManualOverrides,
  PlayerAnswers,
  ThemeMode,
  TimerPreset,
} from '../types/game';
import {
  evaluateScorecard,
  getNextStatus,
  makeOverrideKey,
} from '../utils/scoring';
import { soundEngine } from '../utils/audio';
import { buildTextSummary, downloadScorecardPng } from '../utils/exportScorecard';
import { LetterTile } from './LetterTile';
import { ThemeToggle } from './ThemeToggle';

interface ScorecardViewProps {
  mode: 'pass-and-play' | 'live';
  isHost?: boolean;
  roomCode?: string;
  roundKey: string;
  roundLetter: string;
  durationSec: TimerPreset;
  categories: CategoryMeta[];
  playerNames: [string, string];
  p1Answers: PlayerAnswers;
  p2Answers: PlayerAnswers;
  p1RemainingSec?: number | null;
  p2RemainingSec?: number | null;
  overrides: ManualOverrides;
  aiVerdicts: AiVerdictMap;
  aiJudgeStatus: 'idle' | 'pending' | 'done' | 'error';
  aiJudgeError: string | null;
  aiAvailable: boolean | null;
  soundEnabled: boolean;
  themeMode: ThemeMode;
  onChangeThemeMode: (mode: ThemeMode) => void;
  onAskAiReferee: () => void;
  onToggleCellOverride: (
    playerIndex: 0 | 1,
    categoryId: string,
    nextStatus: AnswerStatus
  ) => void;
  onResetOverrides: () => void;
  onPlayAgain: () => void;
  onBackToSetup: () => void;
}

function getStatusText(cell: EvaluatedCell): string {
  if (cell.isBlank) return 'Blank · 0';
  if (cell.effectiveStatus === 'unique') return 'Unique · +10';
  if (cell.effectiveStatus === 'shared') return 'Shared · +5';
  if (cell.invalidReason === 'wrong_letter') return 'Wrong letter · 0';
  if (cell.invalidReason === 'too_short') return 'Too short · 0';
  if (cell.invalidReason === 'ai_rejected') return 'Rejected · 0';
  return 'Invalid · 0';
}

function CellButton({
  cell,
  playerName,
  categoryTitle,
  canToggle,
  onToggle,
}: {
  cell: EvaluatedCell;
  playerName: string;
  categoryTitle: string;
  canToggle: boolean;
  onToggle: () => void;
}) {
  if (cell.isBlank) {
    return (
      <div className="h-full min-h-[68px] rounded-xl border border-dashed border-[var(--color-hairline)] bg-[var(--color-surface-muted)]/55 px-3.5 py-2.5 flex flex-col justify-between gap-1">
        <span className="text-sm sm:text-base text-[var(--color-slate-soft)] italic">
          No answer
        </span>
        <div className="flex items-center gap-1.5 text-xs text-[var(--color-slate-soft)]">
          <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Blank · 0</span>
        </div>
      </div>
    );
  }

  const toneStyles: Record<AnswerStatus, string> = {
    unique:
      'bg-[var(--color-sage-tint)]/75 border-[var(--color-sage-border)] hover:border-[var(--color-sage)]',
    shared:
      'bg-[var(--color-stone-tint)] border-[var(--color-stone-border)] hover:border-[var(--color-stone)]',
    invalid:
      'bg-[var(--color-clay-tint)] border-[var(--color-clay-border)] hover:border-[var(--color-clay)]',
  };

  const labelColors: Record<AnswerStatus, string> = {
    unique: 'text-[var(--color-sage-text)]',
    shared: 'text-[var(--color-stone)]',
    invalid: 'text-[var(--color-clay)]',
  };

  const statusText = getStatusText(cell);

  return (
    <button
      type="button"
      disabled={!canToggle}
      onClick={onToggle}
      aria-label={`${playerName} ${categoryTitle}: ${cell.raw}, currently ${statusText}. Activate to cycle status.`}
      className={`w-full h-full min-h-[68px] text-left rounded-xl border px-3.5 py-2.5 flex flex-col justify-between gap-1 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-sage)] ${
        canToggle ? 'cursor-pointer hover:-translate-y-[1px]' : 'cursor-default'
      } ${toneStyles[cell.effectiveStatus]}`}
    >
      <span className="font-medium text-sm sm:text-base text-[var(--color-ink)] break-words">
        {cell.raw}
      </span>

      <div className="space-y-0.5">
        <div
          className={`flex items-center justify-between gap-2 text-xs font-medium ${
            labelColors[cell.effectiveStatus]
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            {cell.effectiveStatus === 'unique' && (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            {cell.effectiveStatus === 'shared' && (
              <Equal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            {cell.effectiveStatus === 'invalid' && (
              <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            <span className="tabular-nums">{statusText}</span>
          </span>
          {cell.isOverridden && (
            <span className="text-[11px] opacity-80">Edited</span>
          )}
        </div>

        {cell.aiReason && (
          <p className="text-[11px] text-[var(--color-slate-ink)] leading-snug">
            {cell.aiReason}
          </p>
        )}
      </div>
    </button>
  );
}

export function ScorecardView({
  mode,
  isHost = true,
  roomCode,
  roundKey,
  roundLetter,
  durationSec,
  categories,
  playerNames,
  p1Answers,
  p2Answers,
  p1RemainingSec = null,
  p2RemainingSec = null,
  overrides,
  aiVerdicts,
  aiJudgeStatus,
  aiJudgeError,
  aiAvailable,
  soundEnabled,
  themeMode,
  onChangeThemeMode,
  onAskAiReferee,
  onToggleCellOverride,
  onResetOverrides,
  onPlayAgain,
  onBackToSetup,
}: ScorecardViewProps) {
  const [copied, setCopied] = useState(false);

  const summary = useMemo(
    () =>
      evaluateScorecard(
        roundLetter,
        categories,
        p1Answers,
        p2Answers,
        overrides,
        aiVerdicts,
        {
          durationSec,
          p1RemainingSec,
          p2RemainingSec,
        }
      ),
    [
      roundLetter,
      categories,
      p1Answers,
      p2Answers,
      overrides,
      aiVerdicts,
      durationSec,
      p1RemainingSec,
      p2RemainingSec,
    ]
  );

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const [revealedCount, setRevealedCount] = useState<number>(() =>
    prefersReducedMotion ? summary.rows.length : 0
  );

  const summaryRef = useRef(summary);
  const soundEnabledRef = useRef(soundEnabled);
  const skippedRef = useRef(false);

  useEffect(() => {
    summaryRef.current = summary;
  }, [summary]);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  // Reset and run dramatic row-by-row reveal sequence on new round
  useEffect(() => {
    const totalRows = summaryRef.current.rows.length;
    if (prefersReducedMotion || totalRows === 0) {
      setRevealedCount(totalRows);
      return;
    }

    skippedRef.current = false;
    setRevealedCount(0);

    let current = 0;
    const interval = window.setInterval(() => {
      if (skippedRef.current) {
        window.clearInterval(interval);
        return;
      }

      const row = summaryRef.current.rows[current];
      current += 1;
      setRevealedCount(current);

      if (row) {
        const soundKind = row.isSameBrain
          ? 'shared'
          : row.p1.effectiveStatus === 'unique' ||
              row.p2.effectiveStatus === 'unique'
            ? 'unique'
            : 'invalid';
        soundEngine.playRowFlip(soundEnabledRef.current, soundKind);
      }

      if (current >= totalRows) {
        window.clearInterval(interval);
        window.setTimeout(() => {
          if (!skippedRef.current) {
            soundEngine.playVerdictFanfare(
              soundEnabledRef.current,
              summaryRef.current.winner === 'tie'
            );
          }
        }, 220);
      }
    }, 440);

    return () => window.clearInterval(interval);
  }, [roundKey, prefersReducedMotion]);

  const isRevealed = revealedCount >= summary.rows.length;

  const handleSkipReveal = () => {
    skippedRef.current = true;
    setRevealedCount(summary.rows.length);
  };

  // Tally displayed scores live across revealed rows only
  const displayedP1Total = summary.rows
    .slice(0, revealedCount)
    .reduce((sum, row) => sum + row.p1.points, 0);
  const displayedP2Total = summary.rows
    .slice(0, revealedCount)
    .reduce((sum, row) => sum + row.p2.points, 0);

  const [p1Name, p2Name] = playerNames;

  const posterHeadline = !isRevealed
    ? `Revealing ${Math.min(revealedCount + 1, summary.rows.length)} of ${summary.rows.length}...`
    : summary.winner === 'tie'
      ? `Deadlocked at ${summary.p1Total} pts`
      : `${playerNames[summary.winner]} wins ${summary.p1Total}–${summary.p2Total}`;

  const handleCopySummary = async () => {
    const text = buildTextSummary(roundLetter, playerNames, summary);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleDownloadPng = () => {
    const isDark =
      typeof document !== 'undefined' &&
      document.documentElement.classList.contains('dark');
    downloadScorecardPng(roundLetter, playerNames, summary, durationSec, isDark);
  };

  const handleCellClick = (
    playerIndex: 0 | 1,
    categoryId: string,
    cell: EvaluatedCell
  ) => {
    if (!isRevealed || cell.isBlank) return;
    const key = makeOverrideKey(playerIndex, categoryId);
    const current = overrides[key] ?? cell.autoStatus;
    onToggleCellOverride(playerIndex, categoryId, getNextStatus(current));
  };

  return (
    <div className="min-h-screen flex flex-col px-5 sm:px-8 py-6 sm:py-8 max-w-5xl mx-auto">
      {/* Quiet Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[var(--color-hairline)]">
        <span className="font-[family-name:var(--font-display)] font-semibold text-base sm:text-lg tracking-tight text-[var(--color-ink)] whitespace-nowrap">
          Name, Place, Animal, Thing &amp; Tech
        </span>
        <div className="flex items-center gap-3 text-sm text-[var(--color-slate-ink)]">
          {mode === 'live' && roomCode && (
            <>
              <span className="font-[family-name:var(--font-mono)] whitespace-nowrap">
                Room {roomCode}
              </span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <span className="whitespace-nowrap">Letter {roundLetter}</span>
          <span aria-hidden="true" className="hidden sm:inline">
            ·
          </span>
          <span className="hidden sm:inline whitespace-nowrap tabular-nums">
            {durationSec}s round
          </span>
          <ThemeToggle themeMode={themeMode} onChange={onChangeThemeMode} />
        </div>
      </header>

      <main className="py-7 sm:py-9 flex-1 flex flex-col items-center">
        <div className="w-full max-w-3xl space-y-5">
          {/* Optional AI Referee Status (outside the poster card) */}
          {aiJudgeStatus === 'pending' && (
            <div className="bg-[var(--color-sage-tint)] border border-[var(--color-sage-border)] rounded-xl px-4 py-3 flex items-center gap-3 text-sm text-[var(--color-ink)]">
              <Loader2
                className="w-4 h-4 text-[var(--color-sage-text)] animate-spin shrink-0"
                aria-hidden="true"
              />
              <span>
                AI Referee is checking category validity. Scores will update in
                a moment.
              </span>
            </div>
          )}

          {aiJudgeStatus === 'error' && aiJudgeError && (
            <div className="bg-[var(--color-stone-tint)] border border-[var(--color-stone-border)] rounded-xl px-4 py-3 text-xs sm:text-sm text-[var(--color-stone)]">
              {aiJudgeError}
            </div>
          )}

          {/* TIGHT EDITORIAL POSTER RESULT CARD — zero buttons or share prompts inside */}
          <article
            aria-label="Round result poster"
            className="bg-[var(--color-surface)] border border-[var(--color-hairline)] rounded-2xl shadow-[var(--shadow-sheet)] overflow-hidden"
          >
            {/* Poster Top Header */}
            <div className="p-6 sm:p-8 border-b border-[var(--color-hairline)] bg-gradient-to-b from-[var(--color-sage-tint)]/40 to-transparent flex items-start sm:items-center justify-between gap-6">
              <div className="space-y-1.5 min-w-0">
                <p className="text-xs sm:text-sm text-[var(--color-slate-ink)]">
                  Name, Place, Animal, Thing &amp; Tech · Letter {roundLetter}
                </p>
                <h1 className="font-[family-name:var(--font-display)] font-bold text-2xl sm:text-4xl tracking-[-0.02em] text-[var(--color-ink)] text-balance">
                  {posterHeadline}
                </h1>
              </div>

              <div className="shrink-0">
                <LetterTile letter={roundLetter} size="sm" />
              </div>
            </div>

            {/* Player Duel Strip with Live Tallying Scores + Earned Duel Titles */}
            <div className="grid grid-cols-2 divide-x divide-[var(--color-hairline)] border-b border-[var(--color-hairline)]">
              <div className="p-5 sm:px-8 sm:py-5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-medium text-[var(--color-slate-ink)] truncate">
                    {p1Name}
                  </span>
                  {isRevealed && summary.winner === 0 && (
                    <span className="text-xs font-semibold text-[var(--color-sage-text)] shrink-0">
                      Winner
                    </span>
                  )}
                </div>

                <div
                  className={`font-[family-name:var(--font-mono)] text-3xl sm:text-4xl font-semibold tabular-nums ${
                    isRevealed && summary.winner === 0
                      ? 'text-[var(--color-sage-text)]'
                      : 'text-[var(--color-ink)]'
                  }`}
                >
                  {displayedP1Total}
                  <span className="text-xs sm:text-sm font-normal text-[var(--color-slate-soft)] ml-1.5">
                    pts
                  </span>
                </div>

                <div className="min-h-[20px] pt-0.5">
                  {isRevealed ? (
                    <motion.p
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2 }}
                      className="text-xs text-[var(--color-slate-ink)]"
                    >
                      <span className="font-semibold text-[var(--color-ink)]">
                        {summary.p1Title.title}
                      </span>{' '}
                      · {summary.p1Title.detail}
                    </motion.p>
                  ) : (
                    <p className="text-xs text-[var(--color-slate-soft)]">
                      Tallying round...
                    </p>
                  )}
                </div>
              </div>

              <div className="p-5 sm:px-8 sm:py-5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-medium text-[var(--color-slate-ink)] truncate">
                    {p2Name}
                  </span>
                  {isRevealed && summary.winner === 1 && (
                    <span className="text-xs font-semibold text-[var(--color-sage-text)] shrink-0">
                      Winner
                    </span>
                  )}
                </div>

                <div
                  className={`font-[family-name:var(--font-mono)] text-3xl sm:text-4xl font-semibold tabular-nums ${
                    isRevealed && summary.winner === 1
                      ? 'text-[var(--color-sage-text)]'
                      : 'text-[var(--color-ink)]'
                  }`}
                >
                  {displayedP2Total}
                  <span className="text-xs sm:text-sm font-normal text-[var(--color-slate-soft)] ml-1.5">
                    pts
                  </span>
                </div>

                <div className="min-h-[20px] pt-0.5">
                  {isRevealed ? (
                    <motion.p
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2 }}
                      className="text-xs text-[var(--color-slate-ink)]"
                    >
                      <span className="font-semibold text-[var(--color-ink)]">
                        {summary.p2Title.title}
                      </span>{' '}
                      · {summary.p2Title.detail}
                    </motion.p>
                  ) : (
                    <p className="text-xs text-[var(--color-slate-soft)]">
                      Tallying round...
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Same-Brain / Round Highlight Callout */}
            {isRevealed && summary.highlightNote && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.22 }}
                className="px-6 py-3 bg-[var(--color-stone-tint)] border-b border-[var(--color-stone-border)] flex items-center gap-2.5 text-xs sm:text-sm font-medium text-[var(--color-stone)]"
              >
                <Equal className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{summary.highlightNote}</span>
              </motion.div>
            )}

            {/* Category Rows — Row-by-Row Dramatic Flip */}
            <div
              className="divide-y divide-[var(--color-hairline)]"
              style={{ perspective: '900px' }}
            >
              {summary.rows.map((row, idx) => {
                const rowVisible = idx < revealedCount;

                return (
                  <div
                    key={row.category.id}
                    className="px-4 sm:px-6 py-3.5 sm:py-4 grid grid-cols-1 md:grid-cols-[165px_1fr_1fr] gap-2.5 md:gap-3.5 items-stretch"
                  >
                    {/* Category Column */}
                    <div className="flex md:flex-col md:justify-center items-baseline justify-between gap-1">
                      <div className="flex items-baseline gap-2">
                        <span className="font-[family-name:var(--font-mono)] text-xs text-[var(--color-slate-soft)] tabular-nums">
                          {row.category.indexLabel}
                        </span>
                        <span className="font-[family-name:var(--font-display)] font-semibold text-sm sm:text-base text-[var(--color-ink)]">
                          {row.category.title}
                        </span>
                      </div>

                      {rowVisible && row.isSameBrain && (
                        <span className="text-[11px] font-semibold text-[var(--color-stone)] md:pl-6">
                          Same Brain
                        </span>
                      )}
                    </div>

                    {/* Side-by-Side Answer Slots */}
                    {rowVisible ? (
                      <motion.div
                        initial={{ opacity: 0, rotateX: -24, y: 6 }}
                        animate={{ opacity: 1, rotateX: 0, y: 0 }}
                        transition={{
                          duration: 0.26,
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        className="grid grid-cols-2 md:contents gap-2.5"
                      >
                        <div>
                          <div className="md:hidden text-[11px] font-medium text-[var(--color-slate-soft)] mb-1 truncate">
                            {p1Name}
                          </div>
                          <CellButton
                            cell={row.p1}
                            playerName={p1Name}
                            categoryTitle={row.category.title}
                            canToggle={isRevealed}
                            onToggle={() =>
                              handleCellClick(0, row.category.id, row.p1)
                            }
                          />
                        </div>

                        <div>
                          <div className="md:hidden text-[11px] font-medium text-[var(--color-slate-soft)] mb-1 truncate">
                            {p2Name}
                          </div>
                          <CellButton
                            cell={row.p2}
                            playerName={p2Name}
                            categoryTitle={row.category.title}
                            canToggle={isRevealed}
                            onToggle={() =>
                              handleCellClick(1, row.category.id, row.p2)
                            }
                          />
                        </div>
                      </motion.div>
                    ) : (
                      <div className="grid grid-cols-2 md:contents gap-2.5">
                        <div className="min-h-[68px] rounded-xl border border-[var(--color-hairline)] bg-[var(--color-surface-muted)]/40 px-3.5 py-2.5 flex items-center text-xs text-[var(--color-slate-soft)]">
                          Waiting...
                        </div>
                        <div className="min-h-[68px] rounded-xl border border-[var(--color-hairline)] bg-[var(--color-surface-muted)]/40 px-3.5 py-2.5 flex items-center text-xs text-[var(--color-slate-soft)]">
                          Waiting...
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Quiet Poster Provenance Footer */}
            <div className="px-6 py-3 bg-[var(--color-surface-muted)]/40 border-t border-[var(--color-hairline)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--color-slate-soft)]">
              <span>
                Letter {roundLetter} · {durationSec}s round
              </span>
              <span>Unique +10 · Shared +5 · Invalid 0</span>
            </div>
          </article>

          {/* External Action Controls — strictly outside the poster card */}
          {!isRevealed ? (
            <div className="flex items-center justify-between gap-4 pt-1">
              <span className="text-xs text-[var(--color-slate-soft)]">
                Revealing answers category by category...
              </span>
              <button
                type="button"
                onClick={handleSkipReveal}
                className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl border border-[var(--color-hairline)] bg-[var(--color-surface)] hover:border-[var(--color-hairline-strong)] text-sm font-medium text-[var(--color-ink)] transition-colors cursor-pointer"
              >
                <FastForward className="w-4 h-4" aria-hidden="true" />
                <span>Skip Reveal</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pt-1">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs text-[var(--color-slate-soft)]">
                  Tap any answer above to adjust its score
                  {mode === 'live' ? ' (syncs for both players)' : ''}
                </span>
                {summary.hasOverrides && (
                  <button
                    type="button"
                    onClick={onResetOverrides}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-sage-text)] hover:underline cursor-pointer rounded px-1 py-0.5"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>Reset to auto-score</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {aiAvailable !== false &&
                  aiJudgeStatus !== 'done' &&
                  aiJudgeStatus !== 'pending' && (
                    <button
                      type="button"
                      onClick={onAskAiReferee}
                      className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl border border-[var(--color-hairline)] bg-[var(--color-surface)] hover:border-[var(--color-sage)] text-sm font-medium text-[var(--color-ink)] transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-sage)]"
                    >
                      <Sparkles
                        className="w-4 h-4 text-[var(--color-sage-text)]"
                        aria-hidden="true"
                      />
                      <span>Ask AI Referee</span>
                    </button>
                  )}

                <button
                  type="button"
                  onClick={handleCopySummary}
                  className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl border border-[var(--color-hairline)] bg-[var(--color-surface)] hover:border-[var(--color-hairline-strong)] text-sm font-medium text-[var(--color-ink)] transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-sage)]"
                >
                  {copied ? (
                    <>
                      <Check
                        className="w-4 h-4 text-[var(--color-sage-text)]"
                        aria-hidden="true"
                      />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" aria-hidden="true" />
                      <span>Copy Summary</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleDownloadPng}
                  className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl border border-[var(--color-hairline)] bg-[var(--color-surface)] hover:border-[var(--color-hairline-strong)] text-sm font-medium text-[var(--color-ink)] transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-sage)]"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>Save Image</span>
                </button>

                <button
                  type="button"
                  onClick={onBackToSetup}
                  className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl border border-[var(--color-hairline)] bg-[var(--color-surface)] hover:border-[var(--color-hairline-strong)] text-sm font-medium text-[var(--color-slate-ink)] hover:text-[var(--color-ink)] transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-sage)]"
                >
                  {mode === 'live' ? (
                    <>
                      <LogOut className="w-4 h-4" aria-hidden="true" />
                      <span>Leave Room</span>
                    </>
                  ) : (
                    <>
                      <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
                      <span>Change Setup</span>
                    </>
                  )}
                </button>

                {mode === 'pass-and-play' || isHost ? (
                  <button
                    type="button"
                    onClick={onPlayAgain}
                    className="inline-flex items-center gap-2 min-h-[44px] px-6 py-2.5 rounded-xl bg-[var(--color-sage)] hover:bg-[var(--color-sage-hover)] text-white text-sm sm:text-base font-medium transition-all shadow-[0_6px_16px_-6px_rgba(88,116,99,0.55)] hover:-translate-y-[1px] whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[var(--color-sage)]"
                  >
                    <RotateCcw className="w-4 h-4" aria-hidden="true" />
                    <span>Play Again</span>
                  </button>
                ) : (
                  <span className="text-xs text-[var(--color-slate-soft)] px-2">
                    Host can start the next round
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
