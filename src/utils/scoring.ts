import type {
  AiVerdictMap,
  AnswerStatus,
  CategoryMeta,
  CategorySpec,
  DuelTitleInfo,
  EvaluatedCell,
  EvaluatedRow,
  InvalidReason,
  LetterPoolMode,
  ManualOverrides,
  OverrideKey,
  PlayerAnswers,
  SameBrainMatch,
  ScorecardSummary,
  TimerPreset,
} from '../types/game';

export const BUILTIN_CATEGORIES: CategorySpec[] = [
  {
    id: 'Name',
    title: 'Name',
    cue: 'First name, full name, or notable figure',
  },
  {
    id: 'Place',
    title: 'Place',
    cue: 'City, country, region, or landmark',
  },
  {
    id: 'Animal',
    title: 'Animal',
    cue: 'Mammal, bird, sea creature, or insect',
  },
  {
    id: 'Thing',
    title: 'Thing',
    cue: 'Tangible everyday object or artifact',
  },
  {
    id: 'Tech',
    title: 'Tech',
    cue: 'App, hardware, protocol, or tech brand',
  },
  {
    id: 'Songs',
    title: 'Songs',
    cue: 'Track title or famous musical piece',
  },
  {
    id: 'Movies',
    title: 'Movies',
    cue: 'Film title or animated feature',
  },
  {
    id: 'Food',
    title: 'Food & Drink',
    cue: 'Dish, ingredient, fruit, or beverage',
  },
  {
    id: 'Brands',
    title: 'Brands',
    cue: 'Company, label, or well-known maker',
  },
  {
    id: 'Sports',
    title: 'Sports',
    cue: 'Sport, team, athlete, or equipment',
  },
  {
    id: 'Books',
    title: 'Books',
    cue: 'Novel, nonfiction title, or series',
  },
  {
    id: 'Professions',
    title: 'Professions',
    cue: 'Job, trade, or occupation',
  },
];

export const DEFAULT_CATEGORY_IDS = ['Name', 'Place', 'Animal', 'Thing', 'Tech'];

export const STANDARD_LETTERS = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L',
  'M', 'N', 'O', 'P', 'R', 'S', 'T', 'U', 'V', 'W', 'Y',
] as const;

export const ALL_LETTERS = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M',
  'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z',
] as const;

export const POINTS_BY_STATUS: Record<AnswerStatus, number> = {
  unique: 10,
  shared: 5,
  invalid: 0,
};

export function resolveActiveCategories(
  selectedIds: string[],
  customCategories: CategorySpec[]
): CategoryMeta[] {
  const all = [...BUILTIN_CATEGORIES, ...customCategories];
  const byId = new Map(all.map((item) => [item.id, item]));
  const chosen: CategoryMeta[] = [];

  selectedIds.forEach((id) => {
    const spec = byId.get(id);
    if (spec) {
      chosen.push({
        id: spec.id,
        title: spec.title,
        cue: spec.cue,
        indexLabel: String(chosen.length + 1).padStart(2, '0'),
      });
    }
  });

  if (chosen.length === 0) {
    return BUILTIN_CATEGORIES.slice(0, 5).map((spec, idx) => ({
      ...spec,
      indexLabel: String(idx + 1).padStart(2, '0'),
    }));
  }

  return chosen;
}

export function specsToMetas(specs: CategorySpec[]): CategoryMeta[] {
  return specs.map((spec, idx) => ({
    ...spec,
    indexLabel: String(idx + 1).padStart(2, '0'),
  }));
}

export function createEmptyAnswers(categories: CategorySpec[]): PlayerAnswers {
  const out: PlayerAnswers = {};
  for (const cat of categories) {
    out[cat.id] = '';
  }
  return out;
}

export function pickRandomLetter(
  mode: LetterPoolMode,
  previousLetter?: string
): string {
  const pool = mode === 'all' ? [...ALL_LETTERS] : [...STANDARD_LETTERS];
  const candidates =
    previousLetter && pool.length > 1
      ? pool.filter((letter) => letter !== previousLetter)
      : pool;
  const idx = Math.floor(Math.random() * candidates.length);
  return candidates[idx];
}

export function extractFirstAlphaChar(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/[a-zA-Z]/);
  return match ? match[0].toUpperCase() : null;
}

export function matchesRoundLetter(input: string, roundLetter: string): boolean {
  const first = extractFirstAlphaChar(input);
  if (!first) return false;
  return first === roundLetter.toUpperCase();
}

export function countFilledCategories(
  answers: PlayerAnswers,
  categories: CategorySpec[]
): number {
  return categories.reduce((count, cat) => {
    return (answers[cat.id] ?? '').trim().length > 0 ? count + 1 : count;
  }, 0);
}

function normalizeAnswer(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ');
}

function areAnswersDuplicate(a: string, b: string): boolean {
  const normA = normalizeAnswer(a);
  const normB = normalizeAnswer(b);
  if (!normA || !normB) return false;
  if (normA === normB) return true;

  const singularize = (word: string): string => {
    if (
      word.length > 3 &&
      word.endsWith('s') &&
      !word.endsWith('ss') &&
      !word.endsWith('us') &&
      !word.endsWith('is')
    ) {
      return word.slice(0, -1);
    }
    return word;
  };

  return singularize(normA) === singularize(normB);
}

function validateRawAnswer(
  raw: string,
  roundLetter: string,
  aiVerdict?: { valid: boolean; reason: string }
): { valid: boolean; reason: InvalidReason | null; aiReason: string | null } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, reason: 'blank', aiReason: null };
  }
  const alnum = trimmed.replace(/[^a-zA-Z0-9]/g, '');
  if (alnum.length < 2) {
    return { valid: false, reason: 'too_short', aiReason: null };
  }
  if (!matchesRoundLetter(trimmed, roundLetter)) {
    return { valid: false, reason: 'wrong_letter', aiReason: null };
  }
  if (aiVerdict && !aiVerdict.valid) {
    return {
      valid: false,
      reason: 'ai_rejected',
      aiReason: aiVerdict.reason || 'Flagged by AI Referee',
    };
  }
  return {
    valid: true,
    reason: null,
    aiReason: aiVerdict?.reason || null,
  };
}

export function getNextStatus(current: AnswerStatus): AnswerStatus {
  if (current === 'unique') return 'shared';
  if (current === 'shared') return 'invalid';
  return 'unique';
}

export function makeOverrideKey(
  playerIndex: 0 | 1,
  categoryId: string
): OverrideKey {
  return `${playerIndex}:${categoryId}`;
}

function computeDuelTitle(params: {
  cells: EvaluatedCell[];
  total: number;
  opponentTotal: number;
  isWinner: boolean;
  isTie: boolean;
  sameBrainCount: number;
  remainingSec: number | null;
  durationSec: TimerPreset;
}): DuelTitleInfo {
  const {
    cells,
    total,
    opponentTotal,
    isWinner,
    isTie,
    sameBrainCount,
    remainingSec,
    durationSec,
  } = params;

  const totalCount = cells.length;
  const uniqueCount = cells.filter((c) => c.effectiveStatus === 'unique').length;
  const validCount = cells.filter(
    (c) => c.effectiveStatus === 'unique' || c.effectiveStatus === 'shared'
  ).length;
  const margin = Math.abs(total - opponentTotal);

  if (validCount === 0) {
    return { title: 'Frozen Clock', detail: '0 valid entries' };
  }

  if (
    (isWinner || isTie) &&
    remainingSec !== null &&
    remainingSec >= Math.ceil(durationSec * 0.35) &&
    validCount >= Math.max(2, Math.ceil(totalCount * 0.6))
  ) {
    return {
      title: 'Speed Demon',
      detail: `${remainingSec}s left on clock`,
    };
  }

  if (validCount === totalCount && uniqueCount === totalCount && totalCount >= 3) {
    return {
      title: 'Untouched',
      detail: `All ${totalCount} unique`,
    };
  }

  if (validCount === totalCount && (isWinner || isTie)) {
    return {
      title: 'Clean Sweep',
      detail: `${validCount} of ${totalCount} valid`,
    };
  }

  if (sameBrainCount >= 2 || (isTie && sameBrainCount >= 1)) {
    return {
      title: 'Mind Reader',
      detail: `${sameBrainCount} Same-Brain ${sameBrainCount === 1 ? 'match' : 'matches'}`,
    };
  }

  if (isWinner && remainingSec !== null && remainingSec <= 5) {
    return {
      title: 'Clutch Finisher',
      detail: remainingSec === 0 ? 'Buzzer finish' : `${remainingSec}s left`,
    };
  }

  if (!isWinner && !isTie && margin <= 5 && total > 0) {
    return {
      title: 'Photo Finish',
      detail: `Within ${margin} pts`,
    };
  }

  if (uniqueCount === validCount && validCount >= 2) {
    return {
      title: 'Original Thinker',
      detail: `${uniqueCount} unique ${uniqueCount === 1 ? 'pick' : 'picks'}`,
    };
  }

  if (sameBrainCount === 1) {
    return {
      title: 'Tuned In',
      detail: `${validCount} valid · 1 match`,
    };
  }

  if (isWinner) {
    return {
      title: 'Sharp Shot',
      detail: `${uniqueCount} unique · ${validCount} valid`,
    };
  }

  return {
    title: 'Wildcard',
    detail: `${validCount} of ${totalCount} valid`,
  };
}

export function evaluateScorecard(
  roundLetter: string,
  categories: CategoryMeta[],
  p1Answers: PlayerAnswers,
  p2Answers: PlayerAnswers,
  overrides: ManualOverrides,
  aiVerdicts: AiVerdictMap = {},
  timing: {
    durationSec: TimerPreset;
    p1RemainingSec?: number | null;
    p2RemainingSec?: number | null;
  } = { durationSec: 60 }
): ScorecardSummary {
  let p1Total = 0;
  let p2Total = 0;
  let hasOverrides = false;
  const sameBrainMatches: SameBrainMatch[] = [];

  const rows: EvaluatedRow[] = categories.map((category) => {
    const raw1 = p1Answers[category.id] ?? '';
    const raw2 = p2Answers[category.id] ?? '';

    const key1 = makeOverrideKey(0, category.id);
    const key2 = makeOverrideKey(1, category.id);

    const check1 = validateRawAnswer(raw1, roundLetter, aiVerdicts[key1]);
    const check2 = validateRawAnswer(raw2, roundLetter, aiVerdicts[key2]);

    const isSharedAuto =
      check1.valid && check2.valid && areAnswersDuplicate(raw1, raw2);

    const auto1: AnswerStatus = !check1.valid
      ? 'invalid'
      : isSharedAuto
        ? 'shared'
        : 'unique';

    const auto2: AnswerStatus = !check2.valid
      ? 'invalid'
      : isSharedAuto
        ? 'shared'
        : 'unique';

    const override1 = raw1.trim().length > 0 ? overrides[key1] : undefined;
    const override2 = raw2.trim().length > 0 ? overrides[key2] : undefined;

    const effective1 = override1 ?? auto1;
    const effective2 = override2 ?? auto2;

    const isOverridden1 = override1 !== undefined && override1 !== auto1;
    const isOverridden2 = override2 !== undefined && override2 !== auto2;

    if (isOverridden1 || isOverridden2) {
      hasOverrides = true;
    }

    const p1Points = POINTS_BY_STATUS[effective1];
    const p2Points = POINTS_BY_STATUS[effective2];

    p1Total += p1Points;
    p2Total += p2Points;

    const isSameBrain =
      effective1 === 'shared' &&
      effective2 === 'shared' &&
      raw1.trim().length > 0 &&
      raw2.trim().length > 0;

    if (isSameBrain) {
      sameBrainMatches.push({
        categoryTitle: category.title,
        word: raw1.trim(),
      });
    }

    const p1Cell: EvaluatedCell = {
      raw: raw1.trim(),
      isBlank: raw1.trim().length === 0,
      autoStatus: auto1,
      effectiveStatus: effective1,
      isOverridden: isOverridden1,
      invalidReason:
        effective1 === 'invalid' ? check1.reason ?? 'manual' : null,
      aiReason: check1.aiReason,
      points: p1Points,
    };

    const p2Cell: EvaluatedCell = {
      raw: raw2.trim(),
      isBlank: raw2.trim().length === 0,
      autoStatus: auto2,
      effectiveStatus: effective2,
      isOverridden: isOverridden2,
      invalidReason:
        effective2 === 'invalid' ? check2.reason ?? 'manual' : null,
      aiReason: check2.aiReason,
      points: p2Points,
    };

    return {
      category,
      p1: p1Cell,
      p2: p2Cell,
      isSameBrain,
    };
  });

  const winner: 0 | 1 | 'tie' =
    p1Total > p2Total ? 0 : p2Total > p1Total ? 1 : 'tie';

  const p1Title = computeDuelTitle({
    cells: rows.map((r) => r.p1),
    total: p1Total,
    opponentTotal: p2Total,
    isWinner: winner === 0,
    isTie: winner === 'tie',
    sameBrainCount: sameBrainMatches.length,
    remainingSec: timing.p1RemainingSec ?? null,
    durationSec: timing.durationSec,
  });

  const p2Title = computeDuelTitle({
    cells: rows.map((r) => r.p2),
    total: p2Total,
    opponentTotal: p1Total,
    isWinner: winner === 1,
    isTie: winner === 'tie',
    sameBrainCount: sameBrainMatches.length,
    remainingSec: timing.p2RemainingSec ?? null,
    durationSec: timing.durationSec,
  });

  let highlightNote: string | null = null;
  if (sameBrainMatches.length === 1) {
    highlightNote = `Same Brain on ${sameBrainMatches[0].categoryTitle}: "${sameBrainMatches[0].word}"`;
  } else if (sameBrainMatches.length > 1) {
    const joined = sameBrainMatches
      .slice(0, 3)
      .map((m) => `${m.categoryTitle} ("${m.word}")`)
      .join(' · ');
    highlightNote = `Same Brain ×${sameBrainMatches.length}: ${joined}`;
  } else if (winner !== 'tie' && Math.abs(p1Total - p2Total) <= 5) {
    highlightNote = 'Photo finish — separated by 5 pts';
  } else if (rows.length > 1) {
    const lastRow = rows[rows.length - 1];
    if (lastRow.p1.points !== lastRow.p2.points) {
      highlightNote = `Swung on ${lastRow.category.title} (+${Math.max(lastRow.p1.points, lastRow.p2.points)})`;
    }
  }

  return {
    rows,
    p1Total,
    p2Total,
    winner,
    hasOverrides,
    p1Title,
    p2Title,
    sameBrainMatches,
    highlightNote,
  };
}
