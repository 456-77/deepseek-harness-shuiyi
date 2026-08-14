/** File-block model rendering. @module @deepseek-ai/dsh-llm/file-block */

import type { FileBlock } from './types.ts'

/**
 * Render one file block's model-visible text. This is the single mapping
 * contract between a logged {@link FileBlock} and what reaches a model
 * request: adapters and compaction call this exact function, so the model
 * text is always a pure function of the session log (model-visible ⟺ logged).
 * @param block - the durable file block.
 * @returns the exact text the model sees for this attachment.
 */
export function fileBlockModelText(block: FileBlock): string {
  if (block.text !== undefined) return `[附件：${block.name}]\n${block.text}`
  if (block.path !== undefined) {
    return `[附件：${block.name}] 二进制文件已保存到工作区：${block.path}（${block.size} 字节），可用文件工具读取。`
  }
  return `[附件：${block.name}]（${block.size} 字节）`
}
