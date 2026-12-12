import { describe, expect, it } from 'vitest';
import * as shared from './index.js';

describe('shared constants', () => {
  it('defines product name and imposes no account cap', () => {
    expect(shared.APP_NAME).toBe('MultiGravity');
    expect('MAX_ACCOUNTS' in shared).toBe(false);
  });
});
