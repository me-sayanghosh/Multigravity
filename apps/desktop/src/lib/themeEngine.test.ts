import { describe, expect, it } from 'vitest';
import { DEFAULT_APPEARANCE_SETTINGS } from '@multigravity/shared';
import {
  applyAppearanceSettings,
  computeThemeCssVariables,
  resolveEffectiveThemeMode,
  resolveFontFamilyCss,
} from './themeEngine';

describe('themeEngine', () => {
  it('resolves system/light/dark modes and font stacks', () => {
    expect(resolveEffectiveThemeMode('system', true)).toBe('dark');
    expect(resolveEffectiveThemeMode('system', false)).toBe('light');
    expect(resolveEffectiveThemeMode('light', true)).toBe('light');
    expect(resolveEffectiveThemeMode('dark', false)).toBe('dark');

    expect(resolveFontFamilyCss('JetBrains Mono')).toContain('JetBrains Mono');
    expect(resolveFontFamilyCss('Google Sans')).toContain('Google Sans');
  });

  it('computes custom colors, contrast borders, and applies CSS attributes/variables', () => {
    const vars = computeThemeCssVariables(
      {
        ...DEFAULT_APPEARANCE_SETTINGS,
        contrast: 'strong',
        fontSize: 15,
        lightTheme: {
          preset: 'Custom',
          background: '#FAF8F5',
          foreground: '#18181B',
          accent: '#2F75C3',
        },
      },
      'light'
    );
    expect(vars['--bg-app']).toBe('#FAF8F5');
    expect(vars['--text-primary']).toBe('#18181B');
    expect(vars['--accent']).toBe('#2F75C3');
    expect(vars['--border-strong']).toContain('0.34');
    expect(vars['--mg-font-size']).toBe('15px');

    const attrs: Record<string, string> = {};
    const styleProps: Record<string, string> = {};
    const fakeRoot = {
      setAttribute: (k: string, v: string) => {
        attrs[k] = v;
      },
      removeAttribute: (k: string) => {
        delete attrs[k];
      },
      style: {
        fontSize: '',
        setProperty: (k: string, v: string) => {
          styleProps[k] = v;
        },
      },
    } as unknown as HTMLElement;

    const mode = applyAppearanceSettings(
      {
        ...DEFAULT_APPEARANCE_SETTINGS,
        theme: 'dark',
        contrast: 'strong',
        seasonalTouches: true,
        fontSize: 16,
      },
      fakeRoot
    );
    expect(mode).toBe('dark');
    expect(attrs['data-theme']).toBe('dark');
    expect(attrs['data-contrast']).toBe('strong');
    expect(attrs['data-seasonal']).toBe('true');
    expect(fakeRoot.style.fontSize).toBe('16px');
    expect(styleProps['--bg-app']).toBe('#070708');
  });
});
