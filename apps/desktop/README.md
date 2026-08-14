# `@deepseek-ai/dsh-desktop`

Electron desktop shell for DeepSeek Harness: boots the `web` profile in the
Electron main process (same composition as `dsh --profile web`) and hosts the
browser UI in a native window. The renderer is the ordinary browser SPA — it
fetches `/api` over the loopback server, so the entire web client stack works
unchanged.

## Why a desktop shell

The web UI is served by `dsh --profile web` over a loopback port and consumed
in a browser tab. The desktop shell keeps the same host process but replaces
the tab with a window: one click to launch, no port to remember, no browser
profile to manage. All session data stays under `$DSH_HOME` (`~/.dsh` by
default), exactly as the CLI surfaces.

## How it boots

- [`src/boot.ts`](src/boot.ts) composes and boots the `web` profile through
  the public `dsh-app-boot` API (`loadProfile` / `composeEntries` / `boot`),
  with an OS-assigned loopback port (`--port 0`), and returns the settled
  context plus the bound port.
- [`src/main.ts`](src/main.ts) owns the Electron lifecycle: single-instance
  lock, `BrowserWindow` over the bound URL, external links through the system
  browser, graceful Cordis-tree disposal on window close, and a startup-failure
  dialog plus a log at `$DSH_HOME/desktop-startup-error.log`.
- [`config/cordis.overlay.yml`](config/cordis.overlay.yml) is the shell's
  patch layer: it disables the native directory picker (whose child process
  cannot spawn under Electron) and pins the browse interaction pair instead,
  and silences the URL line.
- `config/agent-presets/` is copied from `apps/cli` by
  [`scripts/copy-assets.mjs`](scripts/copy-assets.mjs) so the packaged shell
  ships the same system-trust presets as the CLI.

## Building and packaging

```sh
pnpm run build:lib && pnpm run build:web   # harness artifacts + web dist
pnpm --filter @deepseek-ai/dsh-desktop run build   # tsc + asset copy
pnpm --filter @deepseek-ai/dsh-desktop run pack    # electron-builder → apps/desktop/release
```

The `pack` script runs [`scripts/pack.mjs`](scripts/pack.mjs), which pins the
binary mirrors (`ELECTRON_MIRROR` / `ELECTRON_BUILDER_BINARIES_MIRROR`, defaulting
to the npmmirror mirrors so GitHub-hosted downloads work on restricted
networks) and then invokes electron-builder with `asar: false`: the Cordis
loader resolves out-of-tree plugins through Windows junctions under
`$DSH_HOME/profiles/node_modules`, and a junction target must be a real
directory — an `app.asar` path is a file to the OS, so an archive would break
plugin resolution. Real files also keep worker scripts and native addons
loadable without per-package unpack rules.

The manifest declares the full web-profile dependency closure (plain and peer
dependencies of `dsh-base` + `dsh-web-app` + shell packages): electron-builder
collects only plain dependencies, and the loader resolves peers through the
installed tree. [`scripts/scan-peers.mjs`](scripts/scan-peers.mjs) regenerates
that closure list by BFS from a fixed seed set (what `boot.ts` imports plus
the bundle packages and the overlay's picker pair) over the workspace graph;
the seeds themselves must stay declared — a bundle no other package references
(such as `dsh-base`) would otherwise drop out of the manifest.

Electron's postinstall needs its binary download; on Windows mirrors:

```sh
$env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
node node_modules/electron/install.js   # in apps/desktop
```

Windows targets: `nsis` (installer) and `portable` are configured in
[`electron-builder.yml`](electron-builder.yml). The portable target has known
slow self-extraction on some systems; the installer is the primary delivery.

## Runtime notes

- The renderer runs with `nodeIntegration: false`, `contextIsolation: true`,
  and `sandbox: true`; the window holds no Node access.
- The Electron main process runs Node 24 (Electron ≥ 43), satisfying the
  harness `engines` requirement.
- `node-addon-require-builtin` cannot load inside Electron (V8 embedder
  symbols are absent), so the vendored loader's `internal` import path is
  unavailable; the loader falls back to base-relative resolution for bare
  plugin specifiers (vendor local modification #19), which is what makes the
  desktop shell boot possible.
