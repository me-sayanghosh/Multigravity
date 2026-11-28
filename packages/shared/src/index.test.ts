import { describe, expect, it } from 'vitest';
import { APP_NAME, MAX_ACCOUNTS } from './index.js';

describe('shared constants', () => {
  it('defines product name and 6-account cap', () => {
    expect(APP_NAME).toBe('Multi-Gravity');
    expect(MAX_ACCOUNTS).toBe(6);
  });
});
