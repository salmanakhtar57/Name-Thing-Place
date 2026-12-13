import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Plus,
  RotateCcw,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  CategorySpec,
  GameConfig,
  LetterPoolMode,
  PlayMode,
  TimerPreset,
} from '../types/game';
import {
  BUILTIN_CATEGORIES,
  DEFAULT_CATEGORY_IDS,
  resolveActiveCategories,
} from '../utils/scoring';
import { LetterTile } from './LetterTile';
import { ThemeToggle } from './ThemeToggle';

interface SetupViewProps {
  config: GameConfig;
  initialRoomCode?: string;
  liveRoomsAvailable?: boolean | null;
  liveError?: string | null;
  isConnectingLive?: boolean;
  onUpdateConfig: (next: GameConfig) => void;
  onStartPassAndPlay: () => void;
  onCreateLiveRoom: (hostName: string) => void;
  onJoinLiveRoom: (roomCode: string, guestName: string) => void;
}

const TIMER_OPTIONS: TimerPreset[] = [45, 60, 90];
const SPECIMEN_LETTERS = ['K', 'S', 'M', 'T', 'A'];

export function SetupView({
  config,
  initialRoomCode = '',
  liveRoomsAvailable = null,
  liveError = null,
  isConnectingLive = false,
  onUpdateConfig,
  onStartPassAndPlay,
  onCreateLiveRoom,
  onJoinLiveRoom,
}: SetupViewProps) {
  const liveRoomsDisabled = liveRoomsAvailable === false;
  const [customInput, setCustomInput] = useState('');
  const [joinCode, setJoinCode] = useState(initialRoomCode);
  const [liveTab, setLiveTab] = useState<'create' | 'join'>(
    initialRoomCode ? 'join' : 'create'
  );
  const [guestName, setGuestName] = useState(
    config.playerNames[1] === 'Player 2' ? '' : config.playerNames[1]
  );
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [specimenIdx, setSpecimenIdx] = useState(0);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const interval = window.setInterval(() => {
      setSpecimenIdx((prev) => (prev + 1) % SPECIMEN_LETTERS.length);
    }, 2800);
    return () => window.clearInterval(interval);
  }, []);

  const allCategories: CategorySpec[] = [
    ...BUILTIN_CATEGORIES,
    ...config.customCategories,
  ];

  const activeCategories = resolveActiveCategories(
    config.selectedCategoryIds,
    config.customCategories
  );

  const handleNameChange = (index: 0 | 1, value: string) => {
    const nextNames: [string, string] = [...config.playerNames] as [
      string,
      string,
    ];
    nextNames[index] = value;
    onUpdateConfig({ ...config, playerNames: nextNames });
  };

  const handlePlayModeChange = (playMode: PlayMode) => {
    onUpdateConfig({ ...config, playMode });
  };

  const handleTimerChange = (durationSec: TimerPreset) => {
    onUpdateConfig({ ...config, durationSec });
  };

  const handlePoolChange = (letterPool: LetterPoolMode) => {
    onUpdateConfig({ ...config, letterPool });
  };

  const toggleCategory = (id: string) => {
    const isSelected = config.selectedCategoryIds.includes(id);
    if (isSelected) {
      if (config.selectedCategoryIds.length <= 1) return;
      onUpdateConfig({
        ...config,
        selectedCategoryIds: config.selectedCategoryIds.filter((c) => c !== id),
      });
    } else {
      if (config.selectedCategoryIds.length >= 10) return;
      onUpdateConfig({
        ...config,
        selectedCategoryIds: [...config.selectedCategoryIds, id],
      });
    }
  };

  const handleAddCustomCategory = () => {
    const cleaned = customInput.trim().slice(0, 28);
    if (!cleaned) return;

    const existing = allCategories.find(
      (c) => c.title.toLowerCase() === cleaned.toLowerCase()
    );
    if (existing) {
      if (
        !config.selectedCategoryIds.includes(existing.id) &&
        config.selectedCategoryIds.length < 10
      ) {
        onUpdateConfig({
          ...config,
          selectedCategoryIds: [...config.selectedCategoryIds, existing.id],
        });
      }
      setCustomInput('');
      return;
    }

    const id = `custom_${cleaned.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now().toString(36)}`;
    const spec: CategorySpec = {
      id,
      title: cleaned,
      cue: `Any fitting ${cleaned.toLowerCase()}`,
    };

    const nextSelected =
      config.selectedCategoryIds.length < 10
        ? [...config.selectedCategoryIds, id]
        : config.selectedCategoryIds;

    onUpdateConfig({
      ...config,
      customCategories: [...config.customCategories, spec],
      selectedCategoryIds: nextSelected,
    });
    setCustomInput('');
  };

  const handleResetCategories = () => {
    onUpdateConfig({
      ...config,
      selectedCategoryIds: [...DEFAULT_CATEGORY_IDS],
    });
  };

  const isDefaultSelection =
    config.selectedCategoryIds.length === DEFAULT_CATEGORY_IDS.length &&
    DEFAULT_CATEGORY_IDS.every((id) => config.selectedCategoryIds.includes(id));

  const handleSubmitPassAndPlay = (e: React.FormEvent) => {
    e.preventDefault();
    onStartPassAndPlay();
  };

  const handleSubmitLiveAction = (e: React.FormEvent) => {
    e.preventDefault();
    if (liveTab === 'create') {
      onCreateLiveRoom(config.playerNames[0].trim() || 'Player 1');
    } else {
      onJoinLiveRoom(
        joinCode.trim().toUpperCase(),
        guestName.trim() || 'Player 2'
      );
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-between px-5 sm:px-8 py-6 sm:py-8 max-w-5xl mx-auto">
      {/* Minimal Header */}
      <header className="flex items-center justify-between gap-4 pb-5 border-b border-[var(--color-hairline)]">
        <span className="font-[family-name:var(--font-display)] font-semibold text-base sm:text-lg tracking-tight text-[var(--color-ink)] whitespace-nowrap truncate">
          Name, Place, Animal, Thing &amp; Tech
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <ThemeToggle
            themeMode={config.themeMode}
            onChange={(themeMode) => onUpdateConfig({ ...config, themeMode })}
          />
          <button
            type="button"
            onClick={() =>
              onUpdateConfig({ ...config, soundEnabled: !config.soundEnabled })
            }
            className="inline-flex items-center gap-2 px-2.5 sm:px-3 py-2 rounded-lg text-sm text-[var(--color-slate-ink)] hover:text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-sage)]"
            aria-label={
              config.soundEnabled ? 'Mute sound effects' : 'Enable sound effects'
            }
          >
            {config.soundEnabled ? (
              <Volume2 className="w-4 h-4" aria-hidden="true" />
            ) : (
              <VolumeX className="w-4 h-4" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">
              {config.soundEnabled ? 'Sound On' : 'Muted'}
            </span>
          </button>
        </div>
      </header>

      {/* Main Editorial Hero + Unified Setup Sheet */}
      <main className="py-8 sm:py-10 my-auto">
        <div className="max-w-3xl mx-auto space-y-8">
          {/* Editorial Hero with Signature Letter Tile */}
          <div className="flex items-center justify-between gap-8">
            <div className="space-y-3 min-w-0">
              <p className="text-sm text-[var(--color-slate-ink)]">
                Two players · Same letter · Race the clock
              </p>
              <h1 className="font-[family-name:var(--font-display)] font-bold text-3xl sm:text-5xl tracking-[-0.025em] text-[var(--color-ink)] leading-[1.08] text-balance">
                Think fast. Write first. Don&apos;t match.
              </h1>
            </div>

            <div className="hidden sm:flex shrink-0">
              <LetterTile letter={SPECIMEN_LETTERS[specimenIdx]} size="md" />
            </div>
          </div>

          {/* Single Unified Architectural Setup Sheet */}
          <div className="bg-[var(--color-surface)] border border-[var(--color-hairline)] rounded-2xl shadow-[var(--shadow-sheet)] overflow-hidden">
            {/* Mode Tab Bar */}
            <div className="grid grid-cols-2 border-b border-[var(--color-hairline)] bg-[var(--color-surface-muted)]/35">
              <button
                type="button"
                onClick={() => handlePlayModeChange('pass-and-play')}
                className={`relative px-5 py-4 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-sage)] ${
                  config.playMode === 'pass-and-play'
                    ? 'text-[var(--color-ink)] bg-[var(--color-surface)]'
                    : 'text-[var(--color-slate-ink)] hover:text-[var(--color-ink)]'
                }`}
              >
                <div className="text-sm font-semibold">
                  Pass &amp; Play · 1 Device
                </div>
                <div className="text-xs text-[var(--color-slate-soft)] mt-0.5 hidden sm:block">
                  Take turns with privacy shield
                </div>
                {config.playMode === 'pass-and-play' && (
                  <motion.div
                    layoutId="setup-mode-bar"
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute bottom-0 left-0 right-0 h-[2px] bg-[var(--color-sage)]"
                  />
                )}
              </button>

              <button
                type="button"
                onClick={() => handlePlayModeChange('live-room')}
                className={`relative px-5 py-4 text-left border-l border-[var(--color-hairline)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-sage)] ${
                  config.playMode === 'live-room'
                    ? 'text-[var(--color-ink)] bg-[var(--color-surface)]'
                    : 'text-[var(--color-slate-ink)] hover:text-[var(--color-ink)]'
                }`}
              >
                <div className="text-sm font-semibold flex items-center gap-2">
                  <Users
                    className="w-4 h-4 text-[var(--color-sage-text)] shrink-0"
                    aria-hidden="true"
                  />
                  <span>Same Time · 2 Devices</span>
                </div>
                <div className="text-xs text-[var(--color-slate-soft)] mt-0.5 hidden sm:block">
                  Share a code and race live
                </div>
                {config.playMode === 'live-room' && (
                  <motion.div
                    layoutId="setup-mode-bar"
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute bottom-0 left-0 right-0 h-[2px] bg-[var(--color-sage)]"
                  />
                )}
              </button>
            </div>

            {/* Live Room Create vs Join Bar */}
            {config.playMode === 'live-room' && (
              <div className="px-6 pt-5 pb-1 space-y-4">
                {liveRoomsDisabled && (
                  <div className="p-4 rounded-xl border border-[var(--color-hairline)] bg-[var(--color-canvas)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <p className="text-sm font-medium text-[var(--color-ink)]">
                        Live 2-device rooms aren&apos;t available on static hosting
                      </p>
                      <p className="text-xs text-[var(--color-slate-ink)] leading-relaxed">
                        Pass &amp; Play (1 Device) and Ask AI Referee work here
                        right away. Live rooms require a persistent WebSocket
                        server or{' '}
                        <code className="font-[family-name:var(--font-mono)] text-[11px] bg-[var(--color-surface-muted)] px-1 py-0.5 rounded">
                          VITE_LIVE_SERVER_URL
                        </code>
                        .
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handlePlayModeChange('pass-and-play')}
                      className="inline-flex items-center justify-center px-3.5 py-2 rounded-lg bg-[var(--color-sage)] hover:bg-[var(--color-sage-hover)] text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                    >
                      Use Pass &amp; Play
                    </button>
                  </div>
                )}

                <div className="inline-flex p-1 bg-[var(--color-surface-muted)] rounded-lg gap-1">
                  <button
                    type="button"
                    onClick={() => setLiveTab('create')}
                    className={`px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                      liveTab === 'create'
                        ? 'bg-[var(--color-surface)] text-[var(--color-ink)] border border-[var(--color-hairline)]'
                        : 'text-[var(--color-slate-ink)] hover:text-[var(--color-ink)] border border-transparent'
                    }`}
                  >
                    Create Room
                  </button>
                  <button
                    type="button"
                    onClick={() => setLiveTab('join')}
                    className={`px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                      liveTab === 'join'
                        ? 'bg-[var(--color-surface)] text-[var(--color-ink)] border border-[var(--color-hairline)]'
                        : 'text-[var(--color-slate-ink)] hover:text-[var(--color-ink)] border border-transparent'
                    }`}
                  >
                    Join with Code
                  </button>
                </div>
              </div>
            )}

            {/* Join Room Flow */}
            {config.playMode === 'live-room' && liveTab === 'join' ? (
              <form onSubmit={handleSubmitLiveAction} className="p-6 space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div className="border-b border-[var(--color-hairline)] focus-within:border-[var(--color-sage)] pb-2 transition-colors">
                    <label
                      htmlFor="live-guest-name"
                      className="block text-xs font-medium text-[var(--color-slate-soft)] mb-1.5"
                    >
                      Your name
                    </label>
                    <input
                      id="live-guest-name"
                      type="text"
                      maxLength={24}
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder="Player 2"
                      className="w-full bg-transparent text-lg font-medium text-[var(--color-ink)] placeholder:text-[var(--color-slate-soft)]/70 focus:outline-none"
                    />
                  </div>

                  <div className="border-b border-[var(--color-hairline)] focus-within:border-[var(--color-sage)] pb-2 transition-colors">
                    <label
                      htmlFor="live-room-code"
                      className="block text-xs font-medium text-[var(--color-slate-soft)] mb-1.5"
                    >
                      4-letter room code
                    </label>
                    <input
                      id="live-room-code"
                      type="text"
                      maxLength={6}
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                      placeholder="K7M2"
                      className="w-full bg-transparent font-[family-name:var(--font-mono)] uppercase tracking-widest text-lg font-semibold text-[var(--color-ink)] placeholder:text-[var(--color-slate-soft)]/70 placeholder:tracking-normal placeholder:normal-case focus:outline-none"
                    />
                  </div>
                </div>

                {liveError && (
                  <p className="text-sm text-[var(--color-clay)]">{liveError}</p>
                )}

                <div className="pt-2 flex items-center justify-between gap-4">
                  <span className="text-xs text-[var(--color-slate-soft)]">
                    Ask the host for their 4-letter code
                  </span>
                  <button
                    type="submit"
                    disabled={
                      liveRoomsDisabled ||
                      isConnectingLive ||
                      joinCode.trim().length < 4
                    }
                    className="inline-flex items-center justify-center gap-2.5 min-h-[46px] px-7 py-2.5 rounded-xl bg-[var(--color-sage)] hover:bg-[var(--color-sage-hover)] disabled:opacity-50 text-white font-medium text-base transition-all shadow-[0_6px_16px_-6px_rgba(88,116,99,0.5)] hover:-translate-y-[1px] cursor-pointer"
                  >
                    <span>{isConnectingLive ? 'Joining...' : 'Join Room'}</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </form>
            ) : (
              /* Pass & Play OR Live Host Form */
              <form
                onSubmit={
                  config.playMode === 'pass-and-play'
                    ? handleSubmitPassAndPlay
                    : handleSubmitLiveAction
                }
                className="divide-y divide-[var(--color-hairline)]"
              >
                {/* Row 1: Player Names */}
                <div className="p-6">
                  {config.playMode === 'pass-and-play' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                      <div className="border-b border-[var(--color-hairline)] focus-within:border-[var(--color-sage)] pb-2 transition-colors">
                        <label
                          htmlFor="player-1-name"
                          className="flex items-center gap-2 text-xs font-medium text-[var(--color-slate-soft)] mb-1.5"
                        >
                          <span className="font-[family-name:var(--font-mono)]">
                            01
                          </span>
                          <span>Player 1</span>
                        </label>
                        <input
                          id="player-1-name"
                          type="text"
                          maxLength={24}
                          value={config.playerNames[0]}
                          onChange={(e) => handleNameChange(0, e.target.value)}
                          placeholder="Player 1"
                          className="w-full bg-transparent text-lg font-medium text-[var(--color-ink)] placeholder:text-[var(--color-slate-soft)]/70 focus:outline-none"
                        />
                      </div>

                      <div className="border-b border-[var(--color-hairline)] focus-within:border-[var(--color-sage)] pb-2 transition-colors">
                        <label
                          htmlFor="player-2-name"
                          className="flex items-center gap-2 text-xs font-medium text-[var(--color-slate-soft)] mb-1.5"
                        >
                          <span className="font-[family-name:var(--font-mono)]">
                            02
                          </span>
                          <span>Player 2</span>
                        </label>
                        <input
                          id="player-2-name"
                          type="text"
                          maxLength={24}
                          value={config.playerNames[1]}
                          onChange={(e) => handleNameChange(1, e.target.value)}
                          placeholder="Player 2"
                          className="w-full bg-transparent text-lg font-medium text-[var(--color-ink)] placeholder:text-[var(--color-slate-soft)]/70 focus:outline-none"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="border-b border-[var(--color-hairline)] focus-within:border-[var(--color-sage)] pb-2 transition-colors max-w-sm">
                      <label
                        htmlFor="live-host-name"
                        className="block text-xs font-medium text-[var(--color-slate-soft)] mb-1.5"
                      >
                        Your name (Host)
                      </label>
                      <input
                        id="live-host-name"
                        type="text"
                        maxLength={24}
                        value={config.playerNames[0]}
                        onChange={(e) => handleNameChange(0, e.target.value)}
                        placeholder="Player 1"
                        className="w-full bg-transparent text-lg font-medium text-[var(--color-ink)] placeholder:text-[var(--color-slate-soft)]/70 focus:outline-none"
                      />
                    </div>
                  )}
                </div>

                {/* Row 2: Simple Categories Summary with Expandable Picker */}
                <div className="px-6 py-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <span className="block text-xs font-medium text-[var(--color-slate-soft)] mb-1">
                        Categories ({activeCategories.length})
                      </span>
                      <p className="text-sm font-medium text-[var(--color-ink)] leading-relaxed">
                        {activeCategories.map((c) => c.title).join(' · ')}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setCategoriesOpen((prev) => !prev)}
                      aria-expanded={categoriesOpen}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--color-hairline)] hover:border-[var(--color-hairline-strong)] bg-[var(--color-canvas)] text-xs font-medium text-[var(--color-ink)] transition-colors cursor-pointer shrink-0"
                    >
                      <span>{categoriesOpen ? 'Done' : 'Customize'}</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform duration-150 ${
                          categoriesOpen ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                  </div>

                  {categoriesOpen && (
                    <div className="pt-3 border-t border-[var(--color-hairline)] space-y-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs text-[var(--color-slate-soft)]">
                          Select 1 to 10 categories
                        </span>
                        {!isDefaultSelection && (
                          <button
                            type="button"
                            onClick={handleResetCategories}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-sage-text)] hover:underline cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" aria-hidden="true" />
                            <span>Reset Default 5</span>
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {allCategories.map((cat) => {
                          const selected = config.selectedCategoryIds.includes(
                            cat.id
                          );
                          return (
                            <button
                              key={cat.id}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => toggleCategory(cat.id)}
                              className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg border text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-sage)] ${
                                selected
                                  ? 'bg-[var(--color-sage-tint)] border-[var(--color-sage-border)] text-[var(--color-ink)]'
                                  : 'bg-[var(--color-canvas)] border-[var(--color-hairline)] text-[var(--color-slate-ink)] hover:border-[var(--color-hairline-strong)] hover:text-[var(--color-ink)]'
                              }`}
                            >
                              {selected && (
                                <Check
                                  className="w-3.5 h-3.5 text-[var(--color-sage-text)] shrink-0"
                                  aria-hidden="true"
                                />
                              )}
                              <span>{cat.title}</span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          maxLength={28}
                          value={customInput}
                          onChange={(e) => setCustomInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddCustomCategory();
                            }
                          }}
                          placeholder="Add custom category (e.g. Anime, Car Brands)..."
                          className="flex-1 bg-[var(--color-canvas)] border border-[var(--color-hairline)] focus:border-[var(--color-sage)] rounded-lg px-3.5 py-2 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-slate-soft)] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={handleAddCustomCategory}
                          disabled={
                            !customInput.trim() ||
                            config.selectedCategoryIds.length >= 10
                          }
                          className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-lg border border-[var(--color-hairline)] bg-[var(--color-surface)] hover:border-[var(--color-hairline-strong)] disabled:opacity-50 text-sm font-medium text-[var(--color-ink)] transition-colors cursor-pointer shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Add</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Row 3: Timer & Letter Pool */}
                <div className="px-6 py-4 grid grid-cols-1 sm:grid-cols-2 gap-5 items-center">
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-xs font-medium text-[var(--color-slate-ink)] whitespace-nowrap">
                      Turn timer
                    </span>
                    <div
                      className="grid grid-cols-3 gap-1 p-1 bg-[var(--color-surface-muted)] rounded-lg"
                      role="group"
                      aria-label="Turn timer duration"
                    >
                      {TIMER_OPTIONS.map((seconds) => {
                        const active = config.durationSec === seconds;
                        return (
                          <button
                            key={seconds}
                            type="button"
                            onClick={() => handleTimerChange(seconds)}
                            className={`min-h-[34px] px-3 py-1 rounded-md text-xs sm:text-sm font-medium tabular-nums transition-colors cursor-pointer ${
                              active
                                ? 'bg-[var(--color-surface)] text-[var(--color-ink)] border border-[var(--color-hairline)]'
                                : 'text-[var(--color-slate-ink)] hover:text-[var(--color-ink)] border border-transparent'
                            }`}
                          >
                            {seconds}s
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <span className="text-xs font-medium text-[var(--color-slate-ink)] whitespace-nowrap">
                      Letters
                    </span>
                    <div
                      className="grid grid-cols-2 gap-1 p-1 bg-[var(--color-surface-muted)] rounded-lg"
                      role="group"
                      aria-label="Letter pool mode"
                    >
                      <button
                        type="button"
                        onClick={() => handlePoolChange('standard')}
                        className={`min-h-[34px] px-3 py-1 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          config.letterPool === 'standard'
                            ? 'bg-[var(--color-surface)] text-[var(--color-ink)] border border-[var(--color-hairline)]'
                            : 'text-[var(--color-slate-ink)] hover:text-[var(--color-ink)] border border-transparent'
                        }`}
                      >
                        Standard
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePoolChange('all')}
                        className={`min-h-[34px] px-3 py-1 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          config.letterPool === 'all'
                            ? 'bg-[var(--color-surface)] text-[var(--color-ink)] border border-[var(--color-hairline)]'
                            : 'text-[var(--color-slate-ink)] hover:text-[var(--color-ink)] border border-transparent'
                        }`}
                      >
                        Full A–Z
                      </button>
                    </div>
                  </div>
                </div>

                {/* Row 4: Action Footer inside Sheet */}
                <div className="px-6 py-5 bg-[var(--color-surface-muted)]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    {liveError && config.playMode === 'live-room' ? (
                      <p className="text-sm text-[var(--color-clay)]">
                        {liveError}
                      </p>
                    ) : (
                      <p className="text-xs text-[var(--color-slate-soft)]">
                        Unique answer +10 · Same-Brain match +5 · Letter revealed
                        at start
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={
                      config.playMode === 'live-room' &&
                      (liveRoomsDisabled || isConnectingLive)
                    }
                    className="group inline-flex items-center justify-center gap-2.5 min-h-[46px] px-7 py-2.5 rounded-xl bg-[var(--color-sage)] hover:bg-[var(--color-sage-hover)] disabled:opacity-60 text-white font-medium text-base transition-all shadow-[0_6px_16px_-6px_rgba(88,116,99,0.55)] hover:-translate-y-[1px] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[var(--color-sage)]"
                  >
                    <span>
                      {config.playMode === 'pass-and-play'
                        ? 'Start Round'
                        : isConnectingLive
                          ? 'Creating Room...'
                          : 'Create Live Room'}
                    </span>
                    <ArrowRight
                      className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </main>

      {/* Quiet Footer */}
      <footer className="pt-4 border-t border-[var(--color-hairline)] flex flex-wrap items-center justify-between gap-4 text-xs text-[var(--color-slate-soft)]">
        <span>Players decide answers on reveal, with optional AI Referee</span>
        <span>Standard excludes Q, X, and Z</span>
      </footer>
    </div>
  );
}
