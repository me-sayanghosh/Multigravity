import { getErrorMessage } from '@multigravity/shared';

/** Electron prefixes rejected invoke() calls with "Error invoking remote method '…': Error: " — hide that noise. */
export function cleanIpcError(err: unknown): string {
  return getErrorMessage(err).replace(/^Error invoking remote method '[^']*':\s*(Error:\s*)?/, '');
}
