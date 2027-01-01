import { afterEach } from 'vitest';
import { resetAuditStateForTests } from '../src/audit.js';
import { resetLifecycleStateForTests } from '../src/lifecycle.js';
import { resetTrackedResourcesForTests } from '../src/registry.js';

afterEach(() => {
  resetAuditStateForTests();
  resetLifecycleStateForTests();
  resetTrackedResourcesForTests();
  if (typeof window !== 'undefined') {
    window.onunload = null;
    window.onbeforeunload = null;
  }
});
