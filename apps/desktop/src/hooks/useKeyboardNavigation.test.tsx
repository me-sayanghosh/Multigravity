import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { Account, ApprovalRequestPayload, Task } from '@multigravity/shared';
import { AccountRail, computeRailFocusIndex } from '../components/AccountRail';
import { handleGlobalShortcut } from './useKeyboardNavigation';

const makeAccount = (id: string, label: string): Account => ({
  id,
  label,
  profileFolder: `/tmp/${id}`,
  status: 'idle',
  createdAt: 1,
  updatedAt: 1,
});

describe('useKeyboardNavigation & AccountRail keyboard navigation', () => {
  const accounts = [makeAccount('acc-1', 'Work'), makeAccount('acc-2', 'Personal')];

  it('handles Cmd+1..2 account switch, Cmd+Shift+O, Cmd+, Cmd+D, and Escape', () => {
    const onSelectAccount = vi.fn();
    const onNavigate = vi.fn();
    const onOpenDiff = vi.fn();
    const onRespondToApproval = vi.fn();

    const preventDefault = vi.fn();

    expect(
      handleGlobalShortcut(
        { key: '2', metaKey: true, preventDefault },
        {
          accounts,
          activeAccountId: 'acc-1',
          activeTaskId: 't1',
          activeScreen: 'task',
          pendingApprovals: [],
          onSelectAccount,
          onNavigate,
          onOpenDiff,
          onRespondToApproval,
        }
      )
    ).toBe(true);
    expect(onSelectAccount).toHaveBeenCalledWith('acc-2');
    expect(onNavigate).toHaveBeenCalledWith('task');

    handleGlobalShortcut(
      { key: 'O', metaKey: true, shiftKey: true, preventDefault },
      {
        accounts,
        activeAccountId: 'acc-1',
        activeTaskId: 't1',
        activeScreen: 'task',
        pendingApprovals: [],
        onSelectAccount,
        onNavigate,
        onOpenDiff,
        onRespondToApproval,
      }
    );
    expect(onNavigate).toHaveBeenCalledWith('overview');

    handleGlobalShortcut(
      { key: ',', metaKey: true, preventDefault },
      {
        accounts,
        activeAccountId: 'acc-1',
        activeTaskId: 't1',
        activeScreen: 'task',
        pendingApprovals: [],
        onSelectAccount,
        onNavigate,
        onOpenDiff,
        onRespondToApproval,
      }
    );
    expect(onNavigate).toHaveBeenCalledWith('accounts');

    handleGlobalShortcut(
      { key: 'd', metaKey: true, preventDefault },
      {
        accounts,
        activeAccountId: 'acc-1',
        activeTaskId: 't1',
        activeScreen: 'task',
        pendingApprovals: [],
        onSelectAccount,
        onNavigate,
        onOpenDiff,
        onRespondToApproval,
      }
    );
    expect(onOpenDiff).toHaveBeenCalledWith('t1');

    handleGlobalShortcut(
      { key: 'Escape', preventDefault },
      {
        accounts,
        activeAccountId: 'acc-1',
        activeTaskId: 't1',
        activeScreen: 'diff',
        pendingApprovals: [],
        onSelectAccount,
        onNavigate,
        onOpenDiff,
        onRespondToApproval,
      }
    );
    expect(onNavigate).toHaveBeenLastCalledWith('task');

    const onToggleShortcutsHelp = vi.fn();
    expect(
      handleGlobalShortcut(
        { key: '/', metaKey: true, preventDefault },
        {
          accounts,
          activeAccountId: 'acc-1',
          activeTaskId: 't1',
          activeScreen: 'task',
          pendingApprovals: [],
          onSelectAccount,
          onNavigate,
          onToggleShortcutsHelp,
        }
      )
    ).toBe(true);
    expect(onToggleShortcutsHelp).toHaveBeenCalledTimes(1);
  });

  it('triggers y/n approval shortcuts only outside editable elements', () => {
    const onRespondToApproval = vi.fn();
    const preventDefault = vi.fn();
    const approval: ApprovalRequestPayload = {
      id: 'apr-1',
      accountId: 'acc-1',
      taskId: 't1',
      title: 'Run destructive command',
      kind: 'execute',
      riskLevel: 'high',
      commandOrPath: 'rm -rf dist',
      createdAt: 1,
    };

    const options = {
      accounts,
      activeAccountId: 'acc-1',
      activeTaskId: 't1',
      activeScreen: 'task' as const,
      pendingApprovals: [approval],
      onSelectAccount: vi.fn(),
      onNavigate: vi.fn(),
      onRespondToApproval,
    };

    expect(
      handleGlobalShortcut({ key: 'y', target: { tagName: 'TEXTAREA' }, preventDefault }, options)
    ).toBe(false);
    expect(onRespondToApproval).not.toHaveBeenCalled();

    expect(
      handleGlobalShortcut({ key: 'y', target: { tagName: 'BODY' }, preventDefault }, options)
    ).toBe(true);
    expect(onRespondToApproval).toHaveBeenCalledWith('apr-1', true);

    expect(
      handleGlobalShortcut({ key: 'n', target: { tagName: 'BODY' }, preventDefault }, options)
    ).toBe(true);
    expect(onRespondToApproval).toHaveBeenCalledWith('apr-1', false);
  });

  it('supports ArrowDown, ArrowUp, Home, End rail index computation and focusable rail markup', () => {
    expect(computeRailFocusIndex('ArrowDown', 0, 3)).toBe(1);
    expect(computeRailFocusIndex('ArrowDown', 2, 3)).toBe(0);
    expect(computeRailFocusIndex('ArrowUp', 0, 3)).toBe(2);
    expect(computeRailFocusIndex('Home', 2, 3)).toBe(0);
    expect(computeRailFocusIndex('End', 0, 3)).toBe(2);

    const tasksByAccount: Record<string, Task[]> = {
      'acc-1': [
        {
          id: 't1',
          accountId: 'acc-1',
          title: 'Task 1',
          model: 'gemini-4-hydrogen',
          effort: 'medium',
          state: 'running',
          conversationId: null,
          createdAt: 1,
          finishedAt: null,
        },
      ],
      'acc-2': [],
    };
    const html = renderToStaticMarkup(
      <AccountRail
        defaultGroupBy="account"
        accounts={accounts}
        tasksByAccount={tasksByAccount}
        activeAccountId="acc-1"
        activeScreen="task"
        onSelectAccount={() => {}}
        onNavigate={() => {}}
      />
    );
    expect(html).toContain('aria-label="Accounts"');
    expect(html).toContain('⌘1');
    expect(html).toContain('⌘2');
  });

  it('blocks background shortcuts when a modal dialog is open and lets Escape close modals', () => {
    const onRespondToApproval = vi.fn();
    const onCloseModals = vi.fn();
    const onNavigate = vi.fn();
    const preventDefault = vi.fn();
    const approval: ApprovalRequestPayload = {
      id: 'apr-modal-1',
      accountId: 'acc-1',
      taskId: 't1',
      title: 'Delete file',
      kind: 'delete',
      riskLevel: 'high',
      commandOrPath: 'rm -rf tmp',
      createdAt: 1,
    };

    const blocked = handleGlobalShortcut(
      { key: 'y', target: { tagName: 'BODY' }, preventDefault },
      {
        accounts,
        activeAccountId: 'acc-1',
        activeTaskId: 't1',
        activeScreen: 'task',
        modalOpen: true,
        pendingApprovals: [approval],
        onSelectAccount: vi.fn(),
        onNavigate,
        onCloseModals,
        onRespondToApproval,
      }
    );
    expect(blocked).toBe(false);
    expect(onRespondToApproval).not.toHaveBeenCalled();

    const escaped = handleGlobalShortcut(
      { key: 'Escape', preventDefault },
      {
        accounts,
        activeAccountId: 'acc-1',
        activeTaskId: 't1',
        activeScreen: 'accounts',
        modalOpen: true,
        pendingApprovals: [],
        onSelectAccount: vi.fn(),
        onNavigate,
        onCloseModals,
      }
    );
    expect(escaped).toBe(true);
    expect(onCloseModals).toHaveBeenCalledTimes(1);
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('triggers New Conversation and Back/Forward history shortcuts', () => {
    const onNewConversation = vi.fn();
    const onGoBack = vi.fn();
    const onGoForward = vi.fn();
    const preventDefault = vi.fn();

    expect(
      handleGlobalShortcut(
        { key: 'n', metaKey: true, preventDefault },
        {
          accounts,
          activeAccountId: 'acc-1',
          activeTaskId: 't1',
          activeScreen: 'history',
          pendingApprovals: [],
          onSelectAccount: vi.fn(),
          onNavigate: vi.fn(),
          onNewConversation,
        }
      )
    ).toBe(true);
    expect(onNewConversation).toHaveBeenCalledTimes(1);

    expect(
      handleGlobalShortcut(
        { key: 'ArrowLeft', altKey: true, preventDefault },
        {
          accounts,
          activeAccountId: 'acc-1',
          activeTaskId: 't1',
          activeScreen: 'history',
          pendingApprovals: [],
          onSelectAccount: vi.fn(),
          onNavigate: vi.fn(),
          onGoBack,
        }
      )
    ).toBe(true);
    expect(onGoBack).toHaveBeenCalledTimes(1);

    expect(
      handleGlobalShortcut(
        { key: 'ArrowRight', altKey: true, preventDefault },
        {
          accounts,
          activeAccountId: 'acc-1',
          activeTaskId: 't1',
          activeScreen: 'task',
          pendingApprovals: [],
          onSelectAccount: vi.fn(),
          onNavigate: vi.fn(),
          onGoForward,
        }
      )
    ).toBe(true);
    expect(onGoForward).toHaveBeenCalledTimes(1);
  });

  it('navigates to Conversation History and Scheduled Tasks via shortcuts', () => {
    const onNavigate = vi.fn();
    const preventDefault = vi.fn();

    expect(
      handleGlobalShortcut(
        { key: 'Y', metaKey: true, shiftKey: true, preventDefault },
        {
          accounts,
          activeAccountId: 'acc-1',
          activeTaskId: 't1',
          activeScreen: 'task',
          pendingApprovals: [],
          onSelectAccount: vi.fn(),
          onNavigate,
        }
      )
    ).toBe(true);
    expect(onNavigate).toHaveBeenCalledWith('history');

    expect(
      handleGlobalShortcut(
        { key: 'T', metaKey: true, shiftKey: true, preventDefault },
        {
          accounts,
          activeAccountId: 'acc-1',
          activeTaskId: 't1',
          activeScreen: 'task',
          pendingApprovals: [],
          onSelectAccount: vi.fn(),
          onNavigate,
        }
      )
    ).toBe(true);
    expect(onNavigate).toHaveBeenCalledWith('scheduled');
  });

  it('supports custom shortcut overrides and onOpenSettings callback on Cmd+,', () => {
    const onOpenSettings = vi.fn();
    const onNavigate = vi.fn();
    const preventDefault = vi.fn();

    expect(
      handleGlobalShortcut(
        { key: ',', metaKey: true, preventDefault },
        {
          accounts,
          activeAccountId: 'acc-1',
          activeTaskId: 't1',
          activeScreen: 'task',
          pendingApprovals: [],
          onSelectAccount: vi.fn(),
          onNavigate,
          onOpenSettings,
        }
      )
    ).toBe(true);
    expect(onOpenSettings).toHaveBeenCalledTimes(1);

    expect(
      handleGlobalShortcut(
        { key: 'P', metaKey: true, shiftKey: true, preventDefault },
        {
          accounts,
          activeAccountId: 'acc-1',
          activeTaskId: 't1',
          activeScreen: 'task',
          pendingApprovals: [],
          shortcutOverrides: { open_settings: ['⇧ + ⌘ + P'] },
          onSelectAccount: vi.fn(),
          onNavigate,
          onOpenSettings,
        }
      )
    ).toBe(true);
    expect(onOpenSettings).toHaveBeenCalledTimes(2);
  });
});
