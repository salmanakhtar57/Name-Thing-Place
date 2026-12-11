import { AnimatePresence, motion } from 'motion/react';

interface LetterTileProps {
  letter: string;
  size?: 'sm' | 'md' | 'hero';
  label?: string;
}

export function LetterTile({
  letter,
  size = 'md',
  label,
}: LetterTileProps) {
  const sizeClasses =
    size === 'hero'
      ? 'w-28 h-28 sm:w-36 sm:h-36 rounded-3xl'
      : size === 'md'
        ? 'w-20 h-20 sm:w-24 sm:h-24 rounded-2xl'
        : 'w-16 h-16 sm:w-20 sm:h-20 rounded-xl';

  const insetClasses =
    size === 'hero'
      ? 'inset-2 rounded-[18px]'
      : size === 'md'
        ? 'inset-1.5 rounded-xl'
        : 'inset-1.5 rounded-lg';

  const textClasses =
    size === 'hero'
      ? 'text-[clamp(4rem,9vw,6.25rem)]'
      : size === 'md'
        ? 'text-4xl sm:text-5xl'
        : 'text-3xl sm:text-4xl';

  return (
    <div className="inline-flex flex-col items-center gap-2">
      <div
        className={`relative bg-[var(--color-surface)] border border-[var(--color-sage-border)] shadow-[var(--shadow-tile)] flex items-center justify-center overflow-hidden select-none ${sizeClasses}`}
      >
        {/* Subtle inner architectural hairline frame */}
        <div
          aria-hidden="true"
          className={`absolute border border-[var(--color-sage-border)]/65 bg-[var(--color-sage-tint)]/55 pointer-events-none ${insetClasses}`}
        />

        {/* Delicate corner registration accents */}
        <span
          aria-hidden="true"
          className="absolute top-2.5 left-2.5 w-1.5 h-1.5 border-t border-l border-[var(--color-sage)]/55"
        />
        <span
          aria-hidden="true"
          className="absolute top-2.5 right-2.5 w-1.5 h-1.5 border-t border-r border-[var(--color-sage)]/55"
        />
        <span
          aria-hidden="true"
          className="absolute bottom-2.5 left-2.5 w-1.5 h-1.5 border-b border-l border-[var(--color-sage)]/55"
        />
        <span
          aria-hidden="true"
          className="absolute bottom-2.5 right-2.5 w-1.5 h-1.5 border-b border-r border-[var(--color-sage)]/55"
        />

        <AnimatePresence mode="wait">
          <motion.span
            key={letter}
            initial={{ opacity: 0, y: 4, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.96 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className={`relative z-10 font-[family-name:var(--font-display)] font-extrabold leading-none tracking-tight text-[var(--color-ink)] ${textClasses}`}
          >
            {letter}
          </motion.span>
        </AnimatePresence>
      </div>

      {label && (
        <span className="text-xs font-medium text-[var(--color-slate-soft)]">
          {label}
        </span>
      )}
    </div>
  );
}
