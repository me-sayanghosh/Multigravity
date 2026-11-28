import type { MultiGravityBridge } from '@multigravity/shared';

declare global {
  interface Window {
    multigravity?: MultiGravityBridge;
  }
}

export {};
