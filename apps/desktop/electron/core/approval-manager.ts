import type { ApprovalRequestPayload, LocalPermissionMode } from '@multigravity/shared';
import { isPathWithinRoots } from '../workspace/ignore-policy.js';

const DELETE_COMMAND_RE = /\b(rm\s+-rf|rm\s+|rmdir|unlink|del\s+)\b/;
const HIGH_RISK_EXEC_RE = /\b(sudo|chmod|chown|mkfs|dd\s+|curl.*\|.*sh|git\s+push\s+--force)\b/;

export function assessApprovalRisk(
  kind: ApprovalRequestPayload['kind'],
  commandOrPath: string,
  allowedRoots: readonly string[] = []
): { kind: ApprovalRequestPayload['kind']; riskLevel: 'medium' | 'high' } {
  const lower = commandOrPath.toLowerCase();
  if (kind === 'delete' || DELETE_COMMAND_RE.test(lower)) {
    return { kind: 'delete', riskLevel: 'high' };
  }

  if (
    allowedRoots.length > 0 &&
    (commandOrPath.startsWith('/') || /^[a-zA-Z]:\\/.test(commandOrPath))
  ) {
    if (!isPathWithinRoots(commandOrPath, allowedRoots)) {
      return { kind: 'outside_root', riskLevel: 'high' };
    }
  }

  if (kind === 'execute' && HIGH_RISK_EXEC_RE.test(lower)) {
    return { kind: 'execute', riskLevel: 'high' };
  }

  return { kind, riskLevel: 'medium' };
}

export function shouldAutoApproveForMode(
  request: Pick<ApprovalRequestPayload, 'kind' | 'riskLevel' | 'commandOrPath'>,
  mode: LocalPermissionMode = 'default',
  allowedRoots: readonly string[] = []
): boolean {
  if (mode === 'turbo') {
    return true;
  }
  if (mode === 'request_review') {
    return false;
  }
  const assessed = assessApprovalRisk(request.kind, request.commandOrPath, allowedRoots);
  const effectiveRisk = request.riskLevel === 'high' ? 'high' : assessed.riskLevel;
  if (mode === 'auto') {
    return effectiveRisk !== 'high';
  }
  // 'default': ask before sensitive operations (execute, write, delete, outside_root, or high risk)
  return effectiveRisk !== 'high' && assessed.kind === 'other';
}

export class ApprovalManager {
  private readonly pending = new Map<string, ApprovalRequestPayload>();

  register(
    raw: Omit<ApprovalRequestPayload, 'accountId' | 'taskId'>,
    accountId: string,
    taskId: string,
    allowedRoots: readonly string[] = []
  ): ApprovalRequestPayload {
    const assessed = assessApprovalRisk(raw.kind, raw.commandOrPath, allowedRoots);
    const payload: ApprovalRequestPayload = {
      ...raw,
      accountId,
      taskId,
      kind: assessed.kind,
      riskLevel: raw.riskLevel === 'high' ? 'high' : assessed.riskLevel,
    };
    this.pending.set(payload.id, payload);
    return payload;
  }

  get(approvalId: string): ApprovalRequestPayload | null {
    return this.pending.get(approvalId) ?? null;
  }

  consume(approvalId: string): ApprovalRequestPayload | null {
    const item = this.pending.get(approvalId) ?? null;
    if (item) this.pending.delete(approvalId);
    return item;
  }

  listPending(): ApprovalRequestPayload[] {
    return Array.from(this.pending.values()).sort((a, b) => a.createdAt - b.createdAt);
  }

  clearTask(taskId: string): void {
    for (const [id, item] of this.pending.entries()) {
      if (item.taskId === taskId) {
        this.pending.delete(id);
      }
    }
  }

  clearAccount(accountId: string): void {
    for (const [id, item] of this.pending.entries()) {
      if (item.accountId === accountId) {
        this.pending.delete(id);
      }
    }
  }
}
