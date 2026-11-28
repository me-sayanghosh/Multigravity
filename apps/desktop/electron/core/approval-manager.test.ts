import { describe, expect, it } from 'vitest';
import { ApprovalManager, assessApprovalRisk } from './approval-manager.js';

describe('ApprovalManager (FR8)', () => {
  it('flags delete, outside-root paths, and destructive shell commands as high risk', () => {
    expect(assessApprovalRisk('execute', 'rm -rf ./src')).toEqual({
      kind: 'delete',
      riskLevel: 'high',
    });
    expect(assessApprovalRisk('write', '/etc/hosts', ['/workspace/app'])).toEqual({
      kind: 'outside_root',
      riskLevel: 'high',
    });
    expect(assessApprovalRisk('execute', 'sudo apt update')).toEqual({
      kind: 'execute',
      riskLevel: 'high',
    });
    expect(assessApprovalRisk('execute', 'npm test')).toEqual({
      kind: 'execute',
      riskLevel: 'medium',
    });
  });

  it('tracks and consumes pending approvals across multiple accounts independently', () => {
    const mgr = new ApprovalManager();
    const a1 = mgr.register(
      {
        id: 'apr-1',
        title: 'npm test',
        kind: 'execute',
        riskLevel: 'medium',
        commandOrPath: 'npm test',
        createdAt: 10,
      },
      'acc-1',
      'task-1'
    );
    const a2 = mgr.register(
      {
        id: 'apr-2',
        title: 'rm -rf build',
        kind: 'execute',
        riskLevel: 'medium',
        commandOrPath: 'rm -rf build',
        createdAt: 20,
      },
      'acc-2',
      'task-2'
    );

    expect(a1.riskLevel).toBe('medium');
    expect(a2.riskLevel).toBe('high');
    expect(mgr.listPending()).toHaveLength(2);

    const consumed = mgr.consume('apr-1');
    expect(consumed?.accountId).toBe('acc-1');
    expect(mgr.listPending()).toHaveLength(1);

    mgr.clearAccount('acc-2');
    expect(mgr.listPending()).toHaveLength(0);
  });
});
