# Agent Note: Generic file attachments with text intake and workspace path references

Status: implemented

English | [中文](2026-08-15-web-file-attachments.zh.md)

## Problem

The composer could only attach images (PNG/JPEG/WebP/GIF): a non-image file was rejected with "仅支持 PNG、JPG、WebP、GIF 格式的图片" regardless of its content, and there was no attach button — the only intake gestures were whole-page drop and clipboard paste. Users with a README, a log, or a data file had no way to hand it to the agent except typing its path and hoping the agent tools could read it. The deferred item in the [image-intake note](2026-08-12-web-image-intake-and-limits-alignment.md) named exactly this gap: "non-image file cards remain deferred".

## Decision

**A new core `file` content block** joins the merge-extensible `ContentBlockMap` (`dsh-llm`), carrying `name`, `mediaType`, `size`, and exactly one of `text` (decoded UTF-8 content) or `path` (workspace-relative copy). Model-visible rendering is one pure function — `fileBlockModelText` in `dsh-llm/src/file-block.ts` — used by both adapters (DeepSeek and pi-ai) and by any future consumer, so the model text is always a pure function of the logged block (model-visible ⟺ logged holds by construction). Text files render as `[附件：name]\n<content>`; binary files as a fixed sentence naming the workspace-relative path and byte count, with the path relative to the session workspace root (the model cwd).

**Kind dispatch on the browser MIME type.** The composer single intake path (`addAttachments`) classifies each file by its browser-declared type: the four raster types take the existing image path (preview URL, image limits, durable `ImageBlock` refs); everything else becomes a file draft (no preview, file limits, durable `FileBlock`). The old "reject non-images" branch is gone — every file is attachable.

**Limits projected like images.** `attachment-local` gains `fileLimits` (defaults: 5 MiB per file, 10 files per message, 25 MiB aggregate) on the `AttachmentStore` seam, exposed to clients as the `fileLimits` session projection registered by apiproxy (same constant-per-boot pattern as `imageLimits`). The composer pre-checks both policies per kind before accepting a batch.

**Binary files copy into the workspace.** At prompt admission (`durablePromptContent`), a file whose bytes are not strict UTF-8 (fatal decode failure or any NUL byte) is written under `<workspace>/.dsh-attachments/<sessionId>/<sha256-prefix>-<sanitized-leaf>` and the block records the workspace-relative path. Text files never touch the workspace; a binary file without a resolvable session workspace is rejected with `FILE_BINARY_NO_WORKSPACE`. Workspace resolution failure is deliberately non-fatal for text-only batches.

**UI.** A paperclip button (hidden `<input type="file" multiple>`) joins the toolbar beside the command button; drop and paste now route every file through the same intake. Draft file chips (name + size + remove) sit above the scrollport beside the image rail; sent messages render file cards (name + size + 文本/二进制 tag) above the user bubble. The drop overlay announces both policies. Subagent continuations reject file parts like images (`SUBAGENT_FILE_UNSUPPORTED`). The session log stores the `FileBlock` verbatim — the message is fully reconstructable, and history replay renders the same cards.

## Alternatives considered

**Collapsing files to plain text blocks at admission.** Cheapest wire change, but the UI could not distinguish "attachment" from ordinary message text, so a 5 MiB file would render inline as a wall of text and no card could name the file. The repo rule — new core blocks land with adapter, UI, and compaction support — pointed at the real block.

**A durable `FileAttachmentRef` with the bytes in attachment-local (image-style).** Keeps large payloads out of the JSONL, but requires a new storage seam plus adapter-side byte fetching and decode at request time; the text path would need the same decode anyway. The inline-`text` block keeps the model text a pure function of the log with one less storage contract. Log growth is bounded by the 5 MiB per-file cap.

**Media-type allowlist for the text/binary split.** Fragile: browser types are empty or vendor-specific for common code files. Strict UTF-8 decode (fatal) plus a NUL scan is content truth and needs no type table; the only false positive is a UTF-8 binary file with no NULs, acceptable for version one.

## Consequences

Any file up to the configured limits is attachable; text files reach the model inline, binary files land in the session workspace and are referenced by path. The composer pre-check copy names both policies; host admission stays the backstop for bypassing callers. The `fileLimits` projection key is absent without an attachment service, so compositions without one keep today no-pre-check behavior. Deferred: attachment cards are display-only (no download/refresh), binary attachments are not yet stored in `attachment-local` (they live in the workspace copy), and compaction summaries keep file content only through the adapter text rendering (the summarizer text-only output filter already passes `file` blocks through the adapter path unchanged).
