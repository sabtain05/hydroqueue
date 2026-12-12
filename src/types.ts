export type SupportedEventType = "click" | "submit" | "change" | (string & {});

export interface QueuedEvent {
  readonly event: Event;
  readonly type: string;
  readonly target: EventTarget | null;
  readonly element: Element;
  readonly path: readonly EventTarget[];
  readonly timestamp: number;
}

export interface CompactQueuedEvent {
  readonly e: Event;
  readonly y: string;
  readonly t: EventTarget | null;
  readonly el: Element;
  readonly p: readonly EventTarget[];
  readonly ts: number;
}

export type StoredQueueEntry = QueuedEvent | CompactQueuedEvent;

export interface HydroQueueStore {
  q: StoredQueueEntry[];
  p: Element[];
  d: () => void;
  a: boolean;
  t: number;
}

export interface BootstrapOptions {
  readonly events?: readonly SupportedEventType[];
  readonly selector?: string;
  readonly pendingAttr?: string;
  readonly ignoreAttr?: string;
  readonly globalKey?: string;
  readonly maxQueueSize?: number;
}

export interface CaptureController {
  readonly detach: () => void;
  readonly isActive: () => boolean;
  readonly getQueue: () => readonly QueuedEvent[];
}

export type ReplayMode = "sync" | "microtask" | "raf";

export type SkipReason =
  | "disconnected"
  | "disabled"
  | "expired"
  | "filtered"
  | "error";

export interface ReplayedEventInfo {
  readonly entry: QueuedEvent;
  readonly dispatchedTarget: EventTarget;
  readonly replayedEvent: Event;
}

export interface SkippedEventInfo {
  readonly entry: QueuedEvent;
  readonly reason: SkipReason;
  readonly error?: unknown;
}

export interface FlushOptions {
  readonly globalKey?: string;
  readonly pendingAttr?: string;
  readonly maxAgeMs?: number;
  readonly cleanAllPending?: boolean;
  readonly mode?: ReplayMode;
  readonly filter?: (entry: QueuedEvent) => boolean;
  readonly onReplay?: (info: ReplayedEventInfo) => void;
  readonly onSkip?: (info: SkippedEventInfo) => void;
}

export interface FlushResult {
  readonly replayed: readonly ReplayedEventInfo[];
  readonly skipped: readonly SkippedEventInfo[];
  readonly clearedPendingCount: number;
  readonly totalCaptured: number;
}
