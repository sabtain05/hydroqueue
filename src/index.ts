export {
  BOOTSTRAP_SCRIPT,
  DEFAULT_EVENTS,
  DEFAULT_GLOBAL_KEY,
  DEFAULT_IGNORE_ATTR,
  DEFAULT_MAX_QUEUE_SIZE,
  DEFAULT_PENDING_ATTR,
  DEFAULT_SELECTOR,
  createBootstrapScript,
  installCapture
} from "./bootstrap.js";

export {
  clearHydrationQueue,
  flushHydrationQueue,
  getHydrationQueue,
  isHydrationQueueActive
} from "./replay.js";

export type {
  BootstrapOptions,
  CaptureController,
  CompactQueuedEvent,
  FlushOptions,
  FlushResult,
  HydroQueueStore,
  QueuedEvent,
  ReplayMode,
  ReplayedEventInfo,
  SkipReason,
  SkippedEventInfo,
  StoredQueueEntry,
  SupportedEventType
} from "./types.js";
