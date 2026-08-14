/**
 * Generate the complete runtime dependency closure for the desktop manifest:
 * BFS from the shell's direct dependencies over every package.json in the
 * repository (workspace layout: packages two-level groups, vendor, apps),
 * plain and peer dependencies alike. electron-builder collects only plain
 * dependencies, so the desktop manifest must declare every closure member
 * explicitly — the same style the single-exe SDK deploy root uses.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = process.cwd()
const desktop = JSON.parse(readFileSync(join(ROOT, 'apps/desktop/package.json'), 'utf8'))

// The shell's fixed seed set: what src/boot.ts imports and the overlay names.
// The seeds are the closure root and must stay declared in the manifest;
// reading them back from the manifest would silently lose a bundle that was
// accidentally dropped (as happened with dsh-base / dsh-web-app).
const SEED_PACKAGES = [
  '@deepseek-ai/cordis',
  '@deepseek-ai/cordis-plugin-group',
  '@deepseek-ai/cordis-plugin-hmr',
  '@deepseek-ai/cordis-plugin-include',
  '@deepseek-ai/cordis-plugin-loader',
  '@deepseek-ai/dsh-agent-presets',
  '@deepseek-ai/dsh-app-boot',
  '@deepseek-ai/dsh-base',
  '@deepseek-ai/dsh-client-ui-directory-picker-browse',
  '@deepseek-ai/dsh-cmdline',
  '@deepseek-ai/dsh-home-paths',
  '@deepseek-ai/dsh-host-directory-picker-browse',
  '@deepseek-ai/dsh-invariants',
  '@deepseek-ai/dsh-launch-environment',
  '@deepseek-ai/dsh-system-prompt',
  '@deepseek-ai/dsh-web-app',
]

// Agent-preset compositions (apps/cli's shipped presets, copied into this
// shell's config at build time) reference plugins that no package.json
// depends on — dsh-persona, dsh-tool-ask-user and friends — so they must
// join the seeds too, or a preset mount would fail to resolve them from the
// packaged tree. Scan the preset manifests' `name:` rows; subpath specifiers
// (…/list-agents) reduce to their owning package.
for (const preset of readdirSync(join(ROOT, 'apps/cli/config/agent-presets'))) {
  const presetFile = join(ROOT, 'apps/cli/config/agent-presets', preset, 'agent.cordis.yml')
  let content
  try {
    content = readFileSync(presetFile, 'utf8')
  } catch {
    continue // Not a preset directory (e.g. a stray file) — ignore.
  }
  for (const match of content.matchAll(/name:\s*['"]?(@deepseek-ai\/[\w-]+)/g)) {
    if (!SEED_PACKAGES.includes(match[1])) SEED_PACKAGES.push(match[1])
  }
}

// name -> package directory, from the workspace layout.
const dirs = new Map()
for (const group of ['packages', 'vendor', 'native/landlock-run/packages']) {
  for (const pkg of readdirSync(join(ROOT, group))) {
    const manifestPath = join(ROOT, group, pkg, 'package.json')
    try {
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      if (typeof manifest.name === 'string') dirs.set(manifest.name, join(ROOT, group, pkg))
    } catch {
      // Not a package directory (e.g. vendor/README.md) — ignore.
    }
  }
}
for (const group of ['packages']) {
  for (const area of readdirSync(join(ROOT, group))) {
    const areaDir = join(ROOT, group, area)
    let areaEntries
    try {
      areaEntries = readdirSync(areaDir, { withFileTypes: true })
    } catch {
      continue // File (e.g. AGENTS.md), not a package area.
    }
    if (!areaEntries.some(e => e.isDirectory())) continue
    for (const pkg of readdirSync(areaDir)) {
      const manifestPath = join(areaDir, pkg, 'package.json')
      try {
        const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
        if (typeof manifest.name === 'string') dirs.set(manifest.name, join(areaDir, pkg))
      } catch {
        // Not a package directory — ignore.
      }
    }
  }
}
for (const app of ['cli', 'web']) {
  const manifestPath = join(ROOT, 'apps', app, 'package.json')
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    if (typeof manifest.name === 'string') dirs.set(manifest.name, join(ROOT, 'apps', app))
  } catch {}
}

const seeds = [...SEED_PACKAGES]
const seen = new Set()
const closure = new Map()
const missing = []

while (seeds.length > 0) {
  const name = seeds.shift()
  if (seen.has(name)) continue
  seen.add(name)
  const dir = dirs.get(name)
  if (!dir) {
    // Third-party package: its own dependencies resolve through the registry
    // graph, which electron-builder collects from lockfile; no need to expand.
    continue
  }
  const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  const rangeOf = range => (range.startsWith('workspace:') ? 'workspace:^' : range)
  // The seed itself (a shell direct dependency) must be declared too: a
  // profile bundle like dsh-base is never referenced by any other package,
  // so the closure above would otherwise drop it and the packaged app could
  // not resolve its own bundles.
  closure.set(name, 'workspace:^')
  for (const [dep, range] of Object.entries(manifest.dependencies ?? {})) {
    closure.set(dep, rangeOf(range))
    if (!seen.has(dep)) seeds.push(dep)
  }
  for (const [dep, range] of Object.entries(manifest.peerDependencies ?? {})) {
    closure.set(dep, rangeOf(range))
    if (!seen.has(dep)) seeds.push(dep)
  }
}

for (const name of [...closure.keys()].sort()) {
  if (!dirs.has(name)) missing.push(name)
  console.log(`"${name}": "${closure.get(name)}",`)
}
console.log(`\nTOTAL: ${closure.size}, non-workspace: ${missing.length} (${missing.join(', ')})`)
