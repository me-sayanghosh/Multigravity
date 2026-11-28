import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  KEYBOARD_SHORTCUTS,
  ShortcutHelpModal,
  getNextTrapIndex,
  restoreFocusTarget,
} from './ShortcutHelpModal';

describe('ShortcutHelpModal & Focus Trap (Step 073)', () => {
  it('renders nothing when closed and renders full shortcut cheatsheet dialog when open', () => {
    expect(renderToStaticMarkup(<ShortcutHelpModal open={false} onClose={() => {}} />)).toBe('');

    const html = renderToStaticMarkup(<ShortcutHelpModal open={true} onClose={() => {}} />);
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('Keyboard Shortcuts');
    for (const row of KEYBOARD_SHORTCUTS) {
      expect(html).toContain(row.description.replace(/&/g, '&amp;'));
    }
  });

  it('computes circular Tab/Shift+Tab focus trap indices and restores focus on close', () => {
    expect(getNextTrapIndex(0, 2, false)).toBe(1);
    expect(getNextTrapIndex(1, 2, false)).toBe(0);
    expect(getNextTrapIndex(0, 2, true)).toBe(1);
    expect(getNextTrapIndex(-1, 2, false)).toBe(0);
    expect(getNextTrapIndex(-1, 2, true)).toBe(1);

    const focusSpy = vi.fn();
    expect(restoreFocusTarget({ focus: focusSpy })).toBe(true);
    expect(focusSpy).toHaveBeenCalledTimes(1);
    expect(restoreFocusTarget(null)).toBe(false);
  });
});
