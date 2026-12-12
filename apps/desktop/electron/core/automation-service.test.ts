import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { AutomationSchedule } from '@multigravity/shared';
import { AutomationService } from './automation-service';

const daily: AutomationSchedule = { frequency: 'daily', hour: 9, minute: 0, weekday: 1 };
const at = (d: number, h: number, m = 0) => new Date(2026, 2, d, h, m, 0, 0).getTime();
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mg-auto-'));

describe('AutomationService', () => {
  it('creates, summarizes the title from the prompt, and persists across restarts', () => {
    const dir = tmp();
    let now = at(10, 8);
    const svc = new AutomationService(dir, () => now);
    const a = svc.create({
      prompt: 'Summarize yesterday’s commits and flag risky changes',
      schedule: daily,
    });
    expect(a.title.length).toBeGreaterThan(5);
    expect(a.nextRunAt).toBe(at(10, 9));

    now = at(10, 8, 30);
    const again = new AutomationService(dir, () => now);
    expect(again.list().map((x) => x.id)).toEqual([a.id]);
  });

  it('rejects empty prompts and bad schedules', () => {
    const svc = new AutomationService(tmp());
    expect(() => svc.create({ prompt: '  ', schedule: daily })).toThrow(/prompt/);
    expect(() => svc.create({ prompt: 'x', schedule: { ...daily, hour: 30 } })).toThrow(/Hour/);
  });

  it('reports due automations once and schedules the next run after recording', () => {
    let now = at(10, 8);
    const svc = new AutomationService(tmp(), () => now);
    const a = svc.create({ title: 'Morning', prompt: 'do it', schedule: daily });
    expect(svc.due(at(10, 8, 59))).toHaveLength(0);
    expect(svc.due(at(10, 9)).map((x) => x.id)).toEqual([a.id]);
    now = at(10, 9);
    svc.recordRun(a.id, { taskId: 't1' });
    expect(svc.due(at(10, 9, 5))).toHaveLength(0);
    expect(svc.get(a.id)).toMatchObject({
      lastTaskId: 't1',
      lastError: null,
      nextRunAt: at(11, 9),
    });
    svc.recordRun(a.id, { error: 'No account available' });
    expect(svc.get(a.id)?.lastError).toBe('No account available');
  });

  it('disabling stops runs, updating reschedules, and runs missed while closed are skipped', () => {
    const dir = tmp();
    let now = at(10, 8);
    const svc = new AutomationService(dir, () => now);
    const a = svc.create({ title: 'T', prompt: 'p', schedule: daily });
    svc.update(a.id, { enabled: false });
    expect(svc.get(a.id)?.nextRunAt).toBeNull();
    expect(svc.due(at(11, 12))).toHaveLength(0);
    svc.update(a.id, { enabled: true, schedule: { ...daily, hour: 10 } });
    expect(svc.get(a.id)?.nextRunAt).toBe(at(10, 10));

    now = at(12, 12); // app was closed across the 10th and 11th
    const reopened = new AutomationService(dir, () => now);
    expect(reopened.due(now)).toHaveLength(0);
    expect(reopened.get(a.id)?.nextRunAt).toBe(at(13, 10));
  });

  it('removes automations and ignores corrupt files', () => {
    const dir = tmp();
    const svc = new AutomationService(dir);
    const a = svc.create({ prompt: 'p', schedule: daily });
    svc.remove(a.id);
    expect(svc.list()).toEqual([]);
    fs.writeFileSync(path.join(dir, 'automations.json'), '{broken');
    expect(new AutomationService(dir).list()).toEqual([]);
  });
});
