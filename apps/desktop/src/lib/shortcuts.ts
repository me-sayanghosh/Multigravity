import type { ShortcutOverridesMap } from '@multigravity/shared';
import type { ShortcutKeyEventLike } from '../hooks/useKeyboardNavigation';

export type ShortcutCategoryId = 'navigation' | 'automations' | 'conversations' | 'workspace';

export interface ShortcutDefinition {
  id: string;
  label: string;
  category: ShortcutCategoryId;
  defaultBindings: string[];
  allowAdd?: boolean;
}

export const SHORTCUT_CATEGORIES: Array<{ id: ShortcutCategoryId; title: string }> = [
  { id: 'navigation', title: 'Navigation' },
  { id: 'automations', title: 'Automations' },
  { id: 'conversations', title: 'Conversations & Tabs' },
  { id: 'workspace', title: 'Workspace & Settings' },
];

export const DEFAULT_SHORTCUT_DEFINITIONS: readonly ShortcutDefinition[] = [
  {
    id: 'open_conversation_picker',
    label: 'Open Conversation Picker',
    category: 'navigation',
    defaultBindings: ['⌘ + K'],
  },
  {
    id: 'open_file_search',
    label: 'Open File Search',
    category: 'navigation',
    defaultBindings: ['⌘ + P'],
  },
  {
    id: 'open_command_palette',
    label: 'Open Command Palette',
    category: 'navigation',
    defaultBindings: ['⇧ + ⌘ + P'],
  },
  {
    id: 'new_conversation',
    label: 'New Conversation',
    category: 'navigation',
    defaultBindings: ['⌘ + N', '⇧ + ⌘ + O', '⇧ + ⌘ + L'],
  },
  {
    id: 'close_tab',
    label: 'Close Tab',
    category: 'navigation',
    defaultBindings: ['⌘ + W'],
  },
  {
    id: 'go_back',
    label: 'Go Back',
    category: 'navigation',
    defaultBindings: ['⌘ + [', '⌥ + ←'],
  },
  {
    id: 'go_forward',
    label: 'Go Forward',
    category: 'navigation',
    defaultBindings: ['⌘ + ]', '⌥ + →'],
  },
  {
    id: 'run_automation',
    label: 'Automations',
    category: 'automations',
    defaultBindings: [],
    allowAdd: true,
  },
  {
    id: 'new_tab',
    label: 'New Tab',
    category: 'conversations',
    defaultBindings: ['⌘ + T'],
  },
  {
    id: 'reopen_closed_tab',
    label: 'Reopen Closed Tab',
    category: 'conversations',
    defaultBindings: ['⇧ + ⌘ + T'],
  },
  {
    id: 'prev_conversation',
    label: 'Select Previous Conversation',
    category: 'conversations',
    defaultBindings: ['⌥ + ↑'],
  },
  {
    id: 'next_conversation',
    label: 'Select Next Conversation',
    category: 'conversations',
    defaultBindings: ['⌥ + ↓'],
  },
  {
    id: 'move_conversation_up',
    label: 'Move Conversation Up',
    category: 'conversations',
    defaultBindings: ['⌥ + ⇧ + ↑'],
  },
  {
    id: 'move_conversation_down',
    label: 'Move Conversation Down',
    category: 'conversations',
    defaultBindings: ['⌥ + ⇧ + ↓'],
  },
  {
    id: 'prev_side_panel_tab',
    label: 'Previous Side Panel Tab',
    category: 'conversations',
    defaultBindings: ['^ + ⇧ + ⇥', '⇧ + ⌘ + ,'],
  },
  {
    id: 'next_side_panel_tab',
    label: 'Next Side Panel Tab',
    category: 'conversations',
    defaultBindings: ['^ + ⇥', '⇧ + ⌘ + .'],
  },
  {
    id: 'open_settings',
    label: 'Open Settings',
    category: 'workspace',
    defaultBindings: ['⌘ + ,'],
  },
  {
    id: 'open_history',
    label: 'Open Conversation History',
    category: 'workspace',
    defaultBindings: ['⇧ + ⌘ + Y'],
  },
  {
    id: 'open_overview',
    label: 'Open Overview',
    category: 'workspace',
    defaultBindings: ['⇧ + ⌘ + O'],
  },
  {
    id: 'review_diff',
    label: 'Review Active Task Diff',
    category: 'workspace',
    defaultBindings: ['⌘ + D'],
  },
  {
    id: 'toggle_shortcuts_help',
    label: 'Keyboard Shortcuts Help',
    category: 'workspace',
    defaultBindings: ['⌘ + /'],
  },
];

export function resolveBindingsForShortcut(
  id: string,
  overrides?: ShortcutOverridesMap | null
): string[] {
  if (overrides && Object.prototype.hasOwnProperty.call(overrides, id)) {
    return [...(overrides[id] ?? [])];
  }
  const def = DEFAULT_SHORTCUT_DEFINITIONS.find((item) => item.id === id);
  return def ? [...def.defaultBindings] : [];
}

function normalizeDisplayKey(rawKey: string): string | null {
  if (!rawKey) return null;
  if (
    rawKey === 'Meta' ||
    rawKey === 'Control' ||
    rawKey === 'Alt' ||
    rawKey === 'Shift' ||
    rawKey === 'OS'
  ) {
    return null;
  }
  if (rawKey === 'ArrowUp') return '↑';
  if (rawKey === 'ArrowDown') return '↓';
  if (rawKey === 'ArrowLeft') return '←';
  if (rawKey === 'ArrowRight') return '→';
  if (rawKey === 'Tab') return '⇥';
  if (rawKey === 'Escape') return 'Esc';
  if (rawKey === ' ') return 'Space';
  return rawKey.length === 1 ? rawKey.toUpperCase() : rawKey;
}

export function formatShortcutFromEvent(event: {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
}): string | null {
  const key = normalizeDisplayKey(event.key);
  if (!key) return null;
  const parts: string[] = [];
  if (event.ctrlKey && !event.metaKey) parts.push('^');
  if (event.altKey) parts.push('⌥');
  if (event.shiftKey) parts.push('⇧');
  if (event.metaKey) parts.push('⌘');
  parts.push(key);
  return parts.join(' + ');
}

export function matchesBinding(
  event: Pick<ShortcutKeyEventLike, 'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>,
  binding: string
): boolean {
  const tokens = binding
    .split('+')
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.length === 0) return false;

  const expectMod = tokens.some(
    (t) => t === '⌘' || t.toLowerCase() === 'cmd' || t.toLowerCase() === 'ctrl'
  );
  const expectCtrlOnly = tokens.some((t) => t === '^');
  const expectAlt = tokens.some((t) => t === '⌥' || t.toLowerCase() === 'alt');
  const expectShift = tokens.some((t) => t === '⇧' || t.toLowerCase() === 'shift');
  const keyToken = tokens[tokens.length - 1]!;

  const modPressed = Boolean(event.metaKey || event.ctrlKey);
  if (expectMod && !modPressed) return false;
  if (!expectMod && expectCtrlOnly && !event.ctrlKey) return false;
  if (!expectMod && !expectCtrlOnly && modPressed) return false;
  if (expectAlt !== Boolean(event.altKey)) return false;
  if (expectShift !== Boolean(event.shiftKey)) return false;

  const pressedKey = normalizeDisplayKey(event.key);
  if (!pressedKey) return false;
  return pressedKey.toUpperCase() === keyToken.toUpperCase();
}

export function matchesShortcutAction(
  id: string,
  event: Pick<ShortcutKeyEventLike, 'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>,
  overrides?: ShortcutOverridesMap | null
): boolean {
  const bindings = resolveBindingsForShortcut(id, overrides);
  return bindings.some((b) => matchesBinding(event, b));
}
