/**
 * electron-builder wrapper: pins the binary mirrors so packaging works where
 * GitHub releases are unreachable (electron, winCodeSign, NSIS downloads).
 * Caller-provided mirror variables win over the defaults.
 * @module @deepseek-ai/dsh-desktop/pack
 */

import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'

process.env.ELECTRON_MIRROR ??= 'https://npmmirror.com/mirrors/electron/'
process.env.ELECTRON_BUILDER_BINARIES_MIRROR ??= 'https://npmmirror.com/mirrors/electron-builder-binaries/'

const require = createRequire(import.meta.url)
const cli = require.resolve('electron-builder/out/cli/cli.js')
const result = spawnSync(process.execPath, [cli, ...process.argv.slice(2)], { stdio: 'inherit' })
if (result.error) throw result.error
process.exit(result.status ?? 1)
