export default function LoadingSpinner({
  theme = 'light',
  size = 48,
  label = 'Loading…',
  className = '',
}) {
  const src =
    theme === 'dark' ? '/animations/loading-dark.svg' : '/animations/loading.svg';

  return (
    <div
      className={`inline-flex flex-col items-center justify-center gap-2.5 ${className}`}
      role="status"
      aria-live="polite"
    >
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        className="select-none pointer-events-none"
        style={{ width: size, height: size }}
      />
      {label ? (
        <span className="text-xs font-medium text-[var(--latuq-ink-muted)]">{label}</span>
      ) : null}
    </div>
  );
}
