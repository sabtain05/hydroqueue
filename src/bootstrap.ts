import {
  DEFAULT_GLOBAL_KEY,
  DEFAULT_IGNORE_ATTR,
  DEFAULT_PENDING_ATTR,
  normalizeEntry
} from "./shared.js";
import type {
  BootstrapOptions,
  CaptureController,
  HydroQueueStore,
  QueuedEvent
} from "./types.js";

export { DEFAULT_GLOBAL_KEY, DEFAULT_IGNORE_ATTR, DEFAULT_PENDING_ATTR };

export const DEFAULT_SELECTOR =
  "button,a:not([target=_blank]):not([download]),input[type=submit],input[type=button],input[type=reset],input[type=image],input[type=checkbox],input[type=radio],[role=button],[data-hq]";
export const DEFAULT_EVENTS = ["click", "submit", "change"] as const;
export const DEFAULT_MAX_QUEUE_SIZE = 50;

export const BOOTSTRAP_SCRIPT =
  "((d,w)=>{let q=[],p=[],v=['click','submit','change'],s='button,a:not([target=_blank]):not([download]),input[type=submit],input[type=button],input[type=reset],input[type=image],input[type=checkbox],input[type=radio],[role=button],[data-hq]',a='data-hq-',h=e=>{let y=e.type,t=e.target,c=e.composedPath?e.composedPath():[t],l;if(e.defaultPrevented||(y=='click'&&(e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)))return;for(let n of c)if(n&&n.nodeType==1){if(n.hasAttribute(a+'ignore'))return;if(y=='click'&&!l&&n.matches(s))l=n}l=l||(y!='click'&&t&&t.nodeType==1?t:0);if(!l)return;y=='change'||(e.preventDefault(),e.stopImmediatePropagation());l.setAttribute(a+'pending','true');p.includes(l)||p.push(l);let o={e,y,t,el:l,p:[...c],ts:Date.now()},i=q.findIndex(x=>x.y==y&&x.el==l);i<0?q.length<50&&q.push(o):y=='change'&&(q[i]=o)},f=m=>v.forEach(x=>d[m+'EventListener'](x,h,!0));f('add');w.__HQ__={q,p,a:!0,t:Date.now(),d:()=>{w.__HQ__.a=!1;f('remove')}}})(document,window);";

export function createBootstrapScript(options: BootstrapOptions = {}): string {
  const events = options.events ?? DEFAULT_EVENTS;
  const selector = options.selector ?? DEFAULT_SELECTOR;
  const pendingAttr = options.pendingAttr ?? DEFAULT_PENDING_ATTR;
  const ignoreAttr = options.ignoreAttr ?? DEFAULT_IGNORE_ATTR;
  const globalKey = options.globalKey ?? DEFAULT_GLOBAL_KEY;
  const maxQueueSize = Math.max(1, Math.floor(options.maxQueueSize ?? DEFAULT_MAX_QUEUE_SIZE));

  const isDefault =
    selector === DEFAULT_SELECTOR &&
    pendingAttr === DEFAULT_PENDING_ATTR &&
    ignoreAttr === DEFAULT_IGNORE_ATTR &&
    globalKey === DEFAULT_GLOBAL_KEY &&
    maxQueueSize === DEFAULT_MAX_QUEUE_SIZE &&
    events.length === DEFAULT_EVENTS.length &&
    events.every((ev, idx) => ev === DEFAULT_EVENTS[idx]);

  if (isDefault) {
    return BOOTSTRAP_SCRIPT;
  }

  return (
    `((d,w)=>{` +
    `let q=[],p=[],v=${JSON.stringify([...events])},` +
    `s=${JSON.stringify(selector)},` +
    `pa=${JSON.stringify(pendingAttr)},` +
    `ia=${JSON.stringify(ignoreAttr)},` +
    `k=${JSON.stringify(globalKey)},` +
    `mx=${maxQueueSize},` +
    `h=e=>{` +
    `let y=e.type,t=e.target,c=e.composedPath?e.composedPath():[t],l;` +
    `if(e.defaultPrevented||(y=='click'&&(e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)))return;` +
    `for(let n of c)if(n&&n.nodeType==1){if(n.hasAttribute(ia))return;if(y=='click'&&!l&&n.matches(s))l=n}` +
    `l=l||(y!='click'&&t&&t.nodeType==1?t:0);` +
    `if(!l)return;` +
    `y=='change'||(e.preventDefault(),e.stopImmediatePropagation());` +
    `l.setAttribute(pa,'true');p.includes(l)||p.push(l);` +
    `let o={e,y,t,el:l,p:[...c],ts:Date.now()},` +
    `i=q.findIndex(x=>x.y==y&&x.el==l);` +
    `i<0?q.length<mx&&q.push(o):y=='change'&&(q[i]=o)` +
    `},` +
    `f=m=>v.forEach(x=>d[m+'EventListener'](x,h,!0));` +
    `f('add');` +
    `w[k]={q,p,a:!0,t:Date.now(),d:()=>{w[k].a=!1;f('remove')}}` +
    `})(document,window);`
  );
}

function isElementNode(node: unknown): node is Element {
  return (
    typeof node === "object" &&
    node !== null &&
    (node as { nodeType?: unknown }).nodeType === 1
  );
}

export function installCapture(options: BootstrapOptions = {}): CaptureController {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return {
      detach: () => {},
      isActive: () => false,
      getQueue: () => []
    };
  }

  const events = options.events ?? DEFAULT_EVENTS;
  const selector = options.selector ?? DEFAULT_SELECTOR;
  const pendingAttr = options.pendingAttr ?? DEFAULT_PENDING_ATTR;
  const ignoreAttr = options.ignoreAttr ?? DEFAULT_IGNORE_ATTR;
  const globalKey = options.globalKey ?? DEFAULT_GLOBAL_KEY;
  const maxQueueSize = Math.max(1, Math.floor(options.maxQueueSize ?? DEFAULT_MAX_QUEUE_SIZE));

  const win = window as unknown as Record<string, HydroQueueStore | undefined>;
  const existing = win[globalKey];
  if (existing && existing.a) {
    existing.d();
  }

  const queue: QueuedEvent[] = [];
  const pendingElements: Element[] = [];
  let detached = false;

  const handler = (event: Event): void => {
    if (event.defaultPrevented) {
      return;
    }

    const type = event.type;
    if (type === "click") {
      const mouseEvent = event as MouseEvent;
      if (
        mouseEvent.button !== 0 ||
        mouseEvent.metaKey ||
        mouseEvent.ctrlKey ||
        mouseEvent.shiftKey ||
        mouseEvent.altKey
      ) {
        return;
      }
    }

    const rawPath =
      typeof event.composedPath === "function"
        ? event.composedPath()
        : event.target
          ? [event.target]
          : [];

    let interactiveElement: Element | null = null;

    for (let i = 0; i < rawPath.length; i += 1) {
      const node = rawPath[i];
      if (!isElementNode(node)) {
        continue;
      }
      if (typeof node.hasAttribute === "function" && node.hasAttribute(ignoreAttr)) {
        return;
      }
      if (
        type === "click" &&
        !interactiveElement &&
        typeof node.matches === "function" &&
        node.matches(selector)
      ) {
        interactiveElement = node;
      }
    }

    if (!interactiveElement && type !== "click" && isElementNode(event.target)) {
      interactiveElement = event.target;
    }

    if (!interactiveElement) {
      return;
    }

    if (type !== "change") {
      event.preventDefault();
      event.stopImmediatePropagation();
    }

    if (typeof interactiveElement.setAttribute === "function") {
      interactiveElement.setAttribute(pendingAttr, "true");
      if (pendingElements.indexOf(interactiveElement) === -1) {
        pendingElements.push(interactiveElement);
      }
    }

    const entry: QueuedEvent = {
      event,
      type,
      target: event.target,
      element: interactiveElement,
      path: rawPath.slice(),
      timestamp: Date.now()
    };

    for (let i = 0; i < queue.length; i += 1) {
      if (queue[i].type === type && queue[i].element === interactiveElement) {
        if (type === "change") {
          queue[i] = entry;
        }
        return;
      }
    }

    if (queue.length < maxQueueSize) {
      queue.push(entry);
    }
  };

  const listenerOptions: AddEventListenerOptions = { capture: true };
  for (let i = 0; i < events.length; i += 1) {
    document.addEventListener(events[i], handler, listenerOptions);
  }

  const detach = (): void => {
    if (detached) {
      return;
    }
    detached = true;
    store.a = false;
    for (let i = 0; i < events.length; i += 1) {
      document.removeEventListener(events[i], handler, listenerOptions);
    }
  };

  const store: HydroQueueStore = {
    q: queue,
    p: pendingElements,
    a: true,
    t: Date.now(),
    d: detach
  };

  win[globalKey] = store;

  return {
    detach,
    isActive: () => store.a,
    getQueue: () => store.q.map(normalizeEntry)
  };
}
