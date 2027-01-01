export type TrackedResourceKind = 'websocket' | 'broadcastchannel' | 'indexeddb' | 'custom';

export interface TrackedResource {
  kind: TrackedResourceKind;
  id: string;
  isOpen: () => boolean;
}

export interface TrackedResourceSnapshot {
  kind: TrackedResourceKind;
  id: string;
  open: boolean;
}

const resources = new Set<TrackedResource>();

export function trackResource(resource: TrackedResource): () => void {
  resources.add(resource);
  return () => {
    resources.delete(resource);
  };
}

export function listTrackedResources(): TrackedResourceSnapshot[] {
  return [...resources].map((resource) => ({
    kind: resource.kind,
    id: resource.id,
    open: resource.isOpen(),
  }));
}

export function resetTrackedResourcesForTests(): void {
  resources.clear();
}
