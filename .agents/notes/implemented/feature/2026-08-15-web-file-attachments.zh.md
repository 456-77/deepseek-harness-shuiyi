# Agent Note: 通用文件附件——文本内容直入上下文与工作区路径引用

Status: implemented

[English](2026-08-15-web-file-attachments.md) | 中文

## Problem

输入框只能添加图片（PNG/JPEG/WebP/GIF）：非图片文件一律被拒为"仅支持 PNG、JPG、WebP、GIF 格式的图片"，而且没有附件按钮——唯一的添加方式是整页拖拽或剪贴板粘贴。用户手里的 README、日志或数据文件除了把路径打进消息里碰运气外，没有任何交给 agent 的方式。[图片摄入笔记](2026-08-12-web-image-intake-and-limits-alignment.md) 里"non-image file cards remain deferred"正是这个缺口。

## Decision

**新的核心 `file` 内容块** 加入可合并扩展的 `ContentBlockMap`（`dsh-llm`），携带 `name`、`mediaType`、`size`，且恰好设置 `text`（解码后的 UTF-8 内容）或 `path`（工作区相对路径）之一。模型可见渲染是唯一的纯函数——`dsh-llm/src/file-block.ts` 的 `fileBlockModelText`——两个适配器（DeepSeek 与 pi-ai）及未来任何消费方都调用它，因此模型文本永远是日志块的纯函数（model-visible ⟺ logged 由构造保证）。文本文件渲染为 `[附件：name]\n<内容>`；二进制文件渲染为固定的路径引用句，路径相对会话工作区根（即模型的 cwd）。

**按浏览器 MIME 类型分发。** 输入框单一摄入路径（`addAttachments`）按文件声明的类型分类：四种栅格类型走既有图片路径（预览、图片限额、持久 `ImageBlock` 引用）；其余全部成为文件草稿（无预览、文件限额、持久 `FileBlock`）。旧的"拒绝非图片"分支删除——任何文件都可附加。

**限额与图片同构地投影。** `attachment-local` 在 `AttachmentStore` 接缝上新增 `fileLimits`（默认：单文件 5 MiB、每条消息 10 个、聚合 25 MiB），经 apiproxy 注册为 `fileLimits` 会话投影（与 `imageLimits` 相同的常量每启动单元模式）。输入框按类别在接收批次前分别预检两种策略。

**二进制文件复制进工作区。** 提示准入（`durablePromptContent`）中，字节不是严格 UTF-8（fatal 解码失败或含 NUL）的文件写入 `<workspace>/.dsh-attachments/<sessionId>/<sha256前缀>-<净化文件名>`，块记录工作区相对路径。文本文件从不触碰工作区；无工作区可解析的会话遇到二进制文件会以 `FILE_BINARY_NO_WORKSPACE` 拒绝。工作区解析失败对纯文本批次有意保持非致命。

**UI。** 回形针按钮（隐藏的 `<input type="file" multiple>`）加入工具栏命令按钮旁；拖拽与粘贴现在把任何文件送入同一摄入路径。草稿文件 chip（名称 + 大小 + 移除）位于滚动区上方、图片轨旁；发送后的消息在用户气泡上方渲染文件卡片（名称 + 大小 + 文本/二进制标签）。拖拽遮罩同时宣告两种策略。子代理续会话与图片一样拒绝文件部分（`SUBAGENT_FILE_UNSUPPORTED`）。会话日志原样记录 `FileBlock`——消息完全可重建，历史回放渲染同样的卡片。

## Alternatives considered

**准入时把文件折叠成纯文本块。** 线路改动最小，但 UI 无法区分"附件"与普通消息文本——5 MiB 文件会作为一堵文字墙内联呈现，也没有能命名文件的卡片。仓库规则"新核心块须落地 adapter、UI 与 compaction 支持"指向真正的块。

**持久 `FileAttachmentRef`，字节放在 attachment-local（图片风格）。** 大载荷不进 JSONL，但要新增存储接缝，还要适配器在请求时取字节并解码；文本路径反正要做同样的解码。内联 `text` 块用更少的存储契约让模型文本保持为日志的纯函数。日志增长由单文件 5 MiB 上限约束。

**用媒体类型白名单做文本/二进制判定。** 脆弱：常见代码文件的浏览器类型为空或厂商私有。严格 UTF-8 解码（fatal）+ NUL 扫描是内容真值，无需类型表；唯一误判是无 NUL 的 UTF-8 二进制文件，版本一可接受。

## Consequences

限额内任何文件都可附加：文本文件内联直达模型，二进制文件落入会话工作区并以路径引用。输入框预检文案命名两种策略；宿主准入仍是绕过调用方的兜底。没有附件服务的组合中 `fileLimits` 键缺席，保持现状的无预检行为。已推迟：附件卡片仅展示（无下载/刷新）、二进制附件尚不进入 `attachment-local`（活在工作区副本）、压缩摘要仅经适配器文本渲染保留文件内容（摘要器的 text-only 输出过滤本就把 `file` 块经由适配器路径原样放行）。
