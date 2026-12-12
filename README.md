# hydroqueue

Zero-dependency, framework-agnostic pre-hydration DOM event capture and replay engine for SSR applications (Next.js, React, Nuxt, SvelteKit, Astro, Web Components).

Eliminate the **Pre-Hydration Dead Zone**: capture early `click`, `submit`, and `change` interactions before your JavaScript bundle finishes downloading and hydrating, show instant CSS micro-feedback via `data-hq-pending="true"`, and replay them in exact chronological order the millisecond hydration completes.

## Why hydroqueue?

- **Tiny Inline `<head>` Bootstrap:** ~592 B gzipped (~533 B brotli) synchronous capture script that runs before any framework bundle loads.
- **Ultra-Light Client Runtime:** ~1.44 KB brotli (~1.6 KB gzipped) tree-shakeable replay engine with zero runtime dependencies.
- **Instant Micro-Feedback:** Automatically sets `data-hq-pending="true"` on interacted elements so CSS can render a pressed or loading state immediately.
- **Rage-Click Deduplication:** Collapses repeated pre-hydration clicks or submits on the same element into a single replay, while keeping the latest state for `change` events.
- **Safe by Default:** Ignores modified clicks (`Ctrl`, `Cmd`, `Shift`, `Alt`), middle-clicks, `target="_blank"` and `download` links, text inputs on click, and any subtree marked with `data-hq-ignore`.
- **Shadow DOM Ready:** Snapshots `composedPath()` synchronously during capture so Web Components and Shadow DOM trees replay accurately, with automatic fallback if inner leaf nodes are replaced during hydration.
- **Dual ESM/CJS + Full TypeScript Types:** Works seamlessly in modern bundlers, Node SSR, and CommonJS environments.

## Installation

```bash
npm install hydroqueue
```

## Quick Start

### 1. Inject the Inline `<head>` Bootstrap

Embed `BOOTSTRAP_SCRIPT` in your HTML `<head>` so capture starts before framework scripts download.

#### Next.js (App Router)

```tsx
import { BOOTSTRAP_SCRIPT } from "hydroqueue/bootstrap";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <script dangerouslySetInnerHTML={{ __html: BOOTSTRAP_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
```

#### Astro / Raw HTML

```astro
---
import { BOOTSTRAP_SCRIPT } from "hydroqueue/bootstrap";
---
<html lang="en">
  <head>
    <script is:inline set:html={BOOTSTRAP_SCRIPT}></script>
  </head>
  <body>
    <slot />
  </body>
</html>
```

### 2. Style Pending Elements Immediately (Optional)

```css
[data-hq-pending="true"] {
  opacity: 0.72;
  cursor: progress;
  transform: scale(0.98);
  transition: opacity 120ms ease, transform 120ms ease;
}
```

### 3. Flush on Hydration

#### React / Next.js

```tsx
"use client";

import { useEffect } from "react";
import { flushHydrationQueue } from "hydroqueue";

export function HydrationFlusher() {
  useEffect(() => {
    flushHydrationQueue();
  }, []);

  return null;
}
```

#### Vue / Nuxt

```ts
import { onMounted } from "vue";
import { flushHydrationQueue } from "hydroqueue";

onMounted(() => {
  flushHydrationQueue();
});
```

#### Svelte / SvelteKit

```ts
import { onMount } from "svelte";
import { flushHydrationQueue } from "hydroqueue";

onMount(() => {
  flushHydrationQueue();
});
```

## HTML Attributes

- `data-hq`: Opts any custom non-semantic element (such as a `<div>` or `<span>`) into pre-hydration click capture.
- `data-hq-ignore`: Opts an element and its entire descendant subtree out of pre-hydration capture.
- `data-hq-pending="true"`: Automatically applied to captured interactive elements and automatically removed when `flushHydrationQueue()` or `clearHydrationQueue()` runs.

## API Reference

### `BOOTSTRAP_SCRIPT`

Pre-minified inline `<head>` script string using default configuration (`click`, `submit`, `change`, `window.__HQ__`, `data-hq-pending`, `data-hq-ignore`, max queue size `50`).

### `createBootstrapScript(options?: BootstrapOptions): string`

Generates a customized inline `<head>` bootstrap script.

- `events?: readonly SupportedEventType[]` (default: `["click", "submit", "change"]`)
- `selector?: string`
- `pendingAttr?: string` (default: `"data-hq-pending"`)
- `ignoreAttr?: string` (default: `"data-hq-ignore"`)
- `globalKey?: string` (default: `"__HQ__"`)
- `maxQueueSize?: number` (default: `50`)

### `flushHydrationQueue(options?: FlushOptions): FlushResult`

Detaches the capture listener, strips pending attributes, and replays queued events in exact chronological order. Safe to call during SSR (returns an empty `FlushResult`).

- `globalKey?: string` (default: `"__HQ__"`)
- `pendingAttr?: string` (default: `"data-hq-pending"`)
- `maxAgeMs?: number` (default: `15000`; set `0` or `Infinity` to disable expiry)
- `cleanAllPending?: boolean` (default: `true`)
- `mode?: "sync" | "microtask" | "raf"` (default: `"sync"`)
- `filter?: (entry: QueuedEvent) => boolean`
- `onReplay?: (info: ReplayedEventInfo) => void`
- `onSkip?: (info: SkippedEventInfo) => void`

### `clearHydrationQueue(options?): number`

Detaches the capture listener, removes pending attributes, and discards queued events without replaying them. Returns the number of discarded events.

### `getHydrationQueue(globalKey?: string): readonly QueuedEvent[]`

Returns a read-only snapshot of currently buffered events.

### `isHydrationQueueActive(globalKey?: string): boolean`

Returns `true` if the pre-hydration capture listener is currently attached.

### `installCapture(options?: BootstrapOptions): CaptureController`

Programmatically attaches the capture listener (useful for micro-frontends, dynamic islands, and automated tests).

## Development

```bash
npm run typecheck
npm run build
npm test
npm run size
```

## License

MIT

---

<strong>A Sabtain Ali Production</strong>
