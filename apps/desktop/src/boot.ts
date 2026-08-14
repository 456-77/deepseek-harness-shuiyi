/**
 * Desktop shell boot: compose and boot the `web` profile in-process, exactly
 * like `dsh --profile web` would, and return the settled context plus the
 * actual listening port. The shell reuses the same public app-boot API the
 * CLI launcher uses (`loadProfile` / `composeEntries` / `boot`), so the web
 * bundle, the browser roster, the `/api` gateway, and the SPA dist serving all
 * work unchanged — only the carrier differs (a desktop window instead of a
 * browser tab).
 * @module @deepseek-ai/dsh-desktop/boot
 */

import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import type { PatchOptions } from '@deepseek-ai/cordis-plugin-include'
import {
  boot,
  composeEntries,
  healProfilesModuleFallback,
  installFailLoud,
  loadLayeredEnv,
  loadOptionalPatches,
  loadOverlayPatches,
  loadProfile,
  PROFILE_PATCH_FILENAME,
  type Profile,
} from '@deepseek-ai/dsh-app-boot'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import { DSH_LAUNCH_ENVIRONMENT_KEY } from '@deepseek-ai/dsh-launch-environment'
import { provideCmdline } from '@deepseek-ai/dsh-cmdline'

/** This shell's Cordis bin name; it owns profile dirs, patch layers, and error labels. */
export const NAME = 'dsh-desktop'

/** The profile the shell boots: the browser surface. */
const WEB_PROFILE = 'web'

/** Command line handed to the web app: bind an OS-assigned loopback port. */
const WEB_ARGS: readonly string[] = ['--port', '0']

/** Empty root config every profile tree patches over (mirrors the CLI launcher). */
const PROFILE_ROOT_CONFIG = `# dsh profile root — an empty entry list. The tree is composed as patches:
# each bundle in package.json's dsh.profile.bundles, then cordis.patch.yml, then any
# --patch overlays. Edit cordis.patch.yml, not this file.
[]
`

/** Root config filename inside a profile directory. */
const PROFILE_ROOT_FILENAME = 'cordis.yml'

/** The shell-owned overlay: beside this app's own config in both source and built layouts. */
const OVERLAY_PATH = fileURLToPath(new URL('../../config/cordis.overlay.yml', import.meta.url))

/** Shipped agent-preset root: beside this app's own config in both source and built layouts. */
const SHIPPED_PRESET_ROOT = fileURLToPath(new URL('../../config/agent-presets/', import.meta.url))

/** A settled shell boot: the root context and the bound Web server port. */
export interface DesktopBoot {
  /** The settled root context; dispose its fiber to tear the app down. */
  ctx: Context
  /** The loopback port the Web server actually bound (OS-assigned with `--port 0`). */
  port: number
}

/**
 * Resolve the dsh installation anchor: this shell's own package.json. Its
 * dependency graph is the full plugin closure (the desktop manifest declares
 * the two profile bundles plus every package the shell overlay names), so
 * profile-bundle resolution and the module fallback both anchor there, exactly
 * as the CLI anchors on its own manifest.
 * @returns the absolute path of this package's package.json.
 */
function dshInstallAnchor(): string {
  return fileURLToPath(new URL('../../package.json', import.meta.url))
}

/**
 * Compose the effective patch stack for the web profile: bundle layers in
 * `dsh.profile.bundles` order, the profile's user layer, the home-level user
 * layer, and the shell-owned overlays (the shipped agent-preset root and the
 * desktop overlay). Mirrors `apps/cli/src/profile-boot.ts`'s composition for
 * the same profile.
 * @param profile - the loaded web profile.
 * @returns the patch list in application order.
 */
function composeWebPatches(profile: Profile): PatchOptions[] {
  const bundlePatches = profile.layers.flatMap(layer => layer.patches)
  const homePatches = loadOptionalPatches(NAME, join(resolveDshHome(), PROFILE_PATCH_FILENAME)) ?? []
  const overlays = [...loadOverlayPatches(NAME, OVERLAY_PATH)]
  const rows = new Map<string, PatchOptions>()
  for (const row of composeEntries([bundlePatches, profile.patches, homePatches, overlays])) {
    if (typeof row.id === 'string') rows.set(row.id, row)
  }
  // The SHIPPED root is the part of the roster only this app can resolve: it
  // sits beside this app's own config, in both the source and built layouts.
  if (rows.has('agent-presets')) {
    overlays.push({
      id: 'agent-presets',
      config: {
        ...(rows.get('agent-presets')?.config ?? {}) as Record<string, unknown>,
        roots: [{ path: SHIPPED_PRESET_ROOT, trust: 'system' }],
      },
    })
  }
  return [...bundlePatches, ...profile.patches, ...homePatches, ...overlays]
}

/**
 * Boot the web profile in-process and wait until the tree settles.
 * @returns the settled context and the bound loopback port.
 * @throws a labelled boot error when the tree fails to load or activate.
 */
export async function bootWeb(): Promise<DesktopBoot> {
  const anchor = dshInstallAnchor()
  healProfilesModuleFallback(anchor)
  const profile = loadProfile(NAME, WEB_PROFILE, anchor)
  // The root is always rewritten: the whole composition is patch layers, and
  // the vendored Loader's tree write-back can bake composed rows into this
  // file, which would duplicate every bundle insert on the next boot. Same
  // contract as the CLI launcher's `prepareProfile`.
  const rootConfig = join(profile.dir, PROFILE_ROOT_FILENAME)
  writeFileSync(rootConfig, PROFILE_ROOT_CONFIG)
  const patches = composeWebPatches(profile)
  const environment = loadLayeredEnv(NAME)
  const settled: { current?: Context } = {}
  installFailLoud(NAME, process, () => void settled.current?.fiber.dispose())
  const ctx = await boot(NAME, rootConfig, patches, (hostCtx) => {
    // Before any config-tree entry mounts, so plugins resolve all launch-time
    // environment values from the same immutable provenance snapshot.
    hostCtx.provide(DSH_LAUNCH_ENVIRONMENT_KEY, environment)
    // The web app parses its flags (`--port 0`) from the same immutable
    // command-line snapshot the CLI surfaces.
    provideCmdline(hostCtx, {
      args: WEB_ARGS,
      exit: code => void settled.current?.fiber.dispose().then(() => { process.exitCode = code }),
    })
  })
  settled.current = ctx
  // `boot` settles the Loader tree before returning, so the webserver's
  // activation (listens immediately) has bound and published its port.
  const port = ctx.get('webServer')?.port
  if (typeof port !== 'number') {
    throw new Error('dsh-desktop: webServer service missing after boot; the web profile did not mount')
  }
  return { ctx, port }
}
