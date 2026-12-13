import crypto from 'node:crypto';
import { getStore } from '@netlify/blobs';
import {
  type AiVerdict,
  type CategorySpec,
  runAiJudge,
  sanitizeAnswers,
  sanitizeCategories,
} from '../lib/judgeCore';

type RoomPhase = 'LOBBY' | 'PLAYING' | 'REVEAL';
type TimerPreset = 45 | 60 | 90;
type LetterPoolMode = 'standard' | 'all';
type AnswerStatus = 'unique' | 'shared' | 'invalid';

interface RoomSettings {
  durationSec: TimerPreset;
  letterPool: LetterPoolMode;
  categories: CategorySpec[];
}

interface StoredPlayerSlot {
  name: string;
  token: string;
  lastSeenAt: number;
  answers: Record<string, string>;
  filledCount: number;
  remainingSec: number | null;
  lockedIn: boolean;
}

interface StoredRoomState {
  code: string;
  phase: RoomPhase;
  roundNumber: number;
  roundLetter: string;
  endsAt: number | null;
  settings: RoomSettings;
  players: [StoredPlayerSlot, StoredPlayerSlot | null];
  overrides: Record<string, AnswerStatus>;
  aiVerdicts: Record<string, AiVerdict>;
  aiJudgeStatus: 'idle' | 'pending' | 'done' | 'error';
  aiJudgeError: string | null;
  updatedAt: number;
}

const STANDARD_LETTERS = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L',
  'M', 'N', 'O', 'P', 'R', 'S', 'T', 'U', 'V', 'W', 'Y',
] as const;

const ALL_LETTERS = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M',
  'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z',
] as const;

const ROOM_TTL_MS = 2 * 60 * 60 * 1000;
const PRESENCE_TIMEOUT_MS = 14 * 1000;
const HEARTBEAT_WRITE_INTERVAL_MS = 4 * 1000;

function getRoomStore() {
  return getStore({ name: 'npat-live-rooms', consistency: 'strong' });
}

function roomKey(code: string): string {
  return `room_${code}`;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(4);
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[bytes[i] % chars.length];
  }
  return code;
}

function pickRandomLetter(mode: LetterPoolMode, previous?: string): string {
  const pool = mode === 'all' ? [...ALL_LETTERS] : [...STANDARD_LETTERS];
  const candidates =
    previous && pool.length > 1
      ? pool.filter((l) => l !== previous)
      : pool;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

function sanitizeName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().slice(0, 24);
  return cleaned || fallback;
}

function sanitizeSettings(raw: unknown): RoomSettings {
  const rec =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const durationSec: TimerPreset =
    rec.durationSec === 45 || rec.durationSec === 60 || rec.durationSec === 90
      ? rec.durationSec
      : 60;
  const letterPool: LetterPoolMode =
    rec.letterPool === 'all' ? 'all' : 'standard';
  const categories = sanitizeCategories(rec.categories);
  return { durationSec, letterPool, categories };
}

function countFilled(
  answers: Record<string, string>,
  categories: CategorySpec[]
): number {
  return categories.reduce(
    (sum, cat) => (answers[cat.id]?.trim() ? sum + 1 : sum),
    0
  );
}

function isPlayerConnected(slot: StoredPlayerSlot | null, now: number): boolean {
  if (!slot) return false;
  return now - slot.lastSeenAt < PRESENCE_TIMEOUT_MS;
}

function maybeFinalizeExpiredRound(
  room: StoredRoomState,
  now: number
): boolean {
  if (
    room.phase !== 'PLAYING' ||
    !room.endsAt ||
    now < room.endsAt + 2500
  ) {
    return false;
  }

  if (!room.players[0].lockedIn) {
    room.players[0].remainingSec = 0;
  }
  if (room.players[1] && !room.players[1].lockedIn) {
    room.players[1].remainingSec = 0;
  }

  room.phase = 'REVEAL';
  room.endsAt = null;
  room.overrides = {};
  room.aiVerdicts = {};
  room.aiJudgeStatus = 'idle';
  room.aiJudgeError = null;
  room.updatedAt = now;
  return true;
}

function serializeRoomForPlayer(
  room: StoredRoomState,
  playerIndex: 0 | 1,
  now: number
) {
  const revealAnswers = room.phase === 'REVEAL';
  const p1 = room.players[0];
  const p2 = room.players[1];

  return {
    code: room.code,
    phase: room.phase,
    roundNumber: room.roundNumber,
    roundLetter: room.phase === 'LOBBY' ? '' : room.roundLetter,
    endsAt: room.endsAt,
    settings: room.settings,
    youAre: playerIndex,
    players: [
      {
        name: p1.name,
        connected: isPlayerConnected(p1, now),
        lockedIn: p1.lockedIn,
        filledCount: p1.filledCount,
        remainingSec: revealAnswers ? p1.remainingSec : null,
        answers: revealAnswers || playerIndex === 0 ? p1.answers : null,
      },
      p2
        ? {
            name: p2.name,
            connected: isPlayerConnected(p2, now),
            lockedIn: p2.lockedIn,
            filledCount: p2.filledCount,
            remainingSec: revealAnswers ? p2.remainingSec : null,
            answers: revealAnswers || playerIndex === 1 ? p2.answers : null,
          }
        : null,
    ],
    overrides: revealAnswers ? room.overrides : {},
    aiVerdicts: revealAnswers ? room.aiVerdicts : {},
    aiJudgeStatus: room.aiJudgeStatus,
    aiJudgeError: room.aiJudgeError,
  };
}

function findPlayerIndex(
  room: StoredRoomState,
  token: string
): 0 | 1 | null {
  if (!token) return null;
  if (room.players[0].token === token) return 0;
  if (room.players[1] && room.players[1].token === token) return 1;
  return null;
}

function normalizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().toUpperCase();
  return /^[A-Z0-9]{4,6}$/.test(cleaned) ? cleaned : '';
}

async function loadRoomWithEtag(
  store: ReturnType<typeof getRoomStore>,
  code: string
): Promise<{ room: StoredRoomState; etag: string } | null> {
  const entry = await store.getWithMetadata(roomKey(code), {
    type: 'json',
    consistency: 'strong',
  });
  if (!entry || !entry.data || typeof entry.data !== 'object') {
    return null;
  }
  const room = entry.data as StoredRoomState;
  if (Date.now() - room.updatedAt > ROOM_TTL_MS) {
    return null;
  }
  return {
    room,
    etag: entry.etag ?? '',
  };
}

async function mutateRoom(
  store: ReturnType<typeof getRoomStore>,
  code: string,
  mutator: (
    room: StoredRoomState,
    now: number
  ) =>
    | { ok: true; save: boolean; extra?: Record<string, unknown> }
    | { ok: false; status: number; message: string }
): Promise<Response> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const loaded = await loadRoomWithEtag(store, code);
    if (!loaded) {
      return Response.json(
        { error: 'Room not found or expired. Check the 4-letter code.' },
        { status: 404 }
      );
    }

    const { room, etag } = loaded;
    const now = Date.now();
    const expiredChanged = maybeFinalizeExpiredRound(room, now);
    const result = mutator(room, now);

    if (!result.ok) {
      return Response.json(
        { error: result.message },
        { status: result.status }
      );
    }

    if (result.save || expiredChanged) {
      room.updatedAt = now;
      const write = await store.setJSON(
        roomKey(code),
        room,
        etag ? { onlyIfMatch: etag } : undefined
      );
      if (!write.modified) {
        continue;
      }
    }

    return Response.json(result.extra ?? { ok: true });
  }

  return Response.json(
    { error: 'Room is busy. Please try again.' },
    { status: 409 }
  );
}

export default async function handler(req: Request): Promise<Response> {
  let store: ReturnType<typeof getRoomStore>;
  try {
    store = getRoomStore();
  } catch {
    return Response.json(
      { error: 'Live room storage is unavailable on this deployment.' },
      { status: 503 }
    );
  }

  const clientTokenHeader = req.headers.get('x-client-token')?.trim() ?? '';

  if (req.method === 'GET') {
    const url = new URL(req.url);
    const code = normalizeRoomCode(url.searchParams.get('code'));
    if (!code) {
      return Response.json(
        { error: 'Valid room code is required.' },
        { status: 400 }
      );
    }

    return mutateRoom(store, code, (room, now) => {
      const playerIndex = findPlayerIndex(room, clientTokenHeader);
      if (playerIndex === null) {
        return { ok: false, status: 403, message: 'Invalid room session.' };
      }

      const slot = room.players[playerIndex];
      let shouldSave = false;
      if (slot && now - slot.lastSeenAt > HEARTBEAT_WRITE_INTERVAL_MS) {
        slot.lastSeenAt = now;
        shouldSave = true;
      }

      return {
        ok: true,
        save: shouldSave,
        extra: {
          state: serializeRoomForPlayer(room, playerIndex, now),
        },
      };
    });
  }

  if (req.method !== 'POST') {
    return Response.json({ error: 'Method not allowed.' }, { status: 405 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const action =
    typeof body.action === 'string'
      ? body.action
      : typeof body.type === 'string'
        ? body.type
        : '';

  if (action === 'room:create') {
    const settings = sanitizeSettings(body.settings);
    const playerName = sanitizeName(body.playerName, 'Player 1');
    const token = crypto.randomBytes(16).toString('hex');
    const now = Date.now();

    for (let attempt = 0; attempt < 8; attempt++) {
      const code = generateRoomCode();
      const room: StoredRoomState = {
        code,
        phase: 'LOBBY',
        roundNumber: 0,
        roundLetter: '',
        endsAt: null,
        settings,
        players: [
          {
            name: playerName,
            token,
            lastSeenAt: now,
            answers: {},
            filledCount: 0,
            remainingSec: null,
            lockedIn: false,
          },
          null,
        ],
        overrides: {},
        aiVerdicts: {},
        aiJudgeStatus: 'idle',
        aiJudgeError: null,
        updatedAt: now,
      };

      const write = await store.setJSON(roomKey(code), room, {
        onlyIfNew: true,
      });
      if (write.modified) {
        return Response.json({
          state: serializeRoomForPlayer(room, 0, now),
          clientToken: token,
        });
      }
    }

    return Response.json(
      { error: 'Could not allocate a unique room code. Please try again.' },
      { status: 503 }
    );
  }

  const code = normalizeRoomCode(body.roomCode);
  if (!code) {
    return Response.json(
      { error: 'Room not found. Check the 4-letter code and try again.' },
      { status: 400 }
    );
  }

  if (action === 'room:join') {
    const bodyToken =
      typeof body.clientToken === 'string' ? body.clientToken.trim() : '';
    const token = bodyToken || clientTokenHeader;

    return mutateRoom(store, code, (room, now) => {
      if (token && room.players[0].token === token) {
        room.players[0].lastSeenAt = now;
        return {
          ok: true,
          save: true,
          extra: {
            state: serializeRoomForPlayer(room, 0, now),
            clientToken: room.players[0].token,
          },
        };
      }

      if (token && room.players[1] && room.players[1].token === token) {
        room.players[1].lastSeenAt = now;
        return {
          ok: true,
          save: true,
          extra: {
            state: serializeRoomForPlayer(room, 1, now),
            clientToken: room.players[1].token,
          },
        };
      }

      if (
        room.players[1] !== null &&
        isPlayerConnected(room.players[1], now)
      ) {
        return {
          ok: false,
          status: 409,
          message: 'This room already has two players.',
        };
      }

      const playerName = sanitizeName(body.playerName, 'Player 2');
      const newToken = crypto.randomBytes(16).toString('hex');
      room.players[1] = {
        name: playerName,
        token: newToken,
        lastSeenAt: now,
        answers: {},
        filledCount: 0,
        remainingSec: null,
        lockedIn: false,
      };

      return {
        ok: true,
        save: true,
        extra: {
          state: serializeRoomForPlayer(room, 1, now),
          clientToken: newToken,
        },
      };
    });
  }

  const token =
    clientTokenHeader ||
    (typeof body.clientToken === 'string' ? body.clientToken.trim() : '');

  if (action === 'score:ask_ai') {
    const loaded = await loadRoomWithEtag(store, code);
    if (!loaded) {
      return Response.json({ error: 'Room expired.' }, { status: 404 });
    }
    const playerIndex = findPlayerIndex(loaded.room, token);
    if (playerIndex === null) {
      return Response.json({ error: 'Invalid room session.' }, { status: 403 });
    }

    const nowPre = Date.now();
    maybeFinalizeExpiredRound(loaded.room, nowPre);

    if (loaded.room.phase !== 'REVEAL') {
      return Response.json({
        state: serializeRoomForPlayer(loaded.room, playerIndex, nowPre),
      });
    }

    const targetRound = loaded.room.roundNumber;
    const { verdicts, error } = await runAiJudge(
      loaded.room.roundLetter,
      loaded.room.settings.categories,
      loaded.room.players[0].answers,
      loaded.room.players[1]?.answers ?? {}
    );

    return mutateRoom(store, code, (room, now) => {
      const idx = findPlayerIndex(room, token);
      if (idx === null) {
        return { ok: false, status: 403, message: 'Invalid room session.' };
      }
      if (room.phase === 'REVEAL' && room.roundNumber === targetRound) {
        room.aiVerdicts = verdicts;
        room.aiJudgeStatus = error ? 'error' : 'done';
        room.aiJudgeError = error;
        const slot = room.players[idx];
        if (slot) slot.lastSeenAt = now;
      }
      return {
        ok: true,
        save: true,
        extra: { state: serializeRoomForPlayer(room, idx, now) },
      };
    });
  }

  return mutateRoom(store, code, (room, now) => {
    const playerIndex = findPlayerIndex(room, token);
    if (playerIndex === null) {
      return { ok: false, status: 403, message: 'Invalid room session.' };
    }

    const slot = room.players[playerIndex];
    if (slot) {
      slot.lastSeenAt = now;
    }

    if (action === 'room:leave') {
      if (slot) {
        slot.lastSeenAt = 0;
      }
      return {
        ok: true,
        save: true,
        extra: { ok: true },
      };
    }

    if (action === 'round:start') {
      if (playerIndex !== 0) {
        return {
          ok: false,
          status: 403,
          message: 'Only the room host can start the round.',
        };
      }
      if (!room.players[1]) {
        return {
          ok: false,
          status: 409,
          message: 'Wait for Player 2 to join before starting.',
        };
      }

      room.roundNumber += 1;
      room.roundLetter = pickRandomLetter(
        room.settings.letterPool,
        room.roundLetter
      );
      room.phase = 'PLAYING';
      room.endsAt = now + room.settings.durationSec * 1000;
      room.overrides = {};
      room.aiVerdicts = {};
      room.aiJudgeStatus = 'idle';
      room.aiJudgeError = null;

      room.players[0].answers = {};
      room.players[0].filledCount = 0;
      room.players[0].remainingSec = null;
      room.players[0].lockedIn = false;

      room.players[1].answers = {};
      room.players[1].filledCount = 0;
      room.players[1].remainingSec = null;
      room.players[1].lockedIn = false;

      return {
        ok: true,
        save: true,
        extra: { state: serializeRoomForPlayer(room, playerIndex, now) },
      };
    }

    if (action === 'round:progress') {
      if (room.phase === 'PLAYING' && slot && !slot.lockedIn) {
        const count =
          typeof body.filledCount === 'number'
            ? Math.max(
                0,
                Math.min(
                  room.settings.categories.length,
                  Math.floor(body.filledCount)
                )
              )
            : 0;
        slot.filledCount = count;
      }
      return {
        ok: true,
        save: true,
        extra: { state: serializeRoomForPlayer(room, playerIndex, now) },
      };
    }

    if (action === 'round:submit') {
      if (room.phase === 'PLAYING' && slot && !slot.lockedIn) {
        slot.answers = sanitizeAnswers(body.answers, room.settings.categories);
        slot.filledCount = countFilled(
          slot.answers,
          room.settings.categories
        );
        slot.remainingSec = room.endsAt
          ? Math.max(0, Math.ceil((room.endsAt - now) / 1000))
          : 0;
        slot.lockedIn = true;

        const p1Locked = room.players[0].lockedIn;
        const p2Locked = Boolean(room.players[1]?.lockedIn);

        if (p1Locked && p2Locked) {
          room.phase = 'REVEAL';
          room.endsAt = null;
          room.overrides = {};
          room.aiVerdicts = {};
          room.aiJudgeStatus = 'idle';
          room.aiJudgeError = null;
        }
      }
      return {
        ok: true,
        save: true,
        extra: { state: serializeRoomForPlayer(room, playerIndex, now) },
      };
    }

    if (action === 'score:override') {
      if (room.phase === 'REVEAL') {
        const pIdx =
          body.playerIndex === 0 || body.playerIndex === 1
            ? body.playerIndex
            : null;
        const catId =
          typeof body.categoryId === 'string' ? body.categoryId : '';
        const status = body.status;
        if (
          pIdx !== null &&
          room.settings.categories.some((c) => c.id === catId) &&
          (status === 'unique' || status === 'shared' || status === 'invalid')
        ) {
          room.overrides[`${pIdx}:${catId}`] = status;
        }
      }
      return {
        ok: true,
        save: true,
        extra: { state: serializeRoomForPlayer(room, playerIndex, now) },
      };
    }

    if (action === 'score:reset_overrides') {
      if (room.phase === 'REVEAL') {
        room.overrides = {};
      }
      return {
        ok: true,
        save: true,
        extra: { state: serializeRoomForPlayer(room, playerIndex, now) },
      };
    }

    return { ok: false, status: 400, message: 'Unknown room action.' };
  });
}
