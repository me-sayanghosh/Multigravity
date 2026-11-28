import { create } from 'zustand';
import type {
  Account,
  AccountStatus,
  AppEvent,
  ApprovalRequestPayload,
  ChangeSet,
  Message,
  ModelDescriptor,
  QueuedTaskItem,
  Task,
} from '@multigravity/shared';

export type RemoteAccountSummary = Pick<Account, 'id' | 'label' | 'status' | 'updatedAt'>;

export interface RemoteSnapshotPayload {
  accounts?: RemoteAccountSummary[];
  tasks?: Task[];
  pendingApprovals?: ApprovalRequestPayload[];
}

interface RemoteStoreState {
  accounts: RemoteAccountSummary[];
  tasksByAccount: Record<string, Task[]>;
  messagesByTask: Record<string, Message[]>;
  approvalsById: Record<string, ApprovalRequestPayload>;
  changeSetsByTask: Record<string, ChangeSet | null>;
  queueByAccount: Record<string, QueuedTaskItem[]>;
  modelsByAccount: Record<string, ModelDescriptor[]>;
  selectedAccountId: string | null;
  selectedTaskByAccount: Record<string, string>;

  setSelectedAccountId: (accountId: string | null) => void;
  setSelectedTask: (accountId: string, taskId: string) => void;
  setMessagesForTask: (taskId: string, messages: Message[]) => void;
  setChangeSetForTask: (taskId: string, changeSet: ChangeSet | null) => void;
  setModelsForAccount: (accountId: string, models: ModelDescriptor[]) => void;
  applySnapshot: (snapshot: RemoteSnapshotPayload) => void;
  applyAppEvent: (event: AppEvent) => void;
  reset: () => void;
}

export const useRemoteStore = create<RemoteStoreState>((set) => ({
  accounts: [],
  tasksByAccount: {},
  messagesByTask: {},
  approvalsById: {},
  changeSetsByTask: {},
  queueByAccount: {},
  modelsByAccount: {},
  selectedAccountId: null,
  selectedTaskByAccount: {},

  setSelectedAccountId: (accountId) => set({ selectedAccountId: accountId }),

  setSelectedTask: (accountId, taskId) =>
    set((s) => ({
      selectedTaskByAccount: { ...s.selectedTaskByAccount, [accountId]: taskId },
    })),

  setMessagesForTask: (taskId, messages) =>
    set((s) => ({
      messagesByTask: { ...s.messagesByTask, [taskId]: messages },
    })),

  setChangeSetForTask: (taskId, changeSet) =>
    set((s) => ({
      changeSetsByTask: { ...s.changeSetsByTask, [taskId]: changeSet },
    })),

  setModelsForAccount: (accountId, models) =>
    set((s) => ({
      modelsByAccount: { ...s.modelsByAccount, [accountId]: models },
    })),

  applySnapshot: (snapshot) =>
    set((s) => {
      const accounts = snapshot.accounts ?? s.accounts;
      const tasksByAccount: Record<string, Task[]> = {};
      for (const t of snapshot.tasks ?? []) {
        (tasksByAccount[t.accountId] ??= []).push(t);
      }
      const approvalsById: Record<string, ApprovalRequestPayload> = {};
      for (const a of snapshot.pendingApprovals ?? []) {
        approvalsById[a.id] = a;
      }
      const selectedAccountId =
        s.selectedAccountId && accounts.some((a) => a.id === s.selectedAccountId)
          ? s.selectedAccountId
          : (accounts[0]?.id ?? null);
      return {
        accounts,
        tasksByAccount: snapshot.tasks ? tasksByAccount : s.tasksByAccount,
        approvalsById: snapshot.pendingApprovals ? approvalsById : s.approvalsById,
        selectedAccountId,
      };
    }),

  applyAppEvent: (event) =>
    set((s) => {
      switch (event.type) {
        case 'account:updated': {
          const exists = s.accounts.some((a) => a.id === event.account.id);
          const nextAccounts = exists
            ? s.accounts.map((a) => (a.id === event.account.id ? { ...a, ...event.account } : a))
            : [...s.accounts, event.account];
          return {
            accounts: nextAccounts,
            selectedAccountId: s.selectedAccountId ?? event.account.id,
          };
        }
        case 'account:status': {
          return {
            accounts: s.accounts.map((a) =>
              a.id === event.accountId
                ? { ...a, status: event.status as AccountStatus, updatedAt: event.timestamp }
                : a
            ),
          };
        }
        case 'account:removed': {
          const next = s.accounts.filter((a) => a.id !== event.accountId);
          const nextTasks = { ...s.tasksByAccount };
          delete nextTasks[event.accountId];
          const nextSelectedTask = { ...s.selectedTaskByAccount };
          delete nextSelectedTask[event.accountId];
          const nextModels = { ...s.modelsByAccount };
          delete nextModels[event.accountId];
          const nextQueue = { ...s.queueByAccount };
          delete nextQueue[event.accountId];
          const nextApprovals = { ...s.approvalsById };
          for (const [apId, ap] of Object.entries(nextApprovals)) {
            if (ap.accountId === event.accountId) delete nextApprovals[apId];
          }
          return {
            accounts: next,
            tasksByAccount: nextTasks,
            selectedTaskByAccount: nextSelectedTask,
            modelsByAccount: nextModels,
            queueByAccount: nextQueue,
            approvalsById: nextApprovals,
            selectedAccountId:
              s.selectedAccountId === event.accountId ? (next[0]?.id ?? null) : s.selectedAccountId,
          };
        }
        case 'task:updated': {
          const list = s.tasksByAccount[event.task.accountId] ?? [];
          const exists = list.some((t) => t.id === event.task.id);
          const updatedList = exists
            ? list.map((t) => (t.id === event.task.id ? event.task : t))
            : [event.task, ...list];
          return {
            tasksByAccount: { ...s.tasksByAccount, [event.task.accountId]: updatedList },
            selectedTaskByAccount: {
              ...s.selectedTaskByAccount,
              [event.task.accountId]:
                s.selectedTaskByAccount[event.task.accountId] ?? event.task.id,
            },
          };
        }
        case 'message:added': {
          const existing = s.messagesByTask[event.message.taskId] ?? [];
          if (existing.some((m) => m.id === event.message.id)) return s;
          return {
            messagesByTask: {
              ...s.messagesByTask,
              [event.message.taskId]: [...existing, event.message],
            },
          };
        }
        case 'messages:replaced':
          return {
            messagesByTask: {
              ...s.messagesByTask,
              [event.taskId]: event.messages,
            },
          };
        case 'message:delta': {
          const existing = s.messagesByTask[event.taskId] ?? [];
          const idx = existing.findIndex((m) => m.id === event.messageId);
          if (idx >= 0) {
            const updated = [...existing];
            const prev = updated[idx]!;
            updated[idx] = { ...prev, content: prev.content + event.delta };
            return { messagesByTask: { ...s.messagesByTask, [event.taskId]: updated } };
          }
          const created: Message = {
            id: event.messageId,
            taskId: event.taskId,
            role: 'assistant',
            content: event.delta,
            timestamp: event.timestamp,
          };
          return {
            messagesByTask: { ...s.messagesByTask, [event.taskId]: [...existing, created] },
          };
        }
        case 'approval:requested':
          return {
            approvalsById: { ...s.approvalsById, [event.approval.id]: event.approval },
          };
        case 'approval:resolved': {
          const next = { ...s.approvalsById };
          delete next[event.approvalId];
          return { approvalsById: next };
        }
        case 'changeset:updated':
          return {
            changeSetsByTask: { ...s.changeSetsByTask, [event.changeSet.taskId]: event.changeSet },
          };
        case 'queue:updated':
          return {
            queueByAccount: { ...s.queueByAccount, [event.accountId]: event.items },
          };
        default:
          return s;
      }
    }),

  reset: () =>
    set({
      accounts: [],
      tasksByAccount: {},
      messagesByTask: {},
      approvalsById: {},
      changeSetsByTask: {},
      queueByAccount: {},
      modelsByAccount: {},
      selectedAccountId: null,
      selectedTaskByAccount: {},
    }),
}));
