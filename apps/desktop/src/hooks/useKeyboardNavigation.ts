import { useEffect } from 'react';
import type { Account, ApprovalRequestPayload, ShortcutOverridesMap } from '@multigravity/shared';
import { matchesShortcutAction } from '../lib/shortcuts';
import type { ActiveScreen } from '../store/appStore';

export interface ShortcutKeyEventLike {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  target?: EventTarget | { tagName?: string; isContentEditable?: boolean } | null;
  preventDefault: () => void;
}

export function isEditableElement(target: ShortcutKeyEventLike['target']): boolean {
  if (!target || typeof target !== 'object') return false;
  const tag =
    'tagName' in target && typeof target.tagName === 'string' ? target.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return 'isContentEditable' in target && target.isContentEditable === true;
}

export interface KeyboardNavigationOptions {
  accounts: Account[];
  activeAccountId: string | null;
  activeTaskId: string | null;
  activeScreen: ActiveScreen;
  shortcutsOpen?: boolean;
  modalOpen?: boolean;
  shortcutOverrides?: ShortcutOverridesMap;
  pendingApprovals: ApprovalRequestPayload[];
  onSelectAccount: (accountId: string) => void;
  onNavigate: (screen: ActiveScreen) => void;
  onNewConversation?: () => void;
  onOpenSettings?: () => void;
  onGoBack?: () => void;
  onGoForward?: () => void;
  onOpenDiff?: (taskId: string) => void;
  onToggleShortcutsHelp?: () => void;
  onCloseShortcutsHelp?: () => void;
  onCloseModals?: () => void;
  onRespondToApproval?: (approvalId: string, approved: boolean) => void;
}

export function handleGlobalShortcut(
  event: ShortcutKeyEventLike,
  options: KeyboardNavigationOptions
): boolean {
  const {
    accounts,
    activeAccountId,
    activeTaskId,
    activeScreen,
    shortcutsOpen = false,
    modalOpen = false,
    shortcutOverrides,
    pendingApprovals,
    onSelectAccount,
    onNavigate,
    onNewConversation,
    onOpenSettings,
    onGoBack,
    onGoForward,
    onOpenDiff,
    onToggleShortcutsHelp,
    onCloseShortcutsHelp,
    onCloseModals,
    onRespondToApproval,
  } = options;
  const mod = Boolean(event.metaKey || event.ctrlKey);
  const anyOverlayOpen = shortcutsOpen || modalOpen;

  if (matchesShortcutAction('toggle_shortcuts_help', event, shortcutOverrides)) {
    if (onToggleShortcutsHelp) {
      event.preventDefault();
      onToggleShortcutsHelp();
      return true;
    }
    return false;
  }

  if (event.key === 'Escape') {
    if (anyOverlayOpen) {
      if (shortcutsOpen && onCloseShortcutsHelp) {
        event.preventDefault();
        onCloseShortcutsHelp();
        return true;
      }
      if (onCloseModals) {
        event.preventDefault();
        onCloseModals();
        return true;
      }
    }
    if (
      activeScreen === 'diff' ||
      activeScreen === 'editor' ||
      (activeScreen !== 'task' && activeAccountId)
    ) {
      event.preventDefault();
      onNavigate('task');
      return true;
    }
    return false;
  }

  if (anyOverlayOpen) {
    return false;
  }

  if (mod && !event.altKey && !event.shiftKey && /^[1-6]$/.test(event.key)) {
    const index = Number(event.key) - 1;
    const targetAccount = accounts[index];
    if (targetAccount) {
      event.preventDefault();
      onSelectAccount(targetAccount.id);
      onNavigate('task');
      return true;
    }
    return false;
  }

  if (matchesShortcutAction('new_conversation', event, shortcutOverrides)) {
    if (onNewConversation) {
      event.preventDefault();
      onNewConversation();
      return true;
    }
    return false;
  }

  if (matchesShortcutAction('go_back', event, shortcutOverrides)) {
    if (onGoBack) {
      event.preventDefault();
      onGoBack();
      return true;
    }
    return false;
  }

  if (matchesShortcutAction('go_forward', event, shortcutOverrides)) {
    if (onGoForward) {
      event.preventDefault();
      onGoForward();
      return true;
    }
    return false;
  }

  if (matchesShortcutAction('open_history', event, shortcutOverrides)) {
    event.preventDefault();
    onNavigate('history');
    return true;
  }

  if (mod && event.shiftKey && event.key.toLowerCase() === 't') {
    event.preventDefault();
    onNavigate('scheduled');
    return true;
  }

  if (matchesShortcutAction('open_overview', event, shortcutOverrides)) {
    event.preventDefault();
    onNavigate('overview');
    return true;
  }

  if (matchesShortcutAction('open_settings', event, shortcutOverrides)) {
    event.preventDefault();
    if (onOpenSettings) {
      onOpenSettings();
    } else {
      onNavigate('accounts');
    }
    return true;
  }

  if (matchesShortcutAction('review_diff', event, shortcutOverrides)) {
    if (activeScreen === 'task' && activeTaskId && onOpenDiff) {
      event.preventDefault();
      onOpenDiff(activeTaskId);
      return true;
    }
    return false;
  }

  if (
    !mod &&
    !event.altKey &&
    !event.shiftKey &&
    !isEditableElement(event.target) &&
    pendingApprovals.length > 0 &&
    onRespondToApproval
  ) {
    const lower = event.key.toLowerCase();
    if (lower === 'y' || lower === 'n') {
      const first = pendingApprovals[0];
      if (first) {
        event.preventDefault();
        onRespondToApproval(first.id, lower === 'y');
        return true;
      }
    }
  }

  return false;
}

/**
 * Registers global keyboard shortcuts for account switching, screen navigation,
 * and quick approval responses outside text inputs.
 */
export function useKeyboardNavigation(options: KeyboardNavigationOptions): void {
  const {
    accounts,
    activeAccountId,
    activeTaskId,
    activeScreen,
    shortcutsOpen,
    modalOpen,
    shortcutOverrides,
    pendingApprovals,
    onSelectAccount,
    onNavigate,
    onNewConversation,
    onOpenSettings,
    onGoBack,
    onGoForward,
    onOpenDiff,
    onToggleShortcutsHelp,
    onCloseShortcutsHelp,
    onCloseModals,
    onRespondToApproval,
  } = options;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      handleGlobalShortcut(event, {
        accounts,
        activeAccountId,
        activeTaskId,
        activeScreen,
        shortcutsOpen,
        modalOpen,
        shortcutOverrides,
        pendingApprovals,
        onSelectAccount,
        onNavigate,
        onNewConversation,
        onOpenSettings,
        onGoBack,
        onGoForward,
        onOpenDiff,
        onToggleShortcutsHelp,
        onCloseShortcutsHelp,
        onCloseModals,
        onRespondToApproval,
      });
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    accounts,
    activeAccountId,
    activeTaskId,
    activeScreen,
    shortcutsOpen,
    modalOpen,
    shortcutOverrides,
    pendingApprovals,
    onSelectAccount,
    onNavigate,
    onNewConversation,
    onOpenSettings,
    onGoBack,
    onGoForward,
    onOpenDiff,
    onToggleShortcutsHelp,
    onCloseShortcutsHelp,
    onCloseModals,
    onRespondToApproval,
  ]);
}
