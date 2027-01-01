import { hintForReason, categorizeReason, type ReasonCategory } from './hints.js';
import { getNavigationEntry } from './navigation.js';
import { wasRestored } from './lifecycle.js';

export interface NormalizedNotRestoredReasons {
  url: string | null;
  src: string | null;
  id: string | null;
  name: string | null;
  reasons: string[] | null;
  children: NormalizedNotRestoredReasons[];
  blocked: boolean | null;
}

export interface FlattenedReason {
  reason: string;
  category: ReasonCategory;
  hint: string;
  path: string[];
  url: string | null;
  src: string | null;
  id: string | null;
  name: string | null;
}

export interface ReasonSummaryGroup {
  category: ReasonCategory;
  count: number;
  reasons: string[];
  hints: string[];
}

export interface NotRestoredReasonsResult {
  supported: boolean;
  restored: boolean;
  tree: NormalizedNotRestoredReasons | null;
  flattened: FlattenedReason[];
  masked: boolean;
  summarize: () => ReasonSummaryGroup[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readNullableString(value: unknown): string | null {
  if (typeof value === 'string') {
    return value;
  }
  return null;
}

function unwrapJson(value: unknown): unknown {
  if (isRecord(value) && typeof value.toJSON === 'function') {
    try {
      return (value.toJSON as () => unknown)();
    } catch {
      return value;
    }
  }
  return value;
}

function readReasonList(value: unknown): string[] | null {
  if (value === null) {
    return null;
  }
  if (!Array.isArray(value)) {
    return [];
  }
  const reasons: string[] = [];
  for (const item of value) {
    if (typeof item === 'string' && item.length > 0) {
      reasons.push(item);
      continue;
    }
    if (isRecord(item) && typeof item.reason === 'string' && item.reason.length > 0) {
      reasons.push(item.reason);
    }
  }
  return reasons;
}

function frameLabel(node: NormalizedNotRestoredReasons, index: number): string {
  if (node.id) {
    return `#${node.id}`;
  }
  if (node.name) {
    return `[name=${node.name}]`;
  }
  if (node.src) {
    return node.src;
  }
  return `iframe[${index}]`;
}

export function normalizeNotRestoredReasons(raw: unknown): NormalizedNotRestoredReasons | null {
  const value = unwrapJson(raw);
  if (!isRecord(value)) {
    return null;
  }

  const childrenRaw = unwrapJson(value.children);
  const children: NormalizedNotRestoredReasons[] = [];
  if (Array.isArray(childrenRaw)) {
    for (const child of childrenRaw) {
      const normalizedChild = normalizeNotRestoredReasons(child);
      if (normalizedChild) {
        children.push(normalizedChild);
      }
    }
  }

  const reasons = readReasonList(value.reasons);
  const blocked = typeof value.blocked === 'boolean' ? value.blocked : null;

  return {
    url: readNullableString(value.url),
    src: readNullableString(value.src),
    id: readNullableString(value.id),
    name: readNullableString(value.name),
    reasons,
    children,
    blocked,
  };
}

function collectFlattened(
  node: NormalizedNotRestoredReasons,
  path: string[],
  out: FlattenedReason[],
): void {
  const reasons = node.reasons ?? [];
  for (const reason of reasons) {
    out.push({
      reason,
      category: categorizeReason(reason),
      hint: hintForReason(reason),
      path,
      url: node.url,
      src: node.src,
      id: node.id,
      name: node.name,
    });
  }

  if (node.reasons === null) {
    out.push({
      reason: 'masked',
      category: 'masked',
      hint: hintForReason('masked'),
      path,
      url: node.url,
      src: node.src,
      id: node.id,
      name: node.name,
    });
  }

  node.children.forEach((child, index) => {
    collectFlattened(child, [...path, frameLabel(child, index)], out);
  });
}

function treeIsMasked(node: NormalizedNotRestoredReasons): boolean {
  if (node.reasons === null) {
    return true;
  }
  if (node.reasons.includes('masked')) {
    return true;
  }
  return node.children.some((child) => treeIsMasked(child));
}

export function summarizeReasons(flattened: FlattenedReason[]): ReasonSummaryGroup[] {
  const groups = new Map<ReasonCategory, ReasonSummaryGroup>();
  for (const item of flattened) {
    const existing = groups.get(item.category);
    if (!existing) {
      groups.set(item.category, {
        category: item.category,
        count: 1,
        reasons: [item.reason],
        hints: [item.hint],
      });
      continue;
    }
    existing.count += 1;
    if (!existing.reasons.includes(item.reason)) {
      existing.reasons.push(item.reason);
    }
    if (!existing.hints.includes(item.hint)) {
      existing.hints.push(item.hint);
    }
  }
  return [...groups.values()];
}

function unsupportedResult(): NotRestoredReasonsResult {
  const flattened: FlattenedReason[] = [];
  return {
    supported: false,
    restored: wasRestored(),
    tree: null,
    flattened,
    masked: false,
    summarize: () => summarizeReasons(flattened),
  };
}

function isNotRestoredReasonsSupported(entry: ReturnType<typeof getNavigationEntry>): boolean {
  if (
    typeof PerformanceNavigationTiming !== 'undefined' &&
    'notRestoredReasons' in PerformanceNavigationTiming.prototype
  ) {
    return true;
  }
  if (!entry) {
    return false;
  }
  return 'notRestoredReasons' in entry;
}

export function getNotRestoredReasons(): NotRestoredReasonsResult {
  const entry = getNavigationEntry();
  if (!isNotRestoredReasonsSupported(entry)) {
    return unsupportedResult();
  }

  const raw = entry?.notRestoredReasons ?? null;
  if (raw == null) {
    const flattened: FlattenedReason[] = [];
    return {
      supported: true,
      restored: wasRestored(),
      tree: null,
      flattened,
      masked: false,
      summarize: () => summarizeReasons(flattened),
    };
  }

  const tree = normalizeNotRestoredReasons(raw);
  const flattened: FlattenedReason[] = [];
  if (tree) {
    collectFlattened(tree, [], flattened);
  }

  return {
    supported: true,
    restored: wasRestored(),
    tree,
    flattened,
    masked: tree ? treeIsMasked(tree) : false,
    summarize: () => summarizeReasons(flattened),
  };
}
