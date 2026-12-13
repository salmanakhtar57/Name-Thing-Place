import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  AiVerdictMap,
  AnswerStatus,
  GameConfig,
  GamePhase,
  LiveRoomState,
  ManualOverrides,
  PlayerAnswers,
  ThemeMode,
} from './types/game';
import {
  BUILTIN_CATEGORIES,
  DEFAULT_CATEGORY_IDS,
  countFilledCategories,
  createEmptyAnswers,
  makeOverrideKey,
  pickRandomLetter,
  resolveActiveCategories,
  specsToMetas,
} from './utils/scoring';
import { soundEngine } from './utils/audio';
import { SetupView } from './components/SetupView';
import { RoundView } from './components/RoundView';
import { HandoffView } from './components/HandoffView';
import { ScorecardView } from './components/ScorecardView';
import { LiveLobbyView } from './components/LiveLobbyView';

const STORAGE_KEY = 'npat_tech_config_v2';
const LIVE_SERVER_URL =
  (import.meta.env.VITE_LIVE_SERVER_URL as string | undefined)
    ?.trim()
    .replace(/\/+$/, '') || '';

function buildLiveWebSocketUrl(): string {
  if (LIVE_SERVER_URL) {
    try {
      const parsed = new URL(LIVE_SERVER_URL);
      const wsProtocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      const basePath = parsed.pathname.replace(/\/+$/, '');
      return `${wsProtocol}//${parsed.host}${basePath}/ws`;
    } catch {
      // Fall through to same-origin WebSocket URL if env var is malformed
    }
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

const DEFAULT_CONFIG: GameConfig = {
  playMode: 'pass-and-play',
  playerNames: ['', ''],
  durationSec: 60,
  letterPool: 'standard',
  selectedCategoryIds: [...DEFAULT_CATEGORY_IDS],
  customCategories: [],
  soundEnabled: true,
  themeMode: 'system',
};

function loadInitialConfig(): GameConfig {
  const urlParams =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search)
      : null;
  const urlRoom = urlParams?.get('room')?.trim().toUpperCase();

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return urlRoom ? { ...DEFAULT_CONFIG, playMode: 'live-room' } : DEFAULT_CONFIG;
    }
    const parsed = JSON.parse(raw) as Partial<GameConfig>;
    return {
      playMode: urlRoom
        ? 'live-room'
        : parsed.playMode === 'live-room'
          ? 'live-room'
          : 'pass-and-play',
      playerNames: [
        typeof parsed.playerNames?.[0] === 'string'
          ? parsed.playerNames[0]
          : '',
        typeof parsed.playerNames?.[1] === 'string'
          ? parsed.playerNames[1]
          : '',
      ],
      durationSec:
        parsed.durationSec === 45 ||
        parsed.durationSec === 60 ||
        parsed.durationSec === 90
          ? parsed.durationSec
          : 60,
      letterPool: parsed.letterPool === 'all' ? 'all' : 'standard',
      selectedCategoryIds:
        Array.isArray(parsed.selectedCategoryIds) &&
        parsed.selectedCategoryIds.length > 0
          ? parsed.selectedCategoryIds.filter((id) => typeof id === 'string')
          : [...DEFAULT_CATEGORY_IDS],
      customCategories: Array.isArray(parsed.customCategories)
        ? parsed.customCategories
        : [],
      soundEnabled:
        typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
      themeMode:
        parsed.themeMode === 'light' ||
        parsed.themeMode === 'dark' ||
        parsed.themeMode === 'system'
          ? parsed.themeMode
          : 'system',
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

function getInitialRoomCode(): string {
  if (typeof window === 'undefined') return '';
  return (
    new URLSearchParams(window.location.search)
      .get('room')
      ?.trim()
      .toUpperCase() ?? ''
  );
}

export default function App() {
  const [config, setConfig] = useState<GameConfig>(() => loadInitialConfig());
  const [initialRoomCode] = useState<string>(() => getInitialRoomCode());
  const [phase, setPhase] = useState<GamePhase>('SETUP');
  const [aiAvailable, setAiAvailable] = useState<boolean | null>(null);
  const [liveRoomsAvailable, setLiveRoomsAvailable] = useState<boolean | null>(
    LIVE_SERVER_URL ? true : null
  );
  const [liveTransport, setLiveTransport] = useState<'ws' | 'poll'>('ws');

  // Pass-and-play state
  const [roundNumber, setRoundNumber] = useState<number>(1);
  const [roundLetter, setRoundLetter] = useState<string>('S');
  const [p1Answers, setP1Answers] = useState<PlayerAnswers>({});
  const [p2Answers, setP2Answers] = useState<PlayerAnswers>({});
  const [p1RemainingSec, setP1RemainingSec] = useState<number | null>(null);
  const [p2RemainingSec, setP2RemainingSec] = useState<number | null>(null);
  const [overrides, setOverrides] = useState<ManualOverrides>({});
  const [aiVerdicts, setAiVerdicts] = useState<AiVerdictMap>({});
  const [aiJudgeStatus, setAiJudgeStatus] = useState<
    'idle' | 'pending' | 'done' | 'error'
  >('idle');
  const [aiJudgeError, setAiJudgeError] = useState<string | null>(null);

  // Live simultaneous room state
  const [liveRoom, setLiveRoom] = useState<LiveRoomState | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [isConnectingLive, setIsConnectingLive] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const clientTokenRef = useRef<string | null>(null);
  const activeRoomCodeRef = useRef<string | null>(null);
  const liveTransportRef = useRef<'ws' | 'poll'>('ws');
  const liveMutationSeqRef = useRef<number>(0);
  const pollInFlightRef = useRef<boolean>(false);
  const aiPollLockRef = useRef<boolean>(false);
  const prevLivePhaseRef = useRef<string | null>(null);
  const soundEnabledRef = useRef<boolean>(config.soundEnabled);

  useEffect(() => {
    soundEnabledRef.current = config.soundEnabled;
  }, [config.soundEnabled]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {
      // Ignore storage quota errors
    }
  }, [config]);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const applyTheme = () => {
      const isDark =
        config.themeMode === 'dark' ||
        (config.themeMode === 'system' && media.matches);
      document.documentElement.classList.toggle('dark', isDark);
      document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
    };

    applyTheme();
    if (config.themeMode !== 'system') return;

    media.addEventListener('change', applyTheme);
    return () => media.removeEventListener('change', applyTheme);
  }, [config.themeMode]);

  const refreshCapabilities = useCallback(async () => {
    try {
      const res = await fetch('/api/health');
      if (!res.ok) throw new Error('Health check failed');
      const data = (await res.json()) as {
        aiAvailable?: boolean;
        liveRooms?: boolean;
        liveTransport?: 'ws' | 'poll';
      };
      setAiAvailable(Boolean(data.aiAvailable));
      if (LIVE_SERVER_URL) {
        setLiveTransport('ws');
        liveTransportRef.current = 'ws';
        setLiveRoomsAvailable(true);
        return { available: true, transport: 'ws' as const };
      }
      const transport: 'ws' | 'poll' =
        data.liveTransport === 'poll' ? 'poll' : 'ws';
      const available = data.liveRooms !== false;
      setLiveTransport(transport);
      liveTransportRef.current = transport;
      setLiveRoomsAvailable(available);
      return { available, transport };
    } catch {
      setAiAvailable(false);
      const available = Boolean(LIVE_SERVER_URL);
      setLiveTransport('ws');
      liveTransportRef.current = 'ws';
      setLiveRoomsAvailable(available);
      return { available, transport: 'ws' as const };
    }
  }, []);

  useEffect(() => {
    void refreshCapabilities();
  }, [refreshCapabilities]);

  const activeCategories = useMemo(
    () =>
      resolveActiveCategories(
        config.selectedCategoryIds,
        config.customCategories
      ),
    [config.selectedCategoryIds, config.customCategories]
  );

  const resolvedNames: [string, string] = [
    config.playerNames[0].trim() || 'Player 1',
    config.playerNames[1].trim() || 'Player 2',
  ];

  // Clean up WebSocket on unmount
  useEffect(() => {
    return () => {
      wsRef.current?.close();
    };
  }, []);

  const applyLiveRoomState = useCallback(
    (nextState: LiveRoomState, clientToken?: string) => {
      if (clientToken) {
        clientTokenRef.current = clientToken;
      }
      activeRoomCodeRef.current = nextState.code;
      setLiveRoom(nextState);
      setLiveError(null);

      if (prevLivePhaseRef.current !== nextState.phase) {
        if (nextState.phase === 'PLAYING') {
          soundEngine.playRoundStart(soundEnabledRef.current);
        } else if (nextState.phase === 'REVEAL') {
          soundEngine.playReveal(soundEnabledRef.current);
        }
        prevLivePhaseRef.current = nextState.phase;
      }

      if (nextState.phase === 'LOBBY') {
        setPhase('LIVE_LOBBY');
      } else if (nextState.phase === 'PLAYING') {
        setPhase('LIVE_ROUND');
      } else if (nextState.phase === 'REVEAL') {
        setPhase('LIVE_REVEAL');
      }
    },
    []
  );

  const postPollRoomAction = useCallback(
    async (
      payload: Record<string, unknown>,
      options?: { silent?: boolean; manageConnecting?: boolean }
    ) => {
      const seq = ++liveMutationSeqRef.current;
      if (options?.manageConnecting) {
        setIsConnectingLive(true);
        setLiveError(null);
      }

      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (clientTokenRef.current) {
          headers['x-client-token'] = clientTokenRef.current;
        }

        const res = await fetch('/api/room', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            ...payload,
            roomCode: payload.roomCode ?? activeRoomCodeRef.current,
            clientToken: payload.clientToken ?? clientTokenRef.current,
          }),
        });
        const data = (await res.json()) as {
          state?: LiveRoomState;
          clientToken?: string;
          error?: string;
        };
        if (!res.ok) {
          if (!options?.silent) {
            setLiveError(data.error ?? 'Could not sync live room.');
          }
          return null;
        }
        if (data.state && seq === liveMutationSeqRef.current) {
          applyLiveRoomState(data.state, data.clientToken);
        }
        return data.state ?? null;
      } catch {
        if (!options?.silent) {
          setLiveError('Could not connect to live game server.');
        }
        return null;
      } finally {
        if (options?.manageConnecting) {
          setIsConnectingLive(false);
        }
      }
    },
    [applyLiveRoomState]
  );

  const connectWebSocket = useCallback(
    (onOpenSend: (ws: WebSocket) => void) => {
      wsRef.current?.close();
      setIsConnectingLive(true);
      setLiveError(null);

      const ws = new WebSocket(buildLiveWebSocketUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        setIsConnectingLive(false);
        onOpenSend(ws);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type: string;
            state?: LiveRoomState;
            clientToken?: string;
            message?: string;
          };

          if (msg.type === 'room:error') {
            setLiveError(msg.message ?? 'Connection error.');
            setIsConnectingLive(false);
            return;
          }

          if (msg.type === 'room:state' && msg.state) {
            applyLiveRoomState(msg.state, msg.clientToken);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onerror = () => {
        setIsConnectingLive(false);
        setLiveError('Could not connect to live game server.');
      };

      ws.onclose = () => {
        setIsConnectingLive(false);
      };
    },
    [applyLiveRoomState]
  );

  // Poll Netlify Blobs room state while inside a poll-based live room
  useEffect(() => {
    const isLivePhase =
      phase === 'LIVE_LOBBY' ||
      phase === 'LIVE_ROUND' ||
      phase === 'LIVE_REVEAL';
    const roomCode = liveRoom?.code;
    if (!isLivePhase || liveTransport !== 'poll' || !roomCode) {
      return;
    }

    let cancelled = false;
    const pollNow = async () => {
      if (cancelled || pollInFlightRef.current || aiPollLockRef.current) return;
      const token = clientTokenRef.current;
      if (!token) return;

      const startSeq = liveMutationSeqRef.current;
      pollInFlightRef.current = true;
      try {
        const res = await fetch(
          `/api/room?code=${encodeURIComponent(roomCode)}`,
          {
            headers: { 'x-client-token': token },
          }
        );
        if (!res.ok) {
          if (res.status === 404 && !cancelled) {
            setLiveError('Room expired. Please create or join a new room.');
          }
          return;
        }
        const data = (await res.json()) as { state?: LiveRoomState };
        if (
          !cancelled &&
          data.state &&
          liveMutationSeqRef.current === startSeq &&
          activeRoomCodeRef.current === roomCode
        ) {
          applyLiveRoomState(data.state);
        }
      } catch {
        // Transient network hiccup; retry on next poll tick
      } finally {
        pollInFlightRef.current = false;
      }
    };

    const intervalMs = phase === 'LIVE_REVEAL' ? 2000 : 1400;
    const interval = window.setInterval(() => {
      void pollNow();
    }, intervalMs);

    let expireTimer: number | undefined;
    if (phase === 'LIVE_ROUND' && liveRoom?.endsAt) {
      const delay = Math.max(400, liveRoom.endsAt + 2700 - Date.now());
      expireTimer = window.setTimeout(() => {
        void pollNow();
      }, delay);
    }

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      if (expireTimer !== undefined) {
        window.clearTimeout(expireTimer);
      }
    };
  }, [applyLiveRoomState, liveRoom?.code, liveRoom?.endsAt, liveTransport, phase]);

  const sendLiveAction = useCallback(
    (payload: Record<string, unknown> & { type: string }) => {
      if (liveTransportRef.current === 'poll') {
        if (payload.type === 'score:ask_ai') {
          aiPollLockRef.current = true;
          setLiveRoom((prev) =>
            prev
              ? { ...prev, aiJudgeStatus: 'pending', aiJudgeError: null }
              : prev
          );
          void postPollRoomAction({ action: payload.type }).finally(() => {
            aiPollLockRef.current = false;
          });
          return;
        }
        void postPollRoomAction(
          { ...payload, action: payload.type },
          { silent: payload.type === 'round:progress' }
        );
        return;
      }

      wsRef.current?.send(JSON.stringify(payload));
    },
    [postPollRoomAction]
  );

  const handleCreateLiveRoom = useCallback(
    async (hostName: string) => {
      const capability =
        liveRoomsAvailable === null
          ? await refreshCapabilities()
          : {
              available: liveRoomsAvailable,
              transport: liveTransportRef.current,
            };

      if (!capability.available) {
        setLiveError(
          'Same Time (2 Devices) is unavailable on this host. Use Pass & Play or configure VITE_LIVE_SERVER_URL.'
        );
        return;
      }

      const specs = activeCategories.map((c) => ({
        id: c.id,
        title: c.title,
        cue: c.cue,
      }));
      const settings = {
        durationSec: config.durationSec,
        letterPool: config.letterPool,
        categories: specs.length > 0 ? specs : BUILTIN_CATEGORIES.slice(0, 5),
      };

      if (capability.transport === 'poll') {
        await postPollRoomAction(
          {
            action: 'room:create',
            playerName: hostName,
            settings,
          },
          { manageConnecting: true }
        );
        return;
      }

      connectWebSocket((ws) => {
        ws.send(
          JSON.stringify({
            type: 'room:create',
            playerName: hostName,
            settings,
          })
        );
      });
    },
    [
      activeCategories,
      config.durationSec,
      config.letterPool,
      connectWebSocket,
      liveRoomsAvailable,
      postPollRoomAction,
      refreshCapabilities,
    ]
  );

  const handleJoinLiveRoom = useCallback(
    async (roomCode: string, guestName: string) => {
      const capability =
        liveRoomsAvailable === null
          ? await refreshCapabilities()
          : {
              available: liveRoomsAvailable,
              transport: liveTransportRef.current,
            };

      if (!capability.available) {
        setLiveError(
          'Same Time (2 Devices) is unavailable on this host. Use Pass & Play or configure VITE_LIVE_SERVER_URL.'
        );
        return;
      }

      if (capability.transport === 'poll') {
        await postPollRoomAction(
          {
            action: 'room:join',
            roomCode,
            playerName: guestName,
            clientToken: clientTokenRef.current,
          },
          { manageConnecting: true }
        );
        return;
      }

      connectWebSocket((ws) => {
        ws.send(
          JSON.stringify({
            type: 'room:join',
            roomCode,
            playerName: guestName,
            clientToken: clientTokenRef.current,
          })
        );
      });
    },
    [
      connectWebSocket,
      liveRoomsAvailable,
      postPollRoomAction,
      refreshCapabilities,
    ]
  );

  const handleLeaveLiveRoom = useCallback(() => {
    const code = activeRoomCodeRef.current;
    const token = clientTokenRef.current;
    if (liveTransportRef.current === 'poll' && code && token) {
      liveMutationSeqRef.current += 1;
      void fetch('/api/room', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-client-token': token,
        },
        body: JSON.stringify({
          action: 'room:leave',
          roomCode: code,
          clientToken: token,
        }),
      }).catch(() => {});
    }

    wsRef.current?.close();
    wsRef.current = null;
    clientTokenRef.current = null;
    activeRoomCodeRef.current = null;
    prevLivePhaseRef.current = null;
    setLiveRoom(null);
    setLiveError(null);
    setPhase('SETUP');
  }, []);

  // Pass-and-play handlers
  const startPassAndPlayRound = useCallback(() => {
    const nextLetter = pickRandomLetter(config.letterPool, roundLetter);
    setRoundNumber((prev) => prev + 1);
    setRoundLetter(nextLetter);
    setP1Answers(createEmptyAnswers(activeCategories));
    setP2Answers(createEmptyAnswers(activeCategories));
    setP1RemainingSec(null);
    setP2RemainingSec(null);
    setOverrides({});
    setAiVerdicts({});
    setAiJudgeStatus('idle');
    setAiJudgeError(null);
    setPhase('TURN_P1');
    soundEngine.playRoundStart(config.soundEnabled);
  }, [activeCategories, config.letterPool, config.soundEnabled, roundLetter]);

  const handleCompleteP1 = useCallback(
    (answers: PlayerAnswers, remainingSec: number) => {
      setP1Answers(answers);
      setP1RemainingSec(remainingSec);
      soundEngine.playTurnLock(config.soundEnabled);
      setPhase('HANDOFF');
    },
    [config.soundEnabled]
  );

  const handleStartP2 = useCallback(() => {
    setPhase('TURN_P2');
    soundEngine.playRoundStart(config.soundEnabled);
  }, [config.soundEnabled]);

  const handleCompleteP2 = useCallback(
    (answers: PlayerAnswers, remainingSec: number) => {
      setP2Answers(answers);
      setP2RemainingSec(remainingSec);
      soundEngine.playReveal(config.soundEnabled);
      setPhase('REVEAL');
    },
    [config.soundEnabled]
  );

  const handleAskAiReferee = useCallback(async () => {
    if (phase === 'LIVE_REVEAL') {
      sendLiveAction({ type: 'score:ask_ai' });
      return;
    }
    if (aiJudgeStatus === 'pending') return;

    setAiJudgeStatus('pending');
    setAiJudgeError(null);
    try {
      const res = await fetch('/api/judge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roundLetter,
          categories: activeCategories.map((c) => ({
            id: c.id,
            title: c.title,
            cue: c.cue,
          })),
          p1Answers,
          p2Answers,
        }),
      });
      const data = (await res.json()) as {
        verdicts?: AiVerdictMap;
        error?: string;
      };
      if (!res.ok) {
        setAiJudgeStatus('error');
        setAiJudgeError(
          data.error ??
            'AI Referee unavailable. Showing standard letter & duplicate scores.'
        );
        return;
      }
      setAiVerdicts(data.verdicts ?? {});
      setAiJudgeStatus('done');
    } catch {
      setAiJudgeStatus('error');
      setAiJudgeError(
        'Could not reach AI Referee. Showing standard letter & duplicate scores.'
      );
    }
  }, [
    activeCategories,
    aiJudgeStatus,
    p1Answers,
    p2Answers,
    phase,
    roundLetter,
    sendLiveAction,
  ]);

  const handleToggleCellOverride = useCallback(
    (playerIndex: 0 | 1, categoryId: string, nextStatus: AnswerStatus) => {
      if (phase === 'LIVE_REVEAL') {
        sendLiveAction({
          type: 'score:override',
          playerIndex,
          categoryId,
          status: nextStatus,
        });
        return;
      }

      const key = makeOverrideKey(playerIndex, categoryId);
      setOverrides((prev) => ({
        ...prev,
        [key]: nextStatus,
      }));
    },
    [phase, sendLiveAction]
  );

  const handleResetOverrides = useCallback(() => {
    if (phase === 'LIVE_REVEAL') {
      sendLiveAction({ type: 'score:reset_overrides' });
      return;
    }
    setOverrides({});
  }, [phase, sendLiveAction]);

  const handleToggleSound = useCallback(() => {
    setConfig((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }));
  }, []);

  const handleThemeModeChange = useCallback((themeMode: ThemeMode) => {
    setConfig((prev) => ({ ...prev, themeMode }));
  }, []);

  const liveCategories = useMemo(
    () => (liveRoom ? specsToMetas(liveRoom.settings.categories) : []),
    [liveRoom]
  );

  const viewKey =
    phase === 'LIVE_ROUND' && liveRoom
      ? `LIVE_ROUND_${liveRoom.roundNumber}`
      : phase;

  return (
    <div className="min-h-screen bg-[var(--color-canvas)] text-[var(--color-ink)]">
      <AnimatePresence mode="wait">
        <motion.div
          key={viewKey}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        >
          {phase === 'SETUP' && (
            <SetupView
              config={config}
              initialRoomCode={initialRoomCode}
              liveRoomsAvailable={liveRoomsAvailable}
              liveError={liveError}
              isConnectingLive={isConnectingLive}
              onUpdateConfig={setConfig}
              onStartPassAndPlay={startPassAndPlayRound}
              onCreateLiveRoom={handleCreateLiveRoom}
              onJoinLiveRoom={handleJoinLiveRoom}
            />
          )}

          {phase === 'TURN_P1' && (
            <RoundView
              key="turn-p1"
              mode="pass-and-play"
              playerIndex={0}
              playerName={resolvedNames[0]}
              roundLetter={roundLetter}
              categories={activeCategories}
              durationSec={config.durationSec}
              soundEnabled={config.soundEnabled}
              themeMode={config.themeMode}
              onToggleSound={handleToggleSound}
              onChangeThemeMode={handleThemeModeChange}
              onCompleteTurn={handleCompleteP1}
            />
          )}

          {phase === 'HANDOFF' && (
            <HandoffView
              player1Name={resolvedNames[0]}
              player2Name={resolvedNames[1]}
              filledCount={countFilledCategories(p1Answers, activeCategories)}
              totalCategories={activeCategories.length}
              durationSec={config.durationSec}
              themeMode={config.themeMode}
              onChangeThemeMode={handleThemeModeChange}
              onStartPlayer2={handleStartP2}
            />
          )}

          {phase === 'TURN_P2' && (
            <RoundView
              key="turn-p2"
              mode="pass-and-play"
              playerIndex={1}
              playerName={resolvedNames[1]}
              roundLetter={roundLetter}
              categories={activeCategories}
              durationSec={config.durationSec}
              soundEnabled={config.soundEnabled}
              themeMode={config.themeMode}
              onToggleSound={handleToggleSound}
              onChangeThemeMode={handleThemeModeChange}
              onCompleteTurn={handleCompleteP2}
            />
          )}

          {phase === 'REVEAL' && (
            <ScorecardView
              mode="pass-and-play"
              roundKey={`local-${roundNumber}-${roundLetter}`}
              roundLetter={roundLetter}
              durationSec={config.durationSec}
              categories={activeCategories}
              playerNames={resolvedNames}
              p1Answers={p1Answers}
              p2Answers={p2Answers}
              p1RemainingSec={p1RemainingSec}
              p2RemainingSec={p2RemainingSec}
              overrides={overrides}
              aiVerdicts={aiVerdicts}
              aiJudgeStatus={aiJudgeStatus}
              aiJudgeError={aiJudgeError}
              aiAvailable={aiAvailable}
              soundEnabled={config.soundEnabled}
              themeMode={config.themeMode}
              onChangeThemeMode={handleThemeModeChange}
              onAskAiReferee={handleAskAiReferee}
              onToggleCellOverride={handleToggleCellOverride}
              onResetOverrides={handleResetOverrides}
              onPlayAgain={startPassAndPlayRound}
              onBackToSetup={() => setPhase('SETUP')}
            />
          )}

          {phase === 'LIVE_LOBBY' && liveRoom && (
            <LiveLobbyView
              room={liveRoom}
              errorMessage={liveError}
              themeMode={config.themeMode}
              onChangeThemeMode={handleThemeModeChange}
              onStartRound={() => sendLiveAction({ type: 'round:start' })}
              onLeaveRoom={handleLeaveLiveRoom}
            />
          )}

          {phase === 'LIVE_ROUND' && liveRoom && (
            <RoundView
              key={`live-round-${liveRoom.roundNumber}`}
              mode="live"
              playerIndex={liveRoom.youAre}
              playerName={
                liveRoom.players[liveRoom.youAre]?.name ??
                `Player ${liveRoom.youAre + 1}`
              }
              opponentName={
                liveRoom.players[liveRoom.youAre === 0 ? 1 : 0]?.name ??
                'Opponent'
              }
              opponentLockedIn={Boolean(
                liveRoom.players[liveRoom.youAre === 0 ? 1 : 0]?.lockedIn
              )}
              opponentFilledCount={
                liveRoom.players[liveRoom.youAre === 0 ? 1 : 0]?.filledCount ?? 0
              }
              isLockedInWaiting={Boolean(
                liveRoom.players[liveRoom.youAre]?.lockedIn
              )}
              roundLetter={liveRoom.roundLetter}
              categories={liveCategories}
              durationSec={liveRoom.settings.durationSec}
              endsAt={liveRoom.endsAt}
              soundEnabled={config.soundEnabled}
              themeMode={config.themeMode}
              onToggleSound={handleToggleSound}
              onChangeThemeMode={handleThemeModeChange}
              onProgress={(filledCount) =>
                sendLiveAction({ type: 'round:progress', filledCount })
              }
              onCompleteTurn={(answers) => {
                soundEngine.playTurnLock(config.soundEnabled);
                sendLiveAction({ type: 'round:submit', answers });
              }}
            />
          )}

          {phase === 'LIVE_REVEAL' && liveRoom && (
            <ScorecardView
              mode="live"
              isHost={liveRoom.youAre === 0}
              roomCode={liveRoom.code}
              roundKey={`live-${liveRoom.code}-${liveRoom.roundNumber}`}
              roundLetter={liveRoom.roundLetter}
              durationSec={liveRoom.settings.durationSec}
              categories={liveCategories}
              playerNames={[
                liveRoom.players[0].name,
                liveRoom.players[1]?.name ?? 'Player 2',
              ]}
              p1Answers={liveRoom.players[0].answers ?? {}}
              p2Answers={liveRoom.players[1]?.answers ?? {}}
              p1RemainingSec={liveRoom.players[0].remainingSec ?? null}
              p2RemainingSec={liveRoom.players[1]?.remainingSec ?? null}
              overrides={liveRoom.overrides}
              aiVerdicts={liveRoom.aiVerdicts}
              aiJudgeStatus={liveRoom.aiJudgeStatus}
              aiJudgeError={liveRoom.aiJudgeError}
              aiAvailable={aiAvailable}
              soundEnabled={config.soundEnabled}
              themeMode={config.themeMode}
              onChangeThemeMode={handleThemeModeChange}
              onAskAiReferee={handleAskAiReferee}
              onToggleCellOverride={handleToggleCellOverride}
              onResetOverrides={handleResetOverrides}
              onPlayAgain={() => sendLiveAction({ type: 'round:start' })}
              onBackToSetup={handleLeaveLiveRoom}
            />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
