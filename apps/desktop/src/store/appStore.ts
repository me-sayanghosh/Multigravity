import { create } from 'zustand';
import {
  applyMessageDelta,
  DEFAULT_APP_SETTINGS,
  type Account,
  type AccountProject,
  type AppEvent,
  type AppSettings,
  type ApprovalRequestPayload,
  type BootStatePayload,
  type ChangeSet,
  type EngineHealthStatus,
  type Message,
  type ModelDescriptor,
  type QueuedTaskItem,
  type Task,
  type TokenMeterSnapshot,
  type UpdateStatePayload,
} from '@multigravity/shared';

export type ActiveScreen =
  | 'task'
  | 'history'
  | 'scheduled'
  | 'skills'
  | 'plugins'
  | 'accounts'
  | 'overview'
  | 'diff'
  | 'editor';

export interface MultiGravityState {
  booted: boolean;
  engineHealth: EngineHealthStatus | null;
  settings: AppSettings;
  updateState: UpdateStatePayload | null;
  accountOrder: string[];
  accountsById: Record<string, Account>;
  projectsByAccount: Record<string, AccountProject[]>;
  tasksByAccount: Record<string, Task[]>;
  messagesByTask: Record<string, Message[]>;
  modelsByAccount: Record<string, ModelDescriptor[]>;
  changeSetsByTask: Record<string, ChangeSet | null>;
  usageByTask: Record<string, TokenMeterSnapshot>;
  accountTokensByAccount: Record<string, number>;
  queueByAccount: Record<string, QueuedTaskItem[]>;
  approvalsById: Record<string, ApprovalRequestPayload>;
  activeAccountId: string | null;
  activeProjectByAccount: Record<string, string | null>;
  activeTaskByAccount: Record<string, string | null>;
  activeScreen: ActiveScreen;
  screenHistory: ActiveScreen[];
  screenHistoryIndex: number;

  applyBootState: (boot: BootStatePayload) => void;
  applyEventBatch: (events: readonly AppEvent[]) => void;
  selectAccount: (accountId: string) => void;
  selectFolder: (accountId: string, folderPath: string | null) => void;
  selectTask: (accountId: string, taskId: string) => void;
  selectNewTask: (accountId: string) => void;
  selectNewTaskInFolder: (accountId: string, folderPath: string | null) => void;
  setActiveScreen: (screen: ActiveScreen) => void;
  goBackScreen: () => void;
  goForwardScreen: () => void;
  setMessagesForTask: (taskId: string, messages: Message[]) => void;
  setModelsForAccount: (accountId: string, models: ModelDescriptor[]) => void;
  setChangeSetForTask: (taskId: string, changeSet: ChangeSet | null) => void;
  setTaskUsage: (taskId: string, usage: TokenMeterSnapshot) => void;
  setAccountTotalTokens: (accountId: string, total: number) => void;
  setQueueForAccount: (accountId: string, items: QueuedTaskItem[]) => void;
  setSettings: (settings: AppSettings) => void;
  setUpdateState: (updateState: UpdateStatePayload) => void;
  reset: () => void;
}

const initialData = {
  booted: false,
  engineHealth: null as EngineHealthStatus | null,
  settings: { ...DEFAULT_APP_SETTINGS } as AppSettings,
  updateState: null as UpdateStatePayload | null,
  accountOrder: [] as string[],
  accountsById: {} as Record<string, Account>,
  projectsByAccount: {} as Record<string, AccountProject[]>,
  tasksByAccount: {} as Record<string, Task[]>,
  messagesByTask: {} as Record<string, Message[]>,
  modelsByAccount: {} as Record<string, ModelDescriptor[]>,
  changeSetsByTask: {} as Record<string, ChangeSet | null>,
  usageByTask: {} as Record<string, TokenMeterSnapshot>,
  accountTokensByAccount: {} as Record<string, number>,
  queueByAccount: {} as Record<string, QueuedTaskItem[]>,
  approvalsById: {} as Record<string, ApprovalRequestPayload>,
  activeAccountId: null as string | null,
  activeProjectByAccount: {} as Record<string, string | null>,
  activeTaskByAccount: {} as Record<string, string | null>,
  activeScreen: 'task' as ActiveScreen,
  screenHistory: ['task'] as ActiveScreen[],
  screenHistoryIndex: 0,
};

function reduceEvent(state: MultiGravityState, event: AppEvent): Partial<MultiGravityState> {
  switch (event.type) {
    case 'account:updated': {
      const exists = state.accountOrder.includes(event.account.id);
      return {
        accountsById: { ...state.accountsById, [event.account.id]: event.account },
        accountOrder: exists ? state.accountOrder : [...state.accountOrder, event.account.id],
        activeAccountId: state.activeAccountId ?? event.account.id,
      };
    }

    case 'account:status': {
      const prev = state.accountsById[event.accountId];
      if (!prev) return {};
      return {
        accountsById: {
          ...state.accountsById,
          [event.accountId]: { ...prev, status: event.status, updatedAt: event.timestamp },
        },
      };
    }

    case 'account:removed': {
      const nextAccounts = { ...state.accountsById };
      delete nextAccounts[event.accountId];
      const nextProjects = { ...state.projectsByAccount };
      delete nextProjects[event.accountId];
      const nextTasks = { ...state.tasksByAccount };
      delete nextTasks[event.accountId];
      const nextOrder = state.accountOrder.filter((id) => id !== event.accountId);
      const nextActive =
        state.activeAccountId === event.accountId ? (nextOrder[0] ?? null) : state.activeAccountId;
      // Also clear the active-task sentinel so stale task IDs don't survive a re-add
      const nextActiveProjectByAccount = { ...state.activeProjectByAccount };
      delete nextActiveProjectByAccount[event.accountId];
      const nextActiveTaskByAccount = { ...state.activeTaskByAccount };
      delete nextActiveTaskByAccount[event.accountId];
      return {
        accountsById: nextAccounts,
        projectsByAccount: nextProjects,
        tasksByAccount: nextTasks,
        accountOrder: nextOrder,
        activeAccountId: nextActive,
        activeProjectByAccount: nextActiveProjectByAccount,
        activeTaskByAccount: nextActiveTaskByAccount,
      };
    }

    case 'account:project-added': {
      const prevList = state.projectsByAccount[event.accountId] ?? [];
      const filtered = prevList.filter((p) => p.folderPath !== event.project.folderPath);
      const nextList = [event.project, ...filtered];
      return {
        projectsByAccount: { ...state.projectsByAccount, [event.accountId]: nextList },
        activeProjectByAccount: {
          ...state.activeProjectByAccount,
          [event.accountId]:
            state.activeProjectByAccount[event.accountId] ?? event.project.folderPath,
        },
      };
    }

    case 'account:project-removed': {
      const prevList = state.projectsByAccount[event.accountId] ?? [];
      const nextList = prevList.filter((p) => p.folderPath !== event.folderPath);
      const curActive = state.activeProjectByAccount[event.accountId];
      return {
        projectsByAccount: { ...state.projectsByAccount, [event.accountId]: nextList },
        activeProjectByAccount:
          curActive === event.folderPath
            ? {
                ...state.activeProjectByAccount,
                [event.accountId]: nextList[0]?.folderPath ?? null,
              }
            : state.activeProjectByAccount,
      };
    }

    case 'task:updated': {
      const list = state.tasksByAccount[event.task.accountId] ?? [];
      const idx = list.findIndex((t) => t.id === event.task.id);
      const nextList =
        idx === -1 ? [event.task, ...list] : list.map((t, i) => (i === idx ? event.task : t));
      const wasUndefined = state.activeTaskByAccount[event.task.accountId] === undefined;
      return {
        tasksByAccount: { ...state.tasksByAccount, [event.task.accountId]: nextList },
        activeTaskByAccount: {
          ...state.activeTaskByAccount,
          [event.task.accountId]: wasUndefined
            ? event.task.id
            : (state.activeTaskByAccount[event.task.accountId] ?? null),
        },
        activeProjectByAccount:
          wasUndefined && event.task.projectFolder
            ? {
                ...state.activeProjectByAccount,
                [event.task.accountId]: event.task.projectFolder,
              }
            : state.activeProjectByAccount,
      };
    }

    case 'task:removed': {
      const list = state.tasksByAccount[event.accountId] ?? [];
      const nextList = list.filter((t) => t.id !== event.taskId);
      const messagesByTask = { ...state.messagesByTask };
      delete messagesByTask[event.taskId];
      const wasActive = state.activeTaskByAccount[event.accountId] === event.taskId;
      return {
        tasksByAccount: { ...state.tasksByAccount, [event.accountId]: nextList },
        messagesByTask,
        activeTaskByAccount: wasActive
          ? { ...state.activeTaskByAccount, [event.accountId]: null }
          : state.activeTaskByAccount,
      };
    }

    case 'message:added': {
      const list = state.messagesByTask[event.message.taskId] ?? [];
      if (list.some((m) => m.id === event.message.id)) return {};
      return {
        messagesByTask: {
          ...state.messagesByTask,
          [event.message.taskId]: [...list, event.message],
        },
      };
    }

    case 'messages:replaced': {
      return {
        messagesByTask: {
          ...state.messagesByTask,
          [event.taskId]: event.messages,
        },
      };
    }

    case 'message:delta': {
      const list = state.messagesByTask[event.taskId] ?? [];
      const idx = list.findIndex((m) => m.id === event.messageId);
      if (idx === -1) {
        return {
          messagesByTask: {
            ...state.messagesByTask,
            [event.taskId]: [
              ...list,
              {
                id: event.messageId,
                taskId: event.taskId,
                role: 'assistant',
                content: applyMessageDelta('', event.delta, event.contentLength),
                timestamp: event.timestamp,
              },
            ],
          },
        };
      }
      const nextList = list.map((m, i) =>
        i === idx
          ? { ...m, content: applyMessageDelta(m.content, event.delta, event.contentLength) }
          : m
      );
      return {
        messagesByTask: { ...state.messagesByTask, [event.taskId]: nextList },
      };
    }

    case 'approval:requested': {
      return {
        approvalsById: {
          ...state.approvalsById,
          [event.approval.id]: event.approval,
        },
      };
    }

    case 'approval:resolved': {
      const next = { ...state.approvalsById };
      delete next[event.approvalId];
      return { approvalsById: next };
    }

    case 'changeset:updated': {
      return {
        changeSetsByTask: {
          ...state.changeSetsByTask,
          [event.changeSet.taskId]: event.changeSet,
        },
      };
    }

    case 'settings:updated': {
      return { settings: event.settings };
    }

    case 'engine:health': {
      return { engineHealth: event.engineHealth };
    }

    case 'queue:updated': {
      return {
        queueByAccount: {
          ...state.queueByAccount,
          [event.accountId]: event.items,
        },
      };
    }

    case 'updater:status': {
      return { updateState: event.update };
    }

    case 'ui:focus-task': {
      return {
        activeAccountId: state.accountsById[event.accountId]
          ? event.accountId
          : state.activeAccountId,
        activeTaskByAccount: event.taskId
          ? { ...state.activeTaskByAccount, [event.accountId]: event.taskId }
          : state.activeTaskByAccount,
        activeScreen: 'task',
      };
    }

    case 'usage:recorded': {
      const rec = event.usage;
      const delta = rec.tokensIn + rec.tokensOut + rec.thinkingTokens;
      const prevAcct = state.accountTokensByAccount[rec.accountId] ?? 0;
      const nextAcct = prevAcct + delta;
      const prevTask = state.usageByTask[rec.taskId];
      const nextBreakdown = [...(prevTask?.folderBreakdown ?? [])];
      const fKey = rec.folderPath ?? '(general)';
      const existingIdx = nextBreakdown.findIndex((f) => f.folderPath === fKey);
      if (existingIdx >= 0) {
        const cur = nextBreakdown[existingIdx]!;
        nextBreakdown[existingIdx] = {
          folderPath: fKey,
          tokensIn: cur.tokensIn + rec.tokensIn,
          tokensOut: cur.tokensOut + rec.tokensOut,
          thinkingTokens: cur.thinkingTokens + rec.thinkingTokens,
          cacheReadTokens: cur.cacheReadTokens + rec.cacheReadTokens,
          totalTokens: cur.totalTokens + delta,
        };
      } else {
        nextBreakdown.push({
          folderPath: fKey,
          tokensIn: rec.tokensIn,
          tokensOut: rec.tokensOut,
          thinkingTokens: rec.thinkingTokens,
          cacheReadTokens: rec.cacheReadTokens,
          totalTokens: delta,
        });
      }
      return {
        accountTokensByAccount: {
          ...state.accountTokensByAccount,
          [rec.accountId]: nextAcct,
        },
        usageByTask: {
          ...state.usageByTask,
          [rec.taskId]: {
            accountId: rec.accountId,
            taskId: rec.taskId,
            effort: rec.effort,
            tokensIn: (prevTask?.tokensIn ?? 0) + rec.tokensIn,
            tokensOut: (prevTask?.tokensOut ?? 0) + rec.tokensOut,
            thinkingTokens: (prevTask?.thinkingTokens ?? 0) + rec.thinkingTokens,
            cacheReadTokens: (prevTask?.cacheReadTokens ?? 0) + rec.cacheReadTokens,
            taskTotalTokens: (prevTask?.taskTotalTokens ?? 0) + delta,
            accountTotalTokens: nextAcct,
            folderBreakdown: nextBreakdown,
          },
        },
      };
    }

    default:
      return {};
  }
}

export const useAppStore = create<MultiGravityState>((set) => ({
  ...initialData,

  applyBootState: (boot) =>
    set(() => {
      const accountsById: Record<string, Account> = {};
      const accountOrder: string[] = [];
      const projectsByAccount: Record<string, AccountProject[]> = {};
      const tasksByAccount: Record<string, Task[]> = {};
      const activeProjectByAccount: Record<string, string | null> = {};
      const activeTaskByAccount: Record<string, string | null> = {};

      for (const acc of boot.accounts) {
        accountsById[acc.id] = acc;
        accountOrder.push(acc.id);
        projectsByAccount[acc.id] = [];
        tasksByAccount[acc.id] = [];
      }

      for (const proj of boot.accountProjects ?? []) {
        const list = projectsByAccount[proj.accountId] ?? [];
        list.push(proj);
        projectsByAccount[proj.accountId] = list;
        if (activeProjectByAccount[proj.accountId] === undefined) {
          activeProjectByAccount[proj.accountId] = proj.folderPath;
        }
      }

      for (const task of boot.tasks) {
        const arr = tasksByAccount[task.accountId] ?? [];
        arr.push(task);
        tasksByAccount[task.accountId] = arr;
        if (!activeTaskByAccount[task.accountId]) {
          activeTaskByAccount[task.accountId] = task.id;
          if (task.projectFolder) {
            activeProjectByAccount[task.accountId] = task.projectFolder;
          }
        }
      }

      const approvalsById: Record<string, ApprovalRequestPayload> = {};
      for (const apr of boot.pendingApprovals) {
        approvalsById[apr.id] = apr;
      }

      return {
        booted: true,
        engineHealth: boot.engineHealth,
        settings: boot.settings ?? { ...DEFAULT_APP_SETTINGS },
        accountOrder,
        accountsById,
        projectsByAccount,
        tasksByAccount,
        approvalsById,
        activeAccountId: accountOrder[0] ?? null,
        activeProjectByAccount,
        activeTaskByAccount,
      };
    }),

  applyEventBatch: (events) =>
    set((state) => {
      if (events.length === 0) return state;
      let next = { ...state };
      for (const event of events) {
        const patch = reduceEvent(next, event);
        next = { ...next, ...patch };
      }
      return next;
    }),

  selectAccount: (accountId) =>
    set((state) => {
      if (!state.accountsById[accountId]) return state;
      const hasProject = state.activeProjectByAccount[accountId] !== undefined;
      if (hasProject) return { activeAccountId: accountId };
      const curTaskId = state.activeTaskByAccount[accountId];
      const curTask = curTaskId
        ? (state.tasksByAccount[accountId] ?? []).find((t) => t.id === curTaskId)
        : undefined;
      const fallbackProject =
        curTask?.projectFolder ?? state.projectsByAccount[accountId]?.[0]?.folderPath ?? null;
      return {
        activeAccountId: accountId,
        activeProjectByAccount: {
          ...state.activeProjectByAccount,
          [accountId]: fallbackProject,
        },
      };
    }),

  selectFolder: (accountId, folderPath) =>
    set((state) => {
      const accountTasks = state.tasksByAccount[accountId] ?? [];
      const matchingTask = folderPath
        ? accountTasks.find((t) => t.projectFolder === folderPath)
        : accountTasks.find((t) => !t.projectFolder);
      return {
        activeAccountId: state.accountsById[accountId] ? accountId : state.activeAccountId,
        activeProjectByAccount: { ...state.activeProjectByAccount, [accountId]: folderPath },
        activeTaskByAccount: {
          ...state.activeTaskByAccount,
          [accountId]: matchingTask?.id ?? null,
        },
      };
    }),

  selectTask: (accountId, taskId) =>
    set((state) => {
      const task = (state.tasksByAccount[accountId] ?? []).find((t) => t.id === taskId);
      return {
        activeTaskByAccount: { ...state.activeTaskByAccount, [accountId]: taskId },
        activeProjectByAccount: task
          ? { ...state.activeProjectByAccount, [accountId]: task.projectFolder ?? null }
          : state.activeProjectByAccount,
      };
    }),

  selectNewTask: (accountId) =>
    set((state) => ({
      activeTaskByAccount: { ...state.activeTaskByAccount, [accountId]: null },
    })),

  selectNewTaskInFolder: (accountId, folderPath) =>
    set((state) => ({
      activeAccountId: state.accountsById[accountId] ? accountId : state.activeAccountId,
      activeProjectByAccount: { ...state.activeProjectByAccount, [accountId]: folderPath },
      activeTaskByAccount: { ...state.activeTaskByAccount, [accountId]: null },
    })),

  setActiveScreen: (screen) =>
    set((state) => {
      if (state.activeScreen === screen) return state;
      const truncated = state.screenHistory.slice(0, state.screenHistoryIndex + 1);
      const nextHistory = [...truncated, screen];
      return {
        activeScreen: screen,
        screenHistory: nextHistory,
        screenHistoryIndex: nextHistory.length - 1,
      };
    }),

  goBackScreen: () =>
    set((state) => {
      if (state.screenHistoryIndex <= 0) return state;
      const nextIndex = state.screenHistoryIndex - 1;
      return {
        activeScreen: state.screenHistory[nextIndex] ?? state.activeScreen,
        screenHistoryIndex: nextIndex,
      };
    }),

  goForwardScreen: () =>
    set((state) => {
      if (state.screenHistoryIndex >= state.screenHistory.length - 1) return state;
      const nextIndex = state.screenHistoryIndex + 1;
      return {
        activeScreen: state.screenHistory[nextIndex] ?? state.activeScreen,
        screenHistoryIndex: nextIndex,
      };
    }),

  setMessagesForTask: (taskId, messages) =>
    set((state) => {
      // A snapshot fetched over IPC can be older or newer than live events already applied:
      // keep live-only messages and never shrink a message that streamed further.
      const live = state.messagesByTask[taskId] ?? [];
      const liveById = new Map(live.map((m) => [m.id, m]));
      const merged = messages.map((m) => {
        const seen = liveById.get(m.id);
        return seen && seen.content.length > m.content.length ? seen : m;
      });
      const snapshotIds = new Set(messages.map((m) => m.id));
      for (const m of live) if (!snapshotIds.has(m.id)) merged.push(m);
      return { messagesByTask: { ...state.messagesByTask, [taskId]: merged } };
    }),

  setModelsForAccount: (accountId, models) =>
    set((state) => ({
      modelsByAccount: { ...state.modelsByAccount, [accountId]: models },
    })),

  setChangeSetForTask: (taskId, changeSet) =>
    set((state) => ({
      changeSetsByTask: { ...state.changeSetsByTask, [taskId]: changeSet },
    })),

  setTaskUsage: (taskId, usage) =>
    set((state) => ({
      usageByTask: { ...state.usageByTask, [taskId]: usage },
    })),

  setAccountTotalTokens: (accountId, total) =>
    set((state) => ({
      accountTokensByAccount: { ...state.accountTokensByAccount, [accountId]: total },
    })),

  setQueueForAccount: (accountId, items) =>
    set((state) => ({
      queueByAccount: { ...state.queueByAccount, [accountId]: items },
    })),

  setSettings: (settings) => set({ settings }),

  setUpdateState: (updateState) => set({ updateState }),

  reset: () => set({ ...initialData }),
}));
