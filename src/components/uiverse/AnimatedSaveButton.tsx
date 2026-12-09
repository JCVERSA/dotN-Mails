/*
 * From Uiverse.io by ilkhoeri - https://uiverse.io/ilkhoeri/chilly-sloth-36
 * MIT License, Copyright (c) ilkhoeri (ilkhoeri)
 */

interface AnimatedSaveButtonProps {
  onClick: () => void;
  isSaving?: boolean;
  isSaved?: boolean;
  disabled?: boolean;
  label?: string;
  savingLabel?: string;
  savedLabel?: string;
  className?: string;
}

export function AnimatedSaveButton({
  onClick,
  isSaving = false,
  isSaved = false,
  disabled = false,
  label = 'Save changes',
  savingLabel = 'Saving...',
  savedLabel = 'Saved',
  className = '',
}: AnimatedSaveButtonProps) {
  const isDisabled = disabled || isSaving;

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={isDisabled}
      aria-live="polite"
      className={`group inline-flex items-center justify-center gap-2 min-h-[40px] px-5 py-2 rounded-md font-body text-label-lg transition-all duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary cursor-pointer whitespace-nowrap disabled:opacity-65 disabled:cursor-not-allowed ${
        isSaved
          ? 'bg-success-container/80 text-on-success-container'
          : 'bg-primary-container text-on-primary-container hover:bg-primary hover:text-on-primary shadow-sm shadow-shadow/25'
      } ${className}`}
    >
      <svg
        width="17"
        height="17"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="shrink-0 transition-transform duration-200 group-hover:scale-110 motion-reduce:transition-none"
      >
        {isSaved ? (
          <path
            d="M5 13l4 4L19 7"
            className="dvm-save-check dvm-save-check-active"
          />
        ) : (
          <>
            <path
              d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"
              className="transition-all duration-200 group-hover:fill-current/15"
            />
            <path
              d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"
              className="transition-transform duration-200 group-hover:-translate-y-0.5"
            />
            <path
              d="M7 3v4a1 1 0 0 0 1 1h7"
              className="transition-opacity duration-200 group-hover:opacity-80"
            />
          </>
        )}
      </svg>
      <span>{isSaving ? savingLabel : isSaved ? savedLabel : label}</span>
    </button>
  );
}
