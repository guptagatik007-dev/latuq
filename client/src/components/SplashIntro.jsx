import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'latuq-splash-seen';

export default function SplashIntro({ theme = 'light' }) {
  const [visible, setVisible] = useState(() => {
    try {
      return sessionStorage.getItem(STORAGE_KEY) !== '1';
    } catch {
      return false;
    }
  });
  const [fading, setFading] = useState(false);

  const dismiss = useCallback(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, '1');
    } catch {
      // Ignore storage errors in restricted contexts
    }
    setFading(true);
    setTimeout(() => setVisible(false), 320);
  }, []);

  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(dismiss, 2200);
    return () => clearTimeout(timer);
  }, [visible, dismiss]);

  if (!visible) return null;

  const src =
    theme === 'dark'
      ? '/animations/logo-intro-dark.svg'
      : '/animations/logo-intro.svg';

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={dismiss}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') dismiss();
      }}
      aria-label="Skip Latuq intro animation"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center cursor-pointer transition-opacity duration-300 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        backgroundColor: theme === 'dark' ? '#1F1F1F' : '#F6F4EF',
      }}
    >
      <img
        src={src}
        alt="Latuq"
        className="w-44 h-44 sm:w-52 sm:h-52 object-contain select-none"
      />
      <span className="mt-4 text-xs tracking-wide text-[var(--latuq-ink-muted)] opacity-75">
        Tap anywhere to skip
      </span>
    </div>
  );
}
