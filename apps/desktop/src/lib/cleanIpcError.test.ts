import { describe, expect, it } from 'vitest';
import { cleanIpcError } from './cleanIpcError';

describe('cleanIpcError', () => {
  it('strips the Electron invoke prefix', () => {
    expect(
      cleanIpcError(
        new Error(
          "Error invoking remote method 'mg:skills:install': Error: Only https://github.com links are supported."
        )
      )
    ).toBe('Only https://github.com links are supported.');
    expect(cleanIpcError(new Error('plain'))).toBe('plain');
  });
});
