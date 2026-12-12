import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  AUTOMATION_LIMITS,
  computeNextRun,
  summarizeChatTitle,
  validateSchedule,
  type Automation,
  type AutomationInput,
} from '@multigravity/shared';

/** Persists automations as JSON and answers "what is due now?". Pure storage — no task logic. */
export class AutomationService {
  private items: Automation[] = [];
  private readonly file: string;

  constructor(
    dataDir: string,
    private readonly now: () => number = Date.now
  ) {
    this.file = path.join(dataDir, 'automations.json');
    this.load();
  }

  private load(): void {
    try {
      const parsed = JSON.parse(fs.readFileSync(this.file, 'utf8')) as unknown;
      if (!Array.isArray(parsed)) return;
      const now = this.now();
      this.items = (parsed as Automation[])
        .filter(
          (a) =>
            a &&
            typeof a.id === 'string' &&
            typeof a.prompt === 'string' &&
            !validateSchedule(a.schedule)
        )
        .map((a) => ({
          ...a,
          // Runs missed while the app was closed are skipped, not replayed.
          nextRunAt: a.enabled ? computeNextRun(a.schedule, now) : null,
        }));
    } catch {
      this.items = [];
    }
  }

  private save(): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.items, null, 2));
    fs.renameSync(tmp, this.file);
  }

  list(): Automation[] {
    return this.items.map((a) => ({ ...a, schedule: { ...a.schedule } }));
  }

  get(id: string): Automation | undefined {
    return this.items.find((a) => a.id === id);
  }

  private normalize(input: AutomationInput): {
    title: string;
    prompt: string;
    accountId: string | null;
    projectFolder: string | null;
  } {
    const prompt = (input.prompt ?? '').trim();
    if (!prompt) throw new Error('Write the prompt this automation should run.');
    if (prompt.length > AUTOMATION_LIMITS.maxPrompt) throw new Error('The prompt is too long.');
    const problem = validateSchedule(input.schedule);
    if (problem) throw new Error(problem);
    const title = (input.title ?? '').trim() || summarizeChatTitle(prompt, 60);
    return {
      title: title.slice(0, AUTOMATION_LIMITS.maxTitle),
      prompt,
      accountId: input.accountId ?? null,
      projectFolder: input.projectFolder ?? null,
    };
  }

  create(input: AutomationInput): Automation {
    if (this.items.length >= AUTOMATION_LIMITS.maxAutomations) {
      throw new Error(`You can have at most ${AUTOMATION_LIMITS.maxAutomations} automations.`);
    }
    const base = this.normalize(input);
    const enabled = input.enabled ?? true;
    const item: Automation = {
      id: randomUUID(),
      ...base,
      schedule: { ...input.schedule },
      enabled,
      createdAt: this.now(),
      lastRunAt: null,
      lastTaskId: null,
      lastError: null,
      nextRunAt: enabled ? computeNextRun(input.schedule, this.now()) : null,
    };
    this.items.unshift(item);
    this.save();
    return item;
  }

  update(id: string, patch: Partial<AutomationInput>): Automation {
    const current = this.get(id);
    if (!current) throw new Error('Automation not found.');
    const merged: AutomationInput = {
      title: patch.title ?? current.title,
      prompt: patch.prompt ?? current.prompt,
      schedule: patch.schedule ?? current.schedule,
      accountId: patch.accountId === undefined ? current.accountId : patch.accountId,
      projectFolder:
        patch.projectFolder === undefined ? current.projectFolder : patch.projectFolder,
    };
    const base = this.normalize(merged);
    Object.assign(current, base, { schedule: { ...merged.schedule } });
    if (patch.enabled !== undefined) current.enabled = patch.enabled;
    current.nextRunAt = current.enabled ? computeNextRun(current.schedule, this.now()) : null;
    this.save();
    return current;
  }

  remove(id: string): void {
    const before = this.items.length;
    this.items = this.items.filter((a) => a.id !== id);
    if (this.items.length !== before) this.save();
  }

  /** Enabled automations whose next run is at or before `at`. */
  due(at: number = this.now()): Automation[] {
    return this.items.filter((a) => a.enabled && a.nextRunAt !== null && a.nextRunAt <= at);
  }

  /** Records a run attempt and schedules the following one. */
  recordRun(
    id: string,
    outcome: { taskId: string } | { error: string },
    at: number = this.now()
  ): void {
    const item = this.get(id);
    if (!item) return;
    item.lastRunAt = at;
    if ('taskId' in outcome) {
      item.lastTaskId = outcome.taskId;
      item.lastError = null;
    } else {
      item.lastError = outcome.error;
    }
    item.nextRunAt = item.enabled ? computeNextRun(item.schedule, at) : null;
    this.save();
  }
}
