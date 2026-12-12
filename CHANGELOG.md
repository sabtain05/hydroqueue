# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-12

### Added

- Inline `<head>` pre-hydration capture bootstrap (`BOOTSTRAP_SCRIPT` and `createBootstrapScript`) supporting `click`, `submit`, and `change` events.
- Automatic `data-hq-pending="true"` micro-feedback attribute management and automatic cleanup on handoff.
- Rage-click deduplication for `click` and `submit` events and latest-value coalescing for `change` events.
- Safety exclusions for modified clicks (`Ctrl`, `Cmd`, `Shift`, `Alt`), middle-clicks, `target="_blank"` links, `download` links, non-clickable text inputs, and `[data-hq-ignore]` subtrees.
- Synchronous `composedPath()` capture and target resolution for Shadow DOM / Web Components with hydrated leaf-node fallback.
- Hydration handoff engine (`flushHydrationQueue`, `clearHydrationQueue`, `getHydrationQueue`, `isHydrationQueueActive`, `installCapture`) with `sync`, `microtask`, and `raf` scheduling modes, staleness expiry, custom filters, and SSR safety.
- Dual ESM/CJS builds, TypeScript declaration files, subpath `./bootstrap` export, and automated `node:test` test suite.
