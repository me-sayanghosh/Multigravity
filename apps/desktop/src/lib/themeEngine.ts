import {
  DEFAULT_APPEARANCE_SETTINGS,
  type AppearanceSettings,
  type ThemePaletteSettings,
} from '@multigravity/shared';

export function resolveEffectiveThemeMode(
  theme: AppearanceSettings['theme'],
  prefersDark = true
): 'light' | 'dark' {
  if (theme === 'light' || theme === 'dark') return theme;
  return prefersDark ? 'dark' : 'light';
}

export function resolveFontFamilyCss(fontName: string): string {
  const trimmed = fontName.trim();
  if (trimmed === 'JetBrains Mono') {
    return `'JetBrains Mono', 'SF Mono', ui-monospace, SFMono-Regular, Menlo, monospace`;
  }
  if (trimmed === 'Google Sans') {
    return `'Google Sans', 'Inter', -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, sans-serif`;
  }
  if (trimmed === 'SF Pro Text') {
    return `'SF Pro Text', -apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', sans-serif`;
  }
  if (trimmed === 'System UI') {
    return `system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`;
  }
  return `'${trimmed.replace(/['"\\]/g, '')}', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif`;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const match = hex.trim().match(/^#([0-9A-Fa-f]{6})$/);
  if (!match) return null;
  const n = parseInt(match[1]!, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function adjustChannel(c: number, delta: number): number {
  return Math.max(0, Math.min(255, Math.round(c + delta)));
}

function deriveSurfaceHex(hex: string, delta: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  const r = adjustChannel(rgb.r, delta).toString(16).padStart(2, '0');
  const g = adjustChannel(rgb.g, delta).toString(16).padStart(2, '0');
  const b = adjustChannel(rgb.b, delta).toString(16).padStart(2, '0');
  return `#${r}${g}${b}`.toUpperCase();
}

export function computeThemeCssVariables(
  appearance: AppearanceSettings,
  resolvedMode: 'light' | 'dark'
): Record<string, string> {
  const palette: ThemePaletteSettings =
    resolvedMode === 'light' ? appearance.lightTheme : appearance.darkTheme;
  const isStrong = appearance.contrast === 'strong';
  const fontSize = Math.max(11, Math.min(20, Math.round(appearance.fontSize)));

  const surfaceDelta = resolvedMode === 'light' ? -8 : 13;
  const elevatedDelta = resolvedMode === 'light' ? -13 : 21;
  const userMsgDelta = resolvedMode === 'light' ? -12 : 18;
  const codeDelta = resolvedMode === 'light' ? -10 : 8;

  const subtleAlpha = isStrong ? (resolvedMode === 'light' ? 0.2 : 0.2) : 0.08;
  const strongAlpha = isStrong
    ? resolvedMode === 'light'
      ? 0.34
      : 0.34
    : resolvedMode === 'light'
      ? 0.16
      : 0.14;
  const rgbFg = hexToRgb(palette.foreground);
  const fgTuple = rgbFg
    ? `${rgbFg.r}, ${rgbFg.g}, ${rgbFg.b}`
    : resolvedMode === 'light'
      ? '10, 10, 12'
      : '255, 255, 255';

  return {
    '--bg-app': palette.background,
    '--bg-rail': deriveSurfaceHex(palette.background, resolvedMode === 'light' ? -6 : 14),
    '--bg-surface': deriveSurfaceHex(palette.background, surfaceDelta),
    '--bg-elevated': deriveSurfaceHex(palette.background, elevatedDelta),
    '--bg-composer': deriveSurfaceHex(palette.background, surfaceDelta),
    '--bg-user-msg': deriveSurfaceHex(palette.background, userMsgDelta),
    '--bg-code': deriveSurfaceHex(palette.background, codeDelta),
    '--text-primary': palette.foreground,
    '--accent': palette.accent,
    '--send-active-bg': palette.accent,
    '--focus-ring': `0 0 0 2px ${palette.background}, 0 0 0 4px ${palette.accent}`,
    '--border-subtle': `rgba(${fgTuple}, ${subtleAlpha})`,
    '--border-strong': `rgba(${fgTuple}, ${strongAlpha})`,
    '--font-sans': resolveFontFamilyCss(appearance.font),
    '--mg-font-size': `${fontSize}px`,
  };
}

export function applyAppearanceSettings(
  appearanceInput?: AppearanceSettings | null,
  rootElement: HTMLElement | null = typeof document !== 'undefined'
    ? document.documentElement
    : null
): 'light' | 'dark' {
  const appearance = appearanceInput ?? DEFAULT_APPEARANCE_SETTINGS;
  const prefersDark =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : true;
  const resolvedMode = resolveEffectiveThemeMode(appearance.theme, prefersDark);

  if (rootElement) {
    rootElement.setAttribute('data-theme', resolvedMode);
    rootElement.setAttribute('data-contrast', appearance.contrast);
    if (appearance.seasonalTouches) {
      rootElement.setAttribute('data-seasonal', 'true');
    } else {
      rootElement.removeAttribute('data-seasonal');
    }
    const vars = computeThemeCssVariables(appearance, resolvedMode);
    for (const [key, value] of Object.entries(vars)) {
      rootElement.style.setProperty(key, value);
    }
    rootElement.style.fontSize = `${Math.max(11, Math.min(20, Math.round(appearance.fontSize)))}px`;
  }

  return resolvedMode;
}
