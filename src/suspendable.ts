import { isBrowser } from './env.js';
import { onPageHide, onRestore } from './lifecycle.js';
import { trackResource, type TrackedResourceKind } from './registry.js';

export interface SuspendableHooks {
  suspend: () => void;
  resume: () => void;
}

export interface Suspendable extends SuspendableHooks {
  dispose: () => void;
}

export function suspendable(
  hooks: SuspendableHooks,
  tracking?: { kind: TrackedResourceKind; id: string; isOpen: () => boolean },
): Suspendable {
  if (!isBrowser()) {
    return {
      suspend: hooks.suspend,
      resume: hooks.resume,
      dispose: () => undefined,
    };
  }

  const untrack = tracking ? trackResource(tracking) : () => undefined;
  const unsubHide = onPageHide(() => {
    hooks.suspend();
  });
  const unsubRestore = onRestore(() => {
    hooks.resume();
  });

  return {
    suspend: hooks.suspend,
    resume: hooks.resume,
    dispose: () => {
      unsubHide();
      unsubRestore();
      untrack();
    },
  };
}
