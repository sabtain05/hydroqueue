import {
  DEFAULT_GLOBAL_KEY,
  DEFAULT_PENDING_ATTR,
  normalizeEntry
} from "./shared.js";
import type {
  FlushOptions,
  FlushResult,
  HydroQueueStore,
  QueuedEvent,
  ReplayedEventInfo,
  SkippedEventInfo
} from "./types.js";

const DEFAULT_MAX_AGE_MS = 15000;

function getStore(globalKey: string): HydroQueueStore | undefined {
  if (typeof window === "undefined") {
    return undefined;
  }
  return (window as unknown as Record<string, HydroQueueStore | undefined>)[globalKey];
}

function isNodeConnected(target: EventTarget | null): boolean {
  if (!target || typeof target !== "object") {
    return false;
  }
  const node = target as { isConnected?: unknown };
  return typeof node.isConnected === "boolean" ? node.isConnected : true;
}

function isElementDisabled(element: Element): boolean {
  return (
    (element as unknown as { disabled?: unknown }).disabled === true ||
    (typeof element.getAttribute === "function" &&
      element.getAttribute("aria-disabled") === "true")
  );
}

function resolveReplayTarget(entry: QueuedEvent): EventTarget | null {
  for (let i = 0; i < entry.path.length; i += 1) {
    const candidate = entry.path[i];
    if (
      candidate &&
      typeof candidate === "object" &&
      (candidate as { nodeType?: unknown }).nodeType === 1 &&
      isNodeConnected(candidate)
    ) {
      return candidate;
    }
  }
  if (isNodeConnected(entry.element)) {
    return entry.element;
  }
  return isNodeConnected(entry.target) ? entry.target : null;
}

function cloneEventForReplay(entry: QueuedEvent): Event {
  const original = entry.event;
  const baseInit: EventInit = {
    bubbles: true,
    cancelable: entry.type !== "change",
    composed: true
  };

  if (entry.type === "click" && typeof MouseEvent !== "undefined") {
    const m = original as MouseEvent;
    return new MouseEvent("click", {
      ...baseInit,
      view: typeof window !== "undefined" ? window : null,
      detail: typeof m.detail === "number" ? m.detail : 1,
      screenX: typeof m.screenX === "number" ? m.screenX : 0,
      screenY: typeof m.screenY === "number" ? m.screenY : 0,
      clientX: typeof m.clientX === "number" ? m.clientX : 0,
      clientY: typeof m.clientY === "number" ? m.clientY : 0,
      button: typeof m.button === "number" ? m.button : 0,
      buttons: typeof m.buttons === "number" ? m.buttons : 0,
      ctrlKey: Boolean(m.ctrlKey),
      shiftKey: Boolean(m.shiftKey),
      altKey: Boolean(m.altKey),
      metaKey: Boolean(m.metaKey)
    });
  }

  if (entry.type === "submit") {
    const SubmitEventCtor = (globalThis as { SubmitEvent?: typeof SubmitEvent }).SubmitEvent;
    const submitter = (original as { submitter?: HTMLElement | null }).submitter ?? null;
    if (typeof SubmitEventCtor === "function") {
      try {
        return new SubmitEventCtor("submit", {
          ...baseInit,
          submitter: submitter && isNodeConnected(submitter) ? submitter : null
        });
      } catch {
        return new Event("submit", baseInit);
      }
    }
  }

  return new Event(entry.type, baseInit);
}

function clearPendingAttributes(
  store: HydroQueueStore | undefined,
  pendingAttr: string,
  cleanAllPending: boolean
): number {
  const cleared = new Set<Element>();

  if (store && Array.isArray(store.p)) {
    for (let i = 0; i < store.p.length; i += 1) {
      const el = store.p[i];
      if (el && typeof el.removeAttribute === "function") {
        if (typeof el.hasAttribute !== "function" || el.hasAttribute(pendingAttr)) {
          el.removeAttribute(pendingAttr);
          cleared.add(el);
        }
      }
    }
    store.p.length = 0;
  }

  if (
    cleanAllPending &&
    typeof document !== "undefined" &&
    typeof document.querySelectorAll === "function"
  ) {
    const strayNodes = document.querySelectorAll(`[${pendingAttr}]`);
    for (let i = 0; i < strayNodes.length; i += 1) {
      const el = strayNodes[i];
      if (el && typeof el.removeAttribute === "function") {
        el.removeAttribute(pendingAttr);
        cleared.add(el);
      }
    }
  }

  return cleared.size;
}

function scheduleReplay(mode: "sync" | "microtask" | "raf", task: () => void): void {
  if (mode === "microtask") {
    if (typeof queueMicrotask === "function") {
      queueMicrotask(task);
    } else {
      Promise.resolve().then(task);
    }
    return;
  }
  if (mode === "raf" && typeof requestAnimationFrame === "function") {
    requestAnimationFrame(() => task());
    return;
  }
  task();
}

export function flushHydrationQueue(options: FlushOptions = {}): FlushResult {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return {
      replayed: [],
      skipped: [],
      clearedPendingCount: 0,
      totalCaptured: 0
    };
  }

  const globalKey = options.globalKey ?? DEFAULT_GLOBAL_KEY;
  const pendingAttr = options.pendingAttr ?? DEFAULT_PENDING_ATTR;
  const maxAgeMs = options.maxAgeMs ?? DEFAULT_MAX_AGE_MS;
  const cleanAllPending = options.cleanAllPending ?? true;
  const mode = options.mode ?? "sync";

  const store = getStore(globalKey);
  if (store && typeof store.d === "function") {
    store.d();
  }

  const clearedPendingCount = clearPendingAttributes(store, pendingAttr, cleanAllPending);

  if (!store || !Array.isArray(store.q) || store.q.length === 0) {
    return {
      replayed: [],
      skipped: [],
      clearedPendingCount,
      totalCaptured: 0
    };
  }

  const entries = store.q.splice(0, store.q.length).map(normalizeEntry);
  const replayed: ReplayedEventInfo[] = [];
  const skipped: SkippedEventInfo[] = [];
  const now = Date.now();

  const recordSkip = (entry: QueuedEvent, reason: SkippedEventInfo["reason"], error?: unknown) => {
    const info: SkippedEventInfo = error === undefined ? { entry, reason } : { entry, reason, error };
    skipped.push(info);
    options.onSkip?.(info);
  };

  const execute = (): void => {
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];

      if (maxAgeMs > 0 && Number.isFinite(maxAgeMs) && now - entry.timestamp > maxAgeMs) {
        recordSkip(entry, "expired");
        continue;
      }

      if (options.filter && !options.filter(entry)) {
        recordSkip(entry, "filtered");
        continue;
      }

      const dispatchTarget = resolveReplayTarget(entry);
      if (!dispatchTarget || typeof (dispatchTarget as EventTarget).dispatchEvent !== "function") {
        recordSkip(entry, "disconnected");
        continue;
      }

      if (
        isElementDisabled(entry.element) ||
        ((dispatchTarget as { nodeType?: unknown }).nodeType === 1 &&
          isElementDisabled(dispatchTarget as Element))
      ) {
        recordSkip(entry, "disabled");
        continue;
      }

      try {
        const replayedEvent = cloneEventForReplay(entry);
        dispatchTarget.dispatchEvent(replayedEvent);
        const info: ReplayedEventInfo = {
          entry,
          dispatchedTarget: dispatchTarget,
          replayedEvent
        };
        replayed.push(info);
        options.onReplay?.(info);
      } catch (error) {
        recordSkip(entry, "error", error);
      }
    }
  };

  scheduleReplay(mode, execute);

  return {
    replayed,
    skipped,
    clearedPendingCount,
    totalCaptured: entries.length
  };
}

export function clearHydrationQueue(
  options: Pick<FlushOptions, "globalKey" | "pendingAttr" | "cleanAllPending"> = {}
): number {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return 0;
  }

  const globalKey = options.globalKey ?? DEFAULT_GLOBAL_KEY;
  const pendingAttr = options.pendingAttr ?? DEFAULT_PENDING_ATTR;
  const cleanAllPending = options.cleanAllPending ?? true;

  const store = getStore(globalKey);
  if (store && typeof store.d === "function") {
    store.d();
  }

  clearPendingAttributes(store, pendingAttr, cleanAllPending);

  if (!store || !Array.isArray(store.q)) {
    return 0;
  }

  const count = store.q.length;
  store.q.length = 0;
  return count;
}

export function getHydrationQueue(globalKey: string = DEFAULT_GLOBAL_KEY): readonly QueuedEvent[] {
  const store = getStore(globalKey);
  return store && Array.isArray(store.q) ? store.q.map(normalizeEntry) : [];
}

export function isHydrationQueueActive(globalKey: string = DEFAULT_GLOBAL_KEY): boolean {
  const store = getStore(globalKey);
  return Boolean(store && store.a);
}
