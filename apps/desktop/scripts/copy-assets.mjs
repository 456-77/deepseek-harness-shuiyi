/**
 * Copy the shipped agent-preset root from the dsh CLI app into this app's own
 * config, so the packaged shell (which ships only apps/desktop content)
 * resolves the same system-trust presets as `dsh --profile web`. The CLI's
 * config stays the single source of truth.
 */
import { cpSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const source = join(here, '..', '..', 'cli', 'config', 'agent-presets')
const target = join(here, '..', 'config', 'agent-presets')

rmSync(target, { recursive: true, force: true })
cpSync(source, target, { recursive: true })
