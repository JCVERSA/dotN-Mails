/*
 * From Uiverse.io by kennyotsu - https://uiverse.io/kennyotsu/fresh-lizard-20
 * MIT License, Copyright (c) kennyotsu (kotsu)
 */

interface AnimatedTextLoaderProps {
  prefix?: string;
  words?: readonly string[];
  className?: string;
}

const DEFAULT_WORDS = [
  'Loading emails',
  'Syncing accounts',
  'Fetching messages',
  'Updating inbox',
];

export function AnimatedTextLoader({
  prefix = 'Status:',
  words = DEFAULT_WORDS,
  className = '',
}: AnimatedTextLoaderProps) {
  const safeWords = words.length > 0 ? words : DEFAULT_WORDS;
  const loopedWords = [...safeWords.slice(0, 4), safeWords[0]];

  return (
    <div
      role="status"
      aria-live="polite"
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-surface-container/75 font-body text-label-md select-none ${className}`}
    >
      {prefix && (
        <span className="text-on-surface-variant whitespace-nowrap">{prefix}</span>
      )}
      <div
        className="relative h-5 overflow-hidden [mask-image:linear-gradient(to_bottom,transparent,black_18%,black_82%,transparent)]"
        aria-hidden="true"
      >
        <div className="dvm-word-track flex flex-col">
          {loopedWords.map((word, idx) => (
            <span
              key={`${word}-${idx}`}
              className="h-5 leading-5 font-medium text-primary whitespace-nowrap"
            >
              {word}
            </span>
          ))}
        </div>
      </div>
      <span className="sr-only">{safeWords[0]}</span>
    </div>
  );
}
