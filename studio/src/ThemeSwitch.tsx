import { useEffect, useState } from 'react';

const THEMES = {
  system: { title: 'Same as the system', icon: 'M2 3h12v8H2zM6 14h4M8 11v3' },
  light: {
    title: 'Light',
    icon: 'M8 5a3 3 0 1 0 0 6 3 3 0 1 0 0-6zM8 1v1.5M8 13.5V15M1 8h1.5M13.5 8H15M3 3l1 1M12 12l1 1M13 3l-1 1M4 12l-1 1',
  },
  dark: { title: 'Dark', icon: 'M13.5 9.5A6 6 0 1 1 6.5 2.5a5 5 0 0 0 7 7z' },
};
type Theme = keyof typeof THEMES;
const NAMES = Object.keys(THEMES) as Theme[];
const KEY = 'agora.studio.theme';

/** What was chosen last time. Storage can be switched off, which is not worth an error. */
function remembered(): Theme {
  try {
    return NAMES.find((theme) => theme === localStorage.getItem(KEY)) ?? 'system';
  } catch {
    return 'system';
  }
}

export function ThemeSwitch() {
  const [theme, setTheme] = useState(remembered);

  useEffect(() => {
    if (theme === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(KEY, theme);
    } catch {
      // It still applies to this page.
    }
  }, [theme]);

  return (
    <div className="studio-theme" role="radiogroup" aria-label="Theme">
      {NAMES.map((each) => (
        <label key={each} title={THEMES[each].title}>
          <input
            type="radio"
            name="studio-theme"
            className="studio-hidden"
            aria-label={THEMES[each].title}
            checked={each === theme}
            onChange={() => setTheme(each)}
          />
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d={THEMES[each].icon} />
          </svg>
        </label>
      ))}
    </div>
  );
}
