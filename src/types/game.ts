export type PlayMode = 'pass-and-play' | 'live-room';

export type ThemeMode = 'system' | 'light' | 'dark';

export type GamePhase =
  | 'SETUP'
  | 'TURN_P1'
  | 'HANDOFF'
  | 'TURN_P2'
  | 'REVEAL'
  | 'LIVE_LOBBY'
  | 'LIVE_ROUND'
  | 'LIVE_REVEAL';

export type CategoryId = string;

export type TimerPreset = 45 | 60 | 90;

export type LetterPoolMode = 'standard' | 'all';

export type AnswerStatus = 'unique' | 'shared' | 'invalid';

export type InvalidReason =
  | 'blank'
  | 'wrong_letter'
  | 'too_short'
  | 'ai_rejected'
  | 'manual';

export interface CategoryMeta {
  id: CategoryId;
  indexLabel: string;
  title: string;
  cue: string;
}

export interface CategorySpec {
  id: string;
  title: string;
  cue: string;
}

export type PlayerAnswers = Record<string, string>;

export type OverrideKey = `${0 | 1}:${string}`;

export type ManualOverrides = Partial<Record<OverrideKey, AnswerStatus>>;

export interface AiVerdict {
  valid: boolean;
  reason: string;
}

export type AiVerdictMap = Record<string, AiVerdict>;

export interface EvaluatedCell {
  raw: string;
  isBlank: boolean;
  autoStatus: AnswerStatus;
  effectiveStatus: AnswerStatus;
  isOverridden: boolean;
  invalidReason: InvalidReason | null;
  aiReason: string | null;
  points: number;
}

export interface EvaluatedRow {
  category: CategoryMeta;
  p1: EvaluatedCell;
  p2: EvaluatedCell;
  isSameBrain: boolean;
}

export interface DuelTitleInfo {
  title: string;
  detail: string;
}

export interface SameBrainMatch {
  categoryTitle: string;
  word: string;
}

export interface ScorecardSummary {
  rows: EvaluatedRow[];
  p1Total: number;
  p2Total: number;
  winner: 0 | 1 | 'tie';
  hasOverrides: boolean;
  p1Title: DuelTitleInfo;
  p2Title: DuelTitleInfo;
  sameBrainMatches: SameBrainMatch[];
  highlightNote: string | null;
}

export interface GameConfig {
  playMode: PlayMode;
  playerNames: [string, string];
  durationSec: TimerPreset;
  letterPool: LetterPoolMode;
  selectedCategoryIds: string[];
  customCategories: CategorySpec[];
  soundEnabled: boolean;
  themeMode: ThemeMode;
}

export interface LiveRoomPlayerPublic {
  name: string;
  connected: boolean;
  lockedIn: boolean;
  filledCount: number;
  remainingSec: number | null;
  answers: Record<string, string> | null;
}

export interface LiveRoomState {
  code: string;
  phase: 'LOBBY' | 'PLAYING' | 'REVEAL';
  roundNumber: number;
  roundLetter: string;
  endsAt: number | null;
  settings: {
    durationSec: TimerPreset;
    letterPool: LetterPoolMode;
    categories: CategorySpec[];
  };
  youAre: 0 | 1;
  players: [LiveRoomPlayerPublic, LiveRoomPlayerPublic | null];
  overrides: ManualOverrides;
  aiVerdicts: AiVerdictMap;
  aiJudgeStatus: 'idle' | 'pending' | 'done' | 'error';
  aiJudgeError: string | null;
}
