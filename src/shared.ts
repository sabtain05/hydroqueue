import type { CompactQueuedEvent, QueuedEvent, StoredQueueEntry } from "./types.js";

export const DEFAULT_GLOBAL_KEY = "__HQ__";
export const DEFAULT_PENDING_ATTR = "data-hq-pending";
export const DEFAULT_IGNORE_ATTR = "data-hq-ignore";

export function normalizeEntry(entry: StoredQueueEntry): QueuedEvent {
  if ("event" in entry) {
    return entry;
  }
  const compact = entry as CompactQueuedEvent;
  return {
    event: compact.e,
    type: compact.y,
    target: compact.t,
    element: compact.el,
    path: compact.p,
    timestamp: compact.ts
  };
}
