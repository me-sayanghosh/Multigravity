import { describe, expect, it } from 'vitest';
import {
  computeNextRun,
  describeSchedule,
  validateSchedule,
  type AutomationSchedule,
} from './automations';

const at = (y: number, m: number, d: number, h = 0, min = 0) =>
  new Date(y, m - 1, d, h, min, 0, 0).getTime();
const daily = (hour: number, minute = 0): AutomationSchedule => ({
  frequency: 'daily',
  hour,
  minute,
  weekday: 1,
});

describe('automation schedules', () => {
  it('describes schedules in plain words', () => {
    expect(describeSchedule(daily(9))).toBe('Daily at 9:00 AM');
    expect(describeSchedule(daily(0, 5))).toBe('Daily at 12:05 AM');
    expect(describeSchedule(daily(13, 30))).toBe('Daily at 1:30 PM');
    expect(describeSchedule({ frequency: 'weekly', hour: 8, minute: 0, weekday: 1 })).toBe(
      'Weekly on Monday at 8:00 AM'
    );
    expect(describeSchedule({ frequency: 'hourly', hour: 0, minute: 0, weekday: 0 })).toBe(
      'Every hour'
    );
    expect(describeSchedule({ frequency: 'hourly', hour: 0, minute: 15, weekday: 0 })).toBe(
      'Every hour at :15'
    );
  });

  it('runs daily later today, or tomorrow once the time has passed', () => {
    expect(computeNextRun(daily(9), at(2026, 3, 10, 8, 0))).toBe(at(2026, 3, 10, 9, 0));
    expect(computeNextRun(daily(9), at(2026, 3, 10, 9, 0))).toBe(at(2026, 3, 11, 9, 0));
    expect(computeNextRun(daily(9), at(2026, 3, 10, 23, 59))).toBe(at(2026, 3, 11, 9, 0));
  });

  it('runs hourly at the configured minute', () => {
    const s: AutomationSchedule = { frequency: 'hourly', hour: 0, minute: 30, weekday: 0 };
    expect(computeNextRun(s, at(2026, 3, 10, 8, 10))).toBe(at(2026, 3, 10, 8, 30));
    expect(computeNextRun(s, at(2026, 3, 10, 8, 30))).toBe(at(2026, 3, 10, 9, 30));
  });

  it('runs weekly on the chosen weekday', () => {
    const monday: AutomationSchedule = { frequency: 'weekly', hour: 9, minute: 0, weekday: 1 };
    // 2026-03-10 is a Tuesday → next Monday is the 16th
    expect(computeNextRun(monday, at(2026, 3, 10, 12, 0))).toBe(at(2026, 3, 16, 9, 0));
    // Monday before 9am → same day; after → next week
    expect(computeNextRun(monday, at(2026, 3, 16, 8, 0))).toBe(at(2026, 3, 16, 9, 0));
    expect(computeNextRun(monday, at(2026, 3, 16, 9, 0))).toBe(at(2026, 3, 23, 9, 0));
  });

  it('validates schedules', () => {
    expect(validateSchedule(daily(9))).toBeNull();
    expect(validateSchedule({ ...daily(9), hour: 24 })).toMatch(/Hour/);
    expect(validateSchedule({ ...daily(9), minute: 60 })).toMatch(/Minute/);
    expect(validateSchedule({ frequency: 'weekly', hour: 9, minute: 0, weekday: 7 })).toMatch(
      /day/
    );
    expect(validateSchedule({ frequency: 'monthly' } as unknown as AutomationSchedule)).toMatch(
      /often/
    );
  });
});
