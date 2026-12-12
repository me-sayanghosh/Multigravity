export type AutomationFrequency = 'hourly' | 'daily' | 'weekly';

export interface AutomationSchedule {
  frequency: AutomationFrequency;
  /** 0–23 (ignored for hourly). */
  hour: number;
  /** 0–59. For hourly it is the minute past each hour. */
  minute: number;
  /** 0 = Sunday … 6 = Saturday (weekly only). */
  weekday: number;
}

export interface Automation {
  id: string;
  title: string;
  prompt: string;
  schedule: AutomationSchedule;
  /** Account that runs it; null lets MultiGravity pick one that can take a task. */
  accountId: string | null;
  projectFolder: string | null;
  enabled: boolean;
  createdAt: number;
  lastRunAt: number | null;
  lastTaskId: string | null;
  lastError: string | null;
  nextRunAt: number | null;
}

export interface AutomationInput {
  title?: string;
  prompt: string;
  schedule: AutomationSchedule;
  accountId?: string | null;
  projectFolder?: string | null;
  enabled?: boolean;
}

export const AUTOMATION_LIMITS = {
  maxAutomations: 100,
  maxTitle: 120,
  maxPrompt: 20_000,
} as const;

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const WEEKDAY_NAMES: readonly string[] = WEEKDAYS;

function formatClock(hour: number, minute: number): string {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}

export function describeSchedule(s: AutomationSchedule): string {
  if (s.frequency === 'hourly') {
    return s.minute === 0 ? 'Every hour' : `Every hour at :${String(s.minute).padStart(2, '0')}`;
  }
  const at = formatClock(s.hour, s.minute);
  return s.frequency === 'daily'
    ? `Daily at ${at}`
    : `Weekly on ${WEEKDAYS[s.weekday] ?? 'Monday'} at ${at}`;
}

/** Returns an error message for an invalid schedule, or null when valid. */
export function validateSchedule(s: AutomationSchedule): string | null {
  const int = (n: unknown, min: number, max: number) =>
    typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max;
  if (!['hourly', 'daily', 'weekly'].includes(s?.frequency)) return 'Choose how often it runs.';
  if (!int(s.minute, 0, 59)) return 'Minute must be between 0 and 59.';
  if (s.frequency !== 'hourly' && !int(s.hour, 0, 23)) return 'Hour must be between 0 and 23.';
  if (s.frequency === 'weekly' && !int(s.weekday, 0, 6)) return 'Pick a day of the week.';
  return null;
}

/** Next run strictly after `after` (epoch ms), in the machine's local time zone. */
export function computeNextRun(schedule: AutomationSchedule, after: number): number {
  const from = new Date(after);
  if (schedule.frequency === 'hourly') {
    const next = new Date(from);
    next.setSeconds(0, 0);
    next.setMinutes(schedule.minute);
    if (next.getTime() <= after) next.setHours(next.getHours() + 1);
    return next.getTime();
  }
  const next = new Date(from);
  next.setHours(schedule.hour, schedule.minute, 0, 0);
  if (schedule.frequency === 'daily') {
    if (next.getTime() <= after) next.setDate(next.getDate() + 1);
    return next.getTime();
  }
  const delta = (schedule.weekday - next.getDay() + 7) % 7;
  next.setDate(next.getDate() + delta);
  if (next.getTime() <= after) next.setDate(next.getDate() + 7);
  return next.getTime();
}
