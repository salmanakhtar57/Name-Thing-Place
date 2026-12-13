import { Monitor, Moon, Sun } from 'lucide-react';
import type { ThemeMode } from '../types/game';

interface ThemeToggleProps {
  themeMode: ThemeMode;
  onChange: (mode: ThemeMode) => void;
}

const OPTIONS: Array<{
  value: ThemeMode;
  label: string;
  Icon: typeof Monitor;
}> = [
  { value: 'system', label: 'System theme', Icon: Monitor },
  { value: 'light', label: 'Light theme', Icon: Sun },
  { value: 'dark', label: 'Dark theme', Icon: Moon },
];

export function ThemeToggle({ themeMode, onChange }: ThemeToggleProps) {
  return (
    <div
      className="inline-flex items-center p-0.5 rounded-lg bg-[var(--color-surface-muted)] border border-[var(--color-hairline)] gap-0.5 shrink-0"
      role="group"
      aria-label="Theme preference"
    >
      {OPTIONS.map(({ value, label, Icon }) => {
        const active = themeMode === value;
        return (
          <button
            key={value}
            type="button"
            onClick={() => onChange(value)}
            aria-pressed={active}
            aria-label={label}
            title={label}
            className={`w-7 h-7 rounded-md inline-flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-sage)] ${
              active
                ? 'bg-[var(--color-surface)] text-[var(--color-ink)] shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                : 'text-[var(--color-slate-soft)] hover:text-[var(--color-ink)]'
            }`}
          >
            <Icon className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}
