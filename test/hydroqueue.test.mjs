import test from "node:test";
import assert from "node:assert/strict";
import {
  BOOTSTRAP_SCRIPT,
  clearHydrationQueue,
  createBootstrapScript,
  flushHydrationQueue,
  getHydrationQueue,
  installCapture,
  isHydrationQueueActive
} from "../dist/index.mjs";

class MockEvent {
  constructor(type, init = {}) {
    this.type = type;
    this.bubbles = Boolean(init.bubbles);
    this.cancelable = Boolean(init.cancelable);
    this.composed = Boolean(init.composed);
    this.defaultPrevented = false;
    this.immediateStopped = false;
    this.target = init.target ?? null;
    this.button = init.button ?? 0;
    this.buttons = init.buttons ?? 0;
    this.metaKey = Boolean(init.metaKey);
    this.ctrlKey = Boolean(init.ctrlKey);
    this.shiftKey = Boolean(init.shiftKey);
    this.altKey = Boolean(init.altKey);
    this.clientX = init.clientX ?? 0;
    this.clientY = init.clientY ?? 0;
    this.screenX = init.screenX ?? 0;
    this.screenY = init.screenY ?? 0;
    this.detail = init.detail ?? 1;
    this._activePath = [];
  }

  preventDefault() {
    if (this.cancelable) {
      this.defaultPrevented = true;
    }
  }

  stopImmediatePropagation() {
    this.immediateStopped = true;
  }

  composedPath() {
    return this._activePath.slice();
  }
}

class MockMouseEvent extends MockEvent {
  constructor(type, init = {}) {
    super(type, init);
  }
}

class MockElement {
  constructor(tagName, attrs = {}, doc = null) {
    this.nodeType = 1;
    this.tagName = tagName.toUpperCase();
    this.attributes = new Map(Object.entries(attrs));
    this.parentNode = null;
    this.children = [];
    this.shadowRoot = null;
    this.host = null;
    this.isConnected = true;
    this.disabled = Boolean(attrs.disabled);
    this.type = attrs.type ?? "";
    this.target = attrs.target ?? "";
    this.listeners = new Map();
    this.ownerDocument = doc;
  }

  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  attachShadow() {
    const root = new MockShadowRoot(this);
    this.shadowRoot = root;
    return root;
  }

  getAttribute(name) {
    return this.attributes.has(name) ? this.attributes.get(name) : null;
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }

  removeAttribute(name) {
    this.attributes.delete(name);
  }

  hasAttribute(name) {
    return this.attributes.has(name);
  }

  matches(selector) {
    const parts = selector.split(",").map((s) => s.trim());
    for (const part of parts) {
      if (matchSingleSelector(this, part)) {
        return true;
      }
    }
    return false;
  }

  addEventListener(type, fn) {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, []);
    }
    this.listeners.get(type).push(fn);
  }

  dispatchEvent(event) {
    if (!event.target) {
      event.target = this;
    }
    const path = buildPath(this, this.ownerDocument);
    event._activePath = path;

    if (this.ownerDocument) {
      const cap = this.ownerDocument.captureListeners.get(event.type) ?? [];
      for (const fn of cap.slice()) {
        fn(event);
        if (event.immediateStopped) {
          event._activePath = [];
          return !event.defaultPrevented;
        }
      }
    }

    for (const node of path) {
      if (node.listeners && node.listeners.has(event.type)) {
        for (const fn of node.listeners.get(event.type).slice()) {
          fn(event);
          if (event.immediateStopped) {
            event._activePath = [];
            return !event.defaultPrevented;
          }
        }
      }
      if (!event.bubbles) {
        break;
      }
    }

    event._activePath = [];
    return !event.defaultPrevented;
  }
}

class MockShadowRoot {
  constructor(host) {
    this.nodeType = 11;
    this.host = host;
    this.children = [];
  }

  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }
}

class MockDocument {
  constructor() {
    this.nodeType = 9;
    this.captureListeners = new Map();
    this.listeners = new Map();
    this.elements = [];
  }

  createElement(tagName, attrs = {}) {
    const el = new MockElement(tagName, attrs, this);
    this.elements.push(el);
    return el;
  }

  addEventListener(type, fn, opts) {
    const isCapture = typeof opts === "boolean" ? opts : Boolean(opts && opts.capture);
    const map = isCapture ? this.captureListeners : this.listeners;
    if (!map.has(type)) {
      map.set(type, []);
    }
    map.get(type).push(fn);
  }

  removeEventListener(type, fn, opts) {
    const isCapture = typeof opts === "boolean" ? opts : Boolean(opts && opts.capture);
    const map = isCapture ? this.captureListeners : this.listeners;
    const list = map.get(type);
    if (!list) return;
    const idx = list.indexOf(fn);
    if (idx !== -1) {
      list.splice(idx, 1);
    }
  }

  querySelectorAll(selector) {
    const attrMatch = selector.match(/^\[([^\]]+)\]$/);
    if (attrMatch) {
      const attr = attrMatch[1];
      return this.elements.filter((el) => el.isConnected && el.hasAttribute(attr));
    }
    return this.elements.filter((el) => el.isConnected && el.matches(selector));
  }
}

function matchSingleSelector(el, sel) {
  if (sel === "button") return el.tagName === "BUTTON";
  if (sel === "[role=button]" || sel === '[role="button"]') {
    return el.getAttribute("role") === "button";
  }
  if (sel === "[data-hq]") return el.hasAttribute("data-hq");
  if (sel.startsWith("a:not(")) {
    if (el.tagName !== "A") return false;
    if (el.target === "_blank" || el.getAttribute("target") === "_blank") return false;
    if (el.hasAttribute("download")) return false;
    return true;
  }
  if (sel.startsWith("input[type=")) {
    const m = sel.match(/^input\[type=([^\]]+)\]$/);
    return el.tagName === "INPUT" && Boolean(m) && el.type.toLowerCase() === m[1].toLowerCase();
  }
  if (sel.startsWith("[") && sel.endsWith("]")) {
    return el.hasAttribute(sel.slice(1, -1));
  }
  return el.tagName === sel.toUpperCase();
}

function buildPath(target, doc) {
  const path = [];
  let current = target;
  while (current) {
    path.push(current);
    if (current.parentNode) {
      current = current.parentNode;
    } else if (current.host) {
      current = current.host;
    } else {
      current = null;
    }
  }
  if (doc) {
    path.push(doc);
  }
  return path;
}

function setupMockEnv() {
  const doc = new MockDocument();
  const win = {};
  globalThis.document = doc;
  globalThis.window = win;
  globalThis.Event = MockEvent;
  globalThis.MouseEvent = MockMouseEvent;
  return { doc, win };
}

function teardownMockEnv() {
  delete globalThis.document;
  delete globalThis.window;
}

test("SSR safety when window and document are undefined", () => {
  teardownMockEnv();
  const result = flushHydrationQueue();
  assert.deepEqual(result, {
    replayed: [],
    skipped: [],
    clearedPendingCount: 0,
    totalCaptured: 0
  });
  assert.equal(clearHydrationQueue(), 0);
  assert.deepEqual(getHydrationQueue(), []);
  assert.equal(isHydrationQueueActive(), false);
  const ctrl = installCapture();
  assert.equal(ctrl.isActive(), false);
  assert.deepEqual(ctrl.getQueue(), []);
  ctrl.detach();
});

test("inline BOOTSTRAP_SCRIPT captures clicks, sets data-hq-pending, deduplicates rage clicks, and replays cleanly", () => {
  const { doc, win } = setupMockEnv();
  try {
    new Function("document", "window", BOOTSTRAP_SCRIPT)(doc, win);
    assert.equal(isHydrationQueueActive(), true);

    const btn = doc.createElement("button");
    const e1 = new MockMouseEvent("click", { bubbles: true, cancelable: true, clientX: 42, clientY: 84 });
    const e2 = new MockMouseEvent("click", { bubbles: true, cancelable: true, clientX: 43, clientY: 85 });
    const e3 = new MockMouseEvent("click", { bubbles: true, cancelable: true, clientX: 44, clientY: 86 });

    btn.dispatchEvent(e1);
    btn.dispatchEvent(e2);
    btn.dispatchEvent(e3);

    assert.equal(e1.defaultPrevented, true);
    assert.equal(e1.immediateStopped, true);
    assert.equal(btn.getAttribute("data-hq-pending"), "true");
    assert.equal(getHydrationQueue().length, 1);

    const received = [];
    btn.addEventListener("click", (ev) => {
      received.push({ clientX: ev.clientX, clientY: ev.clientY, composed: ev.composed });
    });

    const result = flushHydrationQueue();
    assert.equal(isHydrationQueueActive(), false);
    assert.equal(btn.hasAttribute("data-hq-pending"), false);
    assert.equal(result.totalCaptured, 1);
    assert.equal(result.replayed.length, 1);
    assert.equal(result.skipped.length, 0);
    assert.equal(result.clearedPendingCount, 1);
    assert.deepEqual(received, [{ clientX: 42, clientY: 84, composed: true }]);
  } finally {
    teardownMockEnv();
  }
});

test("chronological replay order across multiple distinct buttons", () => {
  const { doc, win } = setupMockEnv();
  try {
    new Function("document", "window", BOOTSTRAP_SCRIPT)(doc, win);

    const btnA = doc.createElement("button");
    const btnB = doc.createElement("div", { role: "button" });
    const btnC = doc.createElement("span", { "data-hq": "" });

    btnA.dispatchEvent(new MockMouseEvent("click", { bubbles: true, cancelable: true }));
    btnB.dispatchEvent(new MockMouseEvent("click", { bubbles: true, cancelable: true }));
    btnA.dispatchEvent(new MockMouseEvent("click", { bubbles: true, cancelable: true }));
    btnC.dispatchEvent(new MockMouseEvent("click", { bubbles: true, cancelable: true }));

    const order = [];
    btnA.addEventListener("click", () => order.push("A"));
    btnB.addEventListener("click", () => order.push("B"));
    btnC.addEventListener("click", () => order.push("C"));

    const result = flushHydrationQueue();
    assert.equal(result.replayed.length, 3);
    assert.deepEqual(order, ["A", "B", "C"]);
  } finally {
    teardownMockEnv();
  }
});

test("ignores modified clicks, middle-clicks, target=_blank, download links, text inputs, and data-hq-ignore subtrees", () => {
  const { doc, win } = setupMockEnv();
  try {
    new Function("document", "window", BOOTSTRAP_SCRIPT)(doc, win);

    const btn = doc.createElement("button");
    btn.dispatchEvent(new MockMouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true }));
    btn.dispatchEvent(new MockMouseEvent("click", { bubbles: true, cancelable: true, metaKey: true }));
    btn.dispatchEvent(new MockMouseEvent("click", { bubbles: true, cancelable: true, shiftKey: true }));
    btn.dispatchEvent(new MockMouseEvent("click", { bubbles: true, cancelable: true, altKey: true }));
    btn.dispatchEvent(new MockMouseEvent("click", { bubbles: true, cancelable: true, button: 1 }));

    const blankLink = doc.createElement("a", { target: "_blank" });
    blankLink.dispatchEvent(new MockMouseEvent("click", { bubbles: true, cancelable: true }));

    const downloadLink = doc.createElement("a", { download: "" });
    downloadLink.dispatchEvent(new MockMouseEvent("click", { bubbles: true, cancelable: true }));

    const textInput = doc.createElement("input", { type: "text" });
    textInput.dispatchEvent(new MockMouseEvent("click", { bubbles: true, cancelable: true }));

    const ignoredWrapper = doc.createElement("div", { "data-hq-ignore": "" });
    const ignoredBtn = doc.createElement("button");
    ignoredWrapper.appendChild(ignoredBtn);
    ignoredBtn.dispatchEvent(new MockMouseEvent("click", { bubbles: true, cancelable: true }));

    assert.equal(getHydrationQueue().length, 0);
    assert.equal(btn.hasAttribute("data-hq-pending"), false);
    assert.equal(ignoredBtn.hasAttribute("data-hq-pending"), false);
  } finally {
    teardownMockEnv();
  }
});

test("preserves composedPath across Shadow DOM and replays onto shadow target", () => {
  const { doc, win } = setupMockEnv();
  try {
    new Function("document", "window", BOOTSTRAP_SCRIPT)(doc, win);

    const host = doc.createElement("x-cart-button");
    const shadow = host.attachShadow();
    const shadowBtn = doc.createElement("button");
    const icon = doc.createElement("svg");
    shadowBtn.appendChild(icon);
    shadow.appendChild(shadowBtn);

    icon.dispatchEvent(new MockMouseEvent("click", { bubbles: true, cancelable: true, composed: true }));

    assert.equal(shadowBtn.getAttribute("data-hq-pending"), "true");
    const queued = getHydrationQueue();
    assert.equal(queued.length, 1);
    assert.equal(queued[0].path[0], icon);
    assert.equal(queued[0].element, shadowBtn);

    let shadowClicks = 0;
    let hostClicks = 0;
    shadowBtn.addEventListener("click", () => {
      shadowClicks += 1;
    });
    host.addEventListener("click", () => {
      hostClicks += 1;
    });

    const result = flushHydrationQueue();
    assert.equal(result.replayed.length, 1);
    assert.equal(result.replayed[0].dispatchedTarget, icon);
    assert.equal(shadowClicks, 1);
    assert.equal(hostClicks, 1);
  } finally {
    teardownMockEnv();
  }
});

test("falls back to interactive element when inner leaf node is replaced during hydration", () => {
  const { doc, win } = setupMockEnv();
  try {
    installCapture();

    const btn = doc.createElement("button");
    const oldIcon = doc.createElement("span");
    btn.appendChild(oldIcon);

    oldIcon.dispatchEvent(new MockMouseEvent("click", { bubbles: true, cancelable: true }));
    oldIcon.isConnected = false;

    let clicked = 0;
    btn.addEventListener("click", () => {
      clicked += 1;
    });

    const result = flushHydrationQueue();
    assert.equal(result.replayed.length, 1);
    assert.equal(result.replayed[0].dispatchedTarget, btn);
    assert.equal(clicked, 1);
  } finally {
    teardownMockEnv();
  }
});

test("captures submit with preventDefault and change without preventDefault while keeping latest change", () => {
  const { doc, win } = setupMockEnv();
  try {
    new Function("document", "window", BOOTSTRAP_SCRIPT)(doc, win);

    const form = doc.createElement("form");
    const select = doc.createElement("select");
    form.appendChild(select);

    const change1 = new MockEvent("change", { bubbles: true, cancelable: false });
    const change2 = new MockEvent("change", { bubbles: true, cancelable: false });
    const submit = new MockEvent("submit", { bubbles: true, cancelable: true });

    select.dispatchEvent(change1);
    select.dispatchEvent(change2);
    form.dispatchEvent(submit);

    assert.equal(change1.defaultPrevented, false);
    assert.equal(submit.defaultPrevented, true);
    assert.equal(getHydrationQueue().length, 2);
    assert.equal(getHydrationQueue()[0].event, change2);

    const log = [];
    select.addEventListener("change", () => log.push("change"));
    form.addEventListener("submit", () => log.push("submit"));

    const result = flushHydrationQueue();
    assert.equal(result.replayed.length, 2);
    assert.deepEqual(log, ["change", "submit"]);
  } finally {
    teardownMockEnv();
  }
});

test("skips disconnected, disabled, expired, and filtered events with accurate reasons", () => {
  const { doc, win } = setupMockEnv();
  try {
    installCapture();

    const detachedBtn = doc.createElement("button");
    const disabledBtn = doc.createElement("button");
    const ariaDisabledBtn = doc.createElement("button");
    const filteredBtn = doc.createElement("button");
    const expiredBtn = doc.createElement("button");

    detachedBtn.dispatchEvent(new MockMouseEvent("click", { bubbles: true, cancelable: true }));
    disabledBtn.dispatchEvent(new MockMouseEvent("click", { bubbles: true, cancelable: true }));
    ariaDisabledBtn.dispatchEvent(new MockMouseEvent("click", { bubbles: true, cancelable: true }));
    filteredBtn.dispatchEvent(new MockMouseEvent("click", { bubbles: true, cancelable: true }));
    expiredBtn.dispatchEvent(new MockMouseEvent("click", { bubbles: true, cancelable: true }));

    detachedBtn.isConnected = false;
    disabledBtn.disabled = true;
    ariaDisabledBtn.setAttribute("aria-disabled", "true");
    win.__HQ__.q[4].timestamp = Date.now() - 20000;

    const reasons = [];
    const result = flushHydrationQueue({
      maxAgeMs: 10000,
      filter: (entry) => entry.element !== filteredBtn,
      onSkip: (info) => reasons.push(info.reason)
    });

    assert.equal(result.replayed.length, 0);
    assert.equal(result.skipped.length, 5);
    assert.deepEqual(reasons, ["disconnected", "disabled", "disabled", "filtered", "expired"]);
  } finally {
    teardownMockEnv();
  }
});

test("supports microtask replay mode and custom createBootstrapScript options", async () => {
  const { doc, win } = setupMockEnv();
  try {
    const customScript = createBootstrapScript({
      globalKey: "__CUSTOM_HQ__",
      pendingAttr: "data-busy",
      ignoreAttr: "data-skip"
    });
    new Function("document", "window", customScript)(doc, win);

    const btn = doc.createElement("button");
    const skippedBtn = doc.createElement("button", { "data-skip": "" });

    btn.dispatchEvent(new MockMouseEvent("click", { bubbles: true, cancelable: true }));
    skippedBtn.dispatchEvent(new MockMouseEvent("click", { bubbles: true, cancelable: true }));

    assert.equal(btn.getAttribute("data-busy"), "true");
    assert.equal(getHydrationQueue("__CUSTOM_HQ__").length, 1);

    let fired = 0;
    btn.addEventListener("click", () => {
      fired += 1;
    });

    flushHydrationQueue({
      globalKey: "__CUSTOM_HQ__",
      pendingAttr: "data-busy",
      mode: "microtask"
    });

    assert.equal(fired, 0);
    await Promise.resolve();
    assert.equal(fired, 1);
    assert.equal(btn.hasAttribute("data-busy"), false);
  } finally {
    teardownMockEnv();
  }
});

test("clearHydrationQueue detaches, removes pending attributes, and discards events", () => {
  const { doc, win } = setupMockEnv();
  try {
    installCapture();
    const btn = doc.createElement("button");
    btn.dispatchEvent(new MockMouseEvent("click", { bubbles: true, cancelable: true }));

    assert.equal(btn.getAttribute("data-hq-pending"), "true");
    const discarded = clearHydrationQueue();
    assert.equal(discarded, 1);
    assert.equal(isHydrationQueueActive(), false);
    assert.equal(btn.hasAttribute("data-hq-pending"), false);
    assert.equal(getHydrationQueue().length, 0);
  } finally {
    teardownMockEnv();
  }
});
