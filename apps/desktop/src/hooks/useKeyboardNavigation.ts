import { useEffect } from 'react';
import type { Account, ApprovalRequestPayload } from '@multigravity/shared';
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
  pendingApprovals: ApprovalRequestPayload[];
  onSelectAccount: (accountId: string) => void;
  onNavigate: (screen: ActiveScreen) => void;
  onNewConversation?: () => void;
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
    pendingApprovals,
    onSelectAccount,
    onNavigate,
    onNewConversation,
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

  if (mod && !event.altKey && (event.key === '/' || event.key === '?')) {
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

  if (mod && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'n') {
    if (onNewConversation) {
      event.preventDefault();
      onNewConversation();
      return true;
    }
    return false;
  }

  if (event.altKey && !mod && !event.shiftKey && event.key === 'ArrowLeft') {
    if (onGoBack) {
      event.preventDefault();
      onGoBack();
      return true;
    }
    return false;
  }

  if (event.altKey && !mod && !event.shiftKey && event.key === 'ArrowRight') {
    if (onGoForward) {
      event.preventDefault();
      onGoForward();
      return true;
    }
    return false;
  }

  if (mod && event.shiftKey && event.key.toLowerCase() === 'h') {
    event.preventDefault();
    onNavigate('home');
    return true;
  }

  if (mod && event.shiftKey && event.key.toLowerCase() === 'y') {
    event.preventDefault();
    onNavigate('history');
    return true;
  }

  if (mod && event.shiftKey && event.key.toLowerCase() === 't') {
    event.preventDefault();
    onNavigate('scheduled');
    return true;
  }

  if (mod && event.shiftKey && event.key.toLowerCase() === 'o') {
    event.preventDefault();
    onNavigate('overview');
    return true;
  }

  if (mod && !event.shiftKey && event.key === ',') {
    event.preventDefault();
    onNavigate('accounts');
    return true;
  }

  if (mod && !event.shiftKey && event.key.toLowerCase() === 'd') {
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
    pendingApprovals,
    onSelectAccount,
    onNavigate,
    onNewConversation,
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
        pendingApprovals,
        onSelectAccount,
        onNavigate,
        onNewConversation,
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
    pendingApprovals,
    onSelectAccount,
    onNavigate,
    onNewConversation,
    onGoBack,
    onGoForward,
    onOpenDiff,
    onToggleShortcutsHelp,
    onCloseShortcutsHelp,
    onCloseModals,
    onRespondToApproval,
  ]);
}
