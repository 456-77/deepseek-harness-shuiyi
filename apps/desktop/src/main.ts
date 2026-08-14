/**
 * Electron main process for the dsh desktop shell. Boots the `web` profile
 * in-process (same composition as `dsh --profile web`), then opens a window
 * on the bound loopback URL. The renderer is the ordinary browser SPA: it
 * fetches `/api` and opens WebSockets against the same loopback server, so
 * the entire web client stack works unchanged.
 * @module @deepseek-ai/dsh-desktop/main
 */

import { app, BrowserWindow, dialog, shell } from 'electron'
import { bootWeb, NAME } from './boot.ts'

if (!app.requestSingleInstanceLock()) {
  // A second launch is the same app: let the first instance own the window.
  app.quit()
} else {
  app.on('second-instance', () => {
    for (const win of BrowserWindow.getAllWindows()) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })
  void main().catch(async (error) => {
    const detail = formatFailure(error)
    // The boot failure log lives beside the user's other dsh data, so a
    // failing plugin's stack trace survives even when no dialog can render.
    try {
      const { join } = await import('node:path')
      const { writeFile, mkdir } = await import('node:fs/promises')
      const { DSH_HOME_ENV, defaultDshHome } = await import('@deepseek-ai/dsh-home-paths')
      const home = process.env[DSH_HOME_ENV] ?? defaultDshHome()
      await mkdir(home, { recursive: true })
      await writeFile(join(home, 'desktop-startup-error.log'), `${detail}\n`)
    } catch {
      // The dialog is the primary report; a log-write failure is secondary.
    }
    await dialog.showMessageBox({
      type: 'error',
      title: `${NAME}: startup failed`,
      message: detail,
    })
    app.exit(1)
  })
}

/**
 * Render a boot failure for the error log and message box, expanding the
 * error's cause chain and AggregateError entries (the Cordis loader folds
 * every failing entry into one aggregate) so the real failing plugin is
 * visible.
 * @param error - the thrown value.
 * @returns the diagnostic text.
 */
function formatFailure(error: unknown): string {
  const lines: string[] = []
  const visit = (value: unknown, depth: number): void => {
    if (value instanceof AggregateError) {
      for (const cause of value.errors) visit(cause, depth + 1)
      return
    }
    const text = value instanceof Error ? value.stack ?? value.message : String(value)
    lines.push(text.split('\n').map(line => '  '.repeat(depth) + line).join('\n'))
    if (value instanceof Error && value.cause !== undefined) visit(value.cause, depth + 1)
  }
  visit(error, 0)
  return lines.join('\n')
}

/**
 * Boot the harness and drive the desktop window lifecycle.
 */
async function main(): Promise<void> {
  // The workspace default pins on the user's home directory, not the launch
  // directory (a desktop shortcut launches from the install location).
  process.chdir(app.getPath('home'))
  const { ctx, port } = await bootWeb()
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    title: 'DeepSeek Harness',
    backgroundColor: '#0b0b0f',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  })
  // The renderer has no Node access; link targets leave through the system
  // browser instead of navigating the app window.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })
  window.on('closed', () => {
    void ctx.fiber.dispose().finally(() => app.quit())
  })
  await window.loadURL(`http://127.0.0.1:${String(port)}`)
}

app.on('window-all-closed', () => {
  app.quit()
})
