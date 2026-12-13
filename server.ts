import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const STANDARD_LETTERS = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L',
  'M', 'N', 'O', 'P', 'R', 'S', 'T', 'U', 'V', 'W', 'Y',
] as const;

const ALL_LETTERS = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M',
  'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z',
] as const;

type RoomPhase = 'LOBBY' | 'PLAYING' | 'REVEAL';
type TimerPreset = 45 | 60 | 90;
type LetterPoolMode = 'standard' | 'all';
type AnswerStatus = 'unique' | 'shared' | 'invalid';

interface CategorySpec {
  id: string;
  title: string;
  cue: string;
}

interface RoomSettings {
  durationSec: TimerPreset;
  letterPool: LetterPoolMode;
  categories: CategorySpec[];
}

interface AiVerdict {
  valid: boolean;
  reason: string;
}

interface PlayerSlot {
  name: string;
  token: string;
  connected: boolean;
  socket: WebSocket | null;
  answers: Record<string, string>;
  filledCount: number;
  remainingSec: number | null;
  lockedIn: boolean;
}

interface RoomState {
  code: string;
  phase: RoomPhase;
  roundNumber: number;
  roundLetter: string;
  endsAt: number | null;
  settings: RoomSettings;
  players: [PlayerSlot, PlayerSlot | null];
  overrides: Record<string, AnswerStatus>;
  aiVerdicts: Record<string, AiVerdict>;
  aiJudgeStatus: 'idle' | 'pending' | 'done' | 'error';
  aiJudgeError: string | null;
  timerHandle: ReturnType<typeof setTimeout> | null;
  updatedAt: number;
}

const rooms = new Map<string, RoomState>();

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(4);
    for (let i = 0; i < 4; i++) {
      code += chars[bytes[i] % chars.length];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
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

function sanitizeCategories(raw: unknown): CategorySpec[] {
  if (!Array.isArray(raw)) {
    return [
      { id: 'Name', title: 'Name', cue: 'First name, full name, or notable figure' },
      { id: 'Place', title: 'Place', cue: 'City, country, region, or landmark' },
      { id: 'Animal', title: 'Animal', cue: 'Mammal, bird, sea creature, or insect' },
      { id: 'Thing', title: 'Thing', cue: 'Tangible everyday object or artifact' },
      { id: 'Tech', title: 'Tech', cue: 'App, hardware, protocol, or tech brand' },
    ];
  }
  const seen = new Set<string>();
  const result: CategorySpec[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === 'string' ? rec.id.trim().slice(0, 32) : '';
    const title =
      typeof rec.title === 'string' ? rec.title.trim().slice(0, 32) : '';
    const cue =
      typeof rec.cue === 'string'
        ? rec.cue.trim().slice(0, 80)
        : 'Any fitting answer';
    if (!id || !title || seen.has(id.toLowerCase())) continue;
    seen.add(id.toLowerCase());
    result.push({ id, title, cue });
    if (result.length >= 10) break;
  }
  return result.length > 0
    ? result
    : [{ id: 'Name', title: 'Name', cue: 'First name, full name, or notable figure' }];
}

function sanitizeSettings(raw: unknown): RoomSettings {
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const durationSec: TimerPreset =
    rec.durationSec === 45 || rec.durationSec === 60 || rec.durationSec === 90
      ? rec.durationSec
      : 60;
  const letterPool: LetterPoolMode = rec.letterPool === 'all' ? 'all' : 'standard';
  const categories = sanitizeCategories(rec.categories);
  return { durationSec, letterPool, categories };
}

function sanitizeAnswers(
  raw: unknown,
  categories: CategorySpec[]
): Record<string, string> {
  const out: Record<string, string> = {};
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  for (const cat of categories) {
    const val = rec[cat.id];
    out[cat.id] = typeof val === 'string' ? val.trim().slice(0, 48) : '';
  }
  return out;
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

function extractFirstAlphaChar(input: string): string | null {
  const match = input.trim().match(/[a-zA-Z]/);
  return match ? match[0].toUpperCase() : null;
}

async function runAiJudge(
  roundLetter: string,
  categories: CategorySpec[],
  p1Answers: Record<string, string>,
  p2Answers: Record<string, string>
): Promise<{
  verdicts: Record<string, AiVerdict>;
  error: string | null;
}> {
  const ai = getGeminiClient();
  if (!ai) {
    return {
      verdicts: {},
      error:
        'AI Referee is unavailable because no Gemini API key is configured in Settings > Secrets. Using standard letter & duplicate scoring.',
    };
  }

  // Only send non-empty answers that at least start with the round letter
  interface CandidateItem {
    key: string;
    category: string;
    cue: string;
    answer: string;
  }

  const candidates: CandidateItem[] = [];
  for (const cat of categories) {
    const a1 = (p1Answers[cat.id] ?? '').trim();
    const a2 = (p2Answers[cat.id] ?? '').trim();

    if (
      a1.replace(/[^a-zA-Z0-9]/g, '').length >= 2 &&
      extractFirstAlphaChar(a1) === roundLetter.toUpperCase()
    ) {
      candidates.push({
        key: `0:${cat.id}`,
        category: cat.title,
        cue: cat.cue,
        answer: a1,
      });
    }
    if (
      a2.replace(/[^a-zA-Z0-9]/g, '').length >= 2 &&
      extractFirstAlphaChar(a2) === roundLetter.toUpperCase()
    ) {
      candidates.push({
        key: `1:${cat.id}`,
        category: cat.title,
        cue: cat.cue,
        answer: a2,
      });
    }
  }

  if (candidates.length === 0) {
    return { verdicts: {}, error: null };
  }

  try {
    const prompt = [
      `You are the referee for a casual party game like Scattergories ("Name, Place, Animal, Thing & Tech").`,
      `Round Letter: "${roundLetter}".`,
      `Evaluate each candidate answer below. Be fair, knowledgeable about real people, places, animals, objects, tech brands/apps/terms, songs, movies, books, and food, and reject obvious nonsense, random keyboard mashing, or items that clearly belong to a completely wrong category.`,
      `Return one verdict per candidate key with a concise reason (max 8 words).`,
      ``,
      `Candidates:`,
      JSON.stringify(candidates),
    ].join('\n');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              key: {
                type: Type.STRING,
                description: 'The exact candidate key provided in the input.',
              },
              valid: {
                type: Type.BOOLEAN,
                description:
                  'True if the answer reasonably fits the category and starts with the round letter; false if nonsense or wrong category.',
              },
              reason: {
                type: Type.STRING,
                description: 'Brief 3 to 8 word explanation.',
              },
            },
            required: ['key', 'valid', 'reason'],
          },
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '[]').trim()) as Array<{
      key: string;
      valid: boolean;
      reason: string;
    }>;

    const verdicts: Record<string, AiVerdict> = {};
    for (const item of parsed) {
      if (item && typeof item.key === 'string') {
        verdicts[item.key] = {
          valid: Boolean(item.valid),
          reason:
            typeof item.reason === 'string'
              ? item.reason.slice(0, 72)
              : '',
        };
      }
    }
    return { verdicts, error: null };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'AI Referee request failed.';
    return {
      verdicts: {},
      error: `AI Referee could not grade this round (${message}). Showing rule-based scores instead.`,
    };
  }
}

function serializeRoomForPlayer(room: RoomState, playerIndex: 0 | 1) {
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
        connected: p1.connected,
        lockedIn: p1.lockedIn,
        filledCount: p1.filledCount,
        remainingSec: revealAnswers ? p1.remainingSec : null,
        answers: revealAnswers || playerIndex === 0 ? p1.answers : null,
      },
      p2
        ? {
            name: p2.name,
            connected: p2.connected,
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

function broadcastRoom(room: RoomState) {
  room.updatedAt = Date.now();
  room.players.forEach((slot, idx) => {
    if (slot && slot.socket && slot.socket.readyState === WebSocket.OPEN) {
      slot.socket.send(
        JSON.stringify({
          type: 'room:state',
          state: serializeRoomForPlayer(room, idx as 0 | 1),
          clientToken: slot.token,
        })
      );
    }
  });
}

function finalizeRoomRound(room: RoomState) {
  if (room.phase !== 'PLAYING') return;
  if (room.timerHandle) {
    clearTimeout(room.timerHandle);
    room.timerHandle = null;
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
  broadcastRoom(room);
}

// Cleanup inactive rooms every 15 minutes
setInterval(() => {
  const cutoff = Date.now() - 2 * 60 * 60 * 1000;
  for (const [code, room] of rooms.entries()) {
    if (room.updatedAt < cutoff) {
      if (room.timerHandle) clearTimeout(room.timerHandle);
      rooms.delete(code);
    }
  }
}, 15 * 60 * 1000);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.json({
      ok: true,
      aiAvailable: Boolean(process.env.GEMINI_API_KEY?.trim()),
      liveRooms: true,
      liveTransport: 'ws',
    });
  });

  app.post('/api/judge', async (req, res) => {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Invalid request payload.' });
      return;
    }

    const roundLetterRaw =
      typeof body.roundLetter === 'string' ? body.roundLetter.trim() : '';
    if (!/^[a-zA-Z]$/.test(roundLetterRaw)) {
      res.status(400).json({ error: 'Valid single roundLetter is required.' });
      return;
    }
    const roundLetter = roundLetterRaw.toUpperCase();
    const categories = sanitizeCategories(body.categories);
    const p1Answers = sanitizeAnswers(body.p1Answers, categories);
    const p2Answers = sanitizeAnswers(body.p2Answers, categories);

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'AI Referee requires a Gemini API key in Settings > Secrets. You can still play and score with Auto + Player Tap.',
      });
      return;
    }

    const { verdicts, error } = await runAiJudge(
      roundLetter,
      categories,
      p1Answers,
      p2Answers
    );

    if (error) {
      res.status(502).json({ error, verdicts });
      return;
    }

    res.json({ verdicts });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let attachedRoomCode: string | null = null;
    let attachedPlayerIndex: 0 | 1 | null = null;

    const sendError = (message: string) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'room:error', message }));
      }
    };

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        sendError('Malformed message.');
        return;
      }

      const type = msg.type;

      if (type === 'room:create') {
        const code = generateRoomCode();
        const settings = sanitizeSettings(msg.settings);
        const playerName = sanitizeName(msg.playerName, 'Player 1');
        const token = crypto.randomBytes(16).toString('hex');

        const room: RoomState = {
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
              connected: true,
              socket: ws,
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
          timerHandle: null,
          updatedAt: Date.now(),
        };

        rooms.set(code, room);
        attachedRoomCode = code;
        attachedPlayerIndex = 0;
        broadcastRoom(room);
        return;
      }

      if (type === 'room:join') {
        const rawCode =
          typeof msg.roomCode === 'string'
            ? msg.roomCode.trim().toUpperCase()
            : '';
        const room = rooms.get(rawCode);
        if (!room) {
          sendError('Room not found. Check the 4-letter code and try again.');
          return;
        }

        const token =
          typeof msg.clientToken === 'string' ? msg.clientToken : '';

        // Reconnect existing player slot via token
        if (token && room.players[0].token === token) {
          room.players[0].socket = ws;
          room.players[0].connected = true;
          attachedRoomCode = room.code;
          attachedPlayerIndex = 0;
          broadcastRoom(room);
          return;
        }
        if (token && room.players[1] && room.players[1].token === token) {
          room.players[1].socket = ws;
          room.players[1].connected = true;
          attachedRoomCode = room.code;
          attachedPlayerIndex = 1;
          broadcastRoom(room);
          return;
        }

        if (room.players[1] !== null && room.players[1].connected) {
          sendError('This room already has two players.');
          return;
        }

        // Join as Player 2 (or reclaim disconnected Player 2 seat in LOBBY)
        const playerName = sanitizeName(msg.playerName, 'Player 2');
        const newToken = crypto.randomBytes(16).toString('hex');
        room.players[1] = {
          name: playerName,
          token: newToken,
          connected: true,
          socket: ws,
          answers: {},
          filledCount: 0,
          remainingSec: null,
          lockedIn: false,
        };
        attachedRoomCode = room.code;
        attachedPlayerIndex = 1;
        broadcastRoom(room);
        return;
      }

      // All remaining actions require an active attached room seat
      if (!attachedRoomCode || attachedPlayerIndex === null) {
        sendError('Join or create a room first.');
        return;
      }
      const room = rooms.get(attachedRoomCode);
      if (!room) {
        sendError('Room expired.');
        return;
      }

      if (type === 'room:update_name') {
        const slot = room.players[attachedPlayerIndex];
        if (!slot) return;
        slot.name = sanitizeName(
          msg.playerName,
          attachedPlayerIndex === 0 ? 'Player 1' : 'Player 2'
        );
        broadcastRoom(room);
        return;
      }

      if (type === 'room:update_settings') {
        if (attachedPlayerIndex !== 0) {
          sendError('Only the room host can update round settings.');
          return;
        }
        if (room.phase === 'PLAYING') {
          sendError('Cannot change settings mid-round.');
          return;
        }
        room.settings = sanitizeSettings(msg.settings);
        broadcastRoom(room);
        return;
      }

      if (type === 'round:start') {
        if (attachedPlayerIndex !== 0) {
          sendError('Only the room host can start the round.');
          return;
        }
        if (!room.players[1]) {
          sendError('Wait for Player 2 to join before starting.');
          return;
        }

        if (room.timerHandle) {
          clearTimeout(room.timerHandle);
          room.timerHandle = null;
        }

        room.roundNumber += 1;
        room.roundLetter = pickRandomLetter(
          room.settings.letterPool,
          room.roundLetter
        );
        room.phase = 'PLAYING';
        room.endsAt = Date.now() + room.settings.durationSec * 1000;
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

        // Server-authoritative round end fallback (+1200ms grace for network latency)
        const targetRound = room.roundNumber;
        room.timerHandle = setTimeout(() => {
          if (room.roundNumber === targetRound && room.phase === 'PLAYING') {
            finalizeRoomRound(room);
          }
        }, room.settings.durationSec * 1000 + 1200);

        broadcastRoom(room);
        return;
      }

      if (type === 'round:progress') {
        if (room.phase !== 'PLAYING') return;
        const slot = room.players[attachedPlayerIndex];
        if (!slot || slot.lockedIn) return;
        const count =
          typeof msg.filledCount === 'number'
            ? Math.max(
                0,
                Math.min(room.settings.categories.length, Math.floor(msg.filledCount))
              )
            : 0;
        slot.filledCount = count;
        broadcastRoom(room);
        return;
      }

      if (type === 'round:submit') {
        if (room.phase !== 'PLAYING') return;
        const slot = room.players[attachedPlayerIndex];
        if (!slot || slot.lockedIn) return;

        slot.answers = sanitizeAnswers(msg.answers, room.settings.categories);
        slot.filledCount = countFilled(slot.answers, room.settings.categories);
        slot.remainingSec = room.endsAt
          ? Math.max(0, Math.ceil((room.endsAt - Date.now()) / 1000))
          : 0;
        slot.lockedIn = true;

        const p1Locked = room.players[0].lockedIn;
        const p2Locked = Boolean(room.players[1]?.lockedIn);

        if (p1Locked && p2Locked) {
          finalizeRoomRound(room);
        } else {
          broadcastRoom(room);
        }
        return;
      }

      if (type === 'score:override') {
        if (room.phase !== 'REVEAL') return;
        const pIdx = msg.playerIndex === 0 || msg.playerIndex === 1 ? msg.playerIndex : null;
        const catId = typeof msg.categoryId === 'string' ? msg.categoryId : '';
        const status = msg.status;
        if (
          pIdx === null ||
          !room.settings.categories.some((c) => c.id === catId) ||
          (status !== 'unique' && status !== 'shared' && status !== 'invalid')
        ) {
          return;
        }
        room.overrides[`${pIdx}:${catId}`] = status;
        broadcastRoom(room);
        return;
      }

      if (type === 'score:reset_overrides') {
        if (room.phase !== 'REVEAL') return;
        room.overrides = {};
        broadcastRoom(room);
        return;
      }

      if (type === 'score:ask_ai') {
        if (room.phase !== 'REVEAL' || room.aiJudgeStatus === 'pending') return;
        const targetRound = room.roundNumber;
        room.aiJudgeStatus = 'pending';
        room.aiJudgeError = null;
        broadcastRoom(room);

        const p1Answers = room.players[0].answers;
        const p2Answers = room.players[1]?.answers ?? {};
        runAiJudge(
          room.roundLetter,
          room.settings.categories,
          p1Answers,
          p2Answers
        ).then(({ verdicts, error }) => {
          if (room.phase === 'REVEAL' && room.roundNumber === targetRound) {
            room.aiVerdicts = verdicts;
            room.aiJudgeStatus = error ? 'error' : 'done';
            room.aiJudgeError = error;
            broadcastRoom(room);
          }
        });
        return;
      }
    });

    ws.on('close', () => {
      if (!attachedRoomCode || attachedPlayerIndex === null) return;
      const room = rooms.get(attachedRoomCode);
      if (!room) return;
      const slot = room.players[attachedPlayerIndex];
      if (slot && slot.socket === ws) {
        slot.connected = false;
        slot.socket = null;
        broadcastRoom(room);
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
