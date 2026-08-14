/** Bridges the `conversation` locale namespace to the zero-cordis attachment
 * atoms' label props (`@deepseek-ai/dsh-client-ui-attachment` reads no
 * application state; owners resolve every string). */

import type {
  AttachmentRailLabels, DropOverlayLabels, ImageLightboxLabels, MessageImageLabels,
} from '@deepseek-ai/dsh-client-ui-attachment'
import type { FileAttachmentLimits, ImageAttachmentLimits } from '@deepseek-ai/dsh-attachment'
import type { Translate } from '@deepseek-ai/dsh-client-ui-slots'
import type { ConversationKey } from './locales.ts'

/**
 * Byte count as user-facing megabytes (`10MB`, `2.5MB`).
 * @param bytes - the byte count.
 * @returns the rounded megabyte text.
 */
export function imageSizeText(bytes: number): string {
  const mb = bytes / (1024 * 1024)
  return `${Number.isInteger(mb) ? String(mb) : mb.toFixed(1)}MB`
}

/**
 * Byte count as a user-facing file size spanning bytes through megabytes
 * (`512B`, `3.4KB`, `1.2MB`) — attached files are commonly tiny, where
 * megabyte rounding would collapse them to `0.0MB`.
 * @param bytes - the byte count.
 * @returns the sized text.
 */
export function fileSizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`
  const kb = bytes / 1024
  if (kb < 1024) return `${Number.isInteger(kb) ? String(kb) : kb.toFixed(1)}KB`
  const mb = kb / 1024
  return `${Number.isInteger(mb) ? String(mb) : mb.toFixed(1)}MB`
}

/**
 * Product copy for a host attachment rejection (the `attachment-error`
 * `details.reason`). User-solvable reasons name the limit and the way out;
 * reasons the user cannot act on fold into one send-failed line carrying the
 * reason code for a bug report.
 * @param t - the conversation-namespace translate.
 * @param reason - the wire `details.reason` code.
 * @param limits - projected limits interpolated into count/size copy, when known.
 * @returns the banner text.
 */
export function attachmentErrorText(
  t: Translate<ConversationKey>,
  reason: string,
  limits?: { image?: ImageAttachmentLimits; file?: FileAttachmentLimits },
): string {
  switch (reason) {
    case 'MODEL_DOES_NOT_SUPPORT_IMAGES': return t('image.modelUnsupported')
    case 'SUBAGENT_IMAGE_UNSUPPORTED': return t('image.subagentUnsupported')
    case 'SUBAGENT_FILE_UNSUPPORTED': return t('file.subagentUnsupported')
    case 'IMAGE_TOO_MANY_PIXELS': return t('image.tooManyPixels')
    // Undecodable bytes or a declared type its bytes contradict: solvable by
    // replacing or re-exporting the file, so it reads as a format problem.
    case 'INVALID_IMAGE':
    case 'IMAGE_TYPE_MISMATCH':
      return t('image.unsupportedType')
    case 'TOO_MANY_IMAGES':
      if (limits?.image !== undefined) return t('image.tooMany', { count: limits.image.maxImagesPerMessage })
      break
    case 'IMAGE_TOO_LARGE':
      if (limits?.image !== undefined) return t('image.fileTooLarge', { size: imageSizeText(limits.image.maxImageBytes) })
      break
    case 'IMAGES_TOO_LARGE':
      if (limits?.image !== undefined) return t('image.totalTooLarge', { size: imageSizeText(limits.image.maxMessageImageBytes) })
      break
    case 'TOO_MANY_FILES':
      if (limits?.file !== undefined) return t('file.tooMany', { count: limits.file.maxFilesPerMessage })
      break
    case 'FILE_TOO_LARGE':
      if (limits?.file !== undefined) return t('file.fileTooLarge', { size: imageSizeText(limits.file.maxFileBytes) })
      break
    case 'FILES_TOO_LARGE':
      if (limits?.file !== undefined) return t('file.totalTooLarge', { size: imageSizeText(limits.file.maxMessageFileBytes) })
      break
    case 'FILE_BINARY_NO_WORKSPACE': return t('file.binaryNoWorkspace')
    default: break
  }
  return reason === 'FILE_WORKSPACE_UNAVAILABLE' || reason.startsWith('FILE_') || reason === 'INVALID_FILE_BASE64'
    ? t('file.sendFailed', { reason })
    : t('image.sendFailed', { reason })
}

/**
 * Resolve the original-image lightbox strings.
 * @param t - the conversation-namespace translate.
 * @returns the lightbox dialog and close-control labels.
 */
export function lightboxLabels(t: Translate<ConversationKey>): ImageLightboxLabels {
  return { dialog: t('image.preview'), close: t('image.closePreview') }
}

/**
 * Resolve the chat-history image strings.
 * @param t - the conversation-namespace translate.
 * @returns the message-image labels including the forwarded lightbox strings.
 */
export function messageImageLabels(t: Translate<ConversationKey>): MessageImageLabels {
  return {
    image: t('image.label'),
    open: t('image.openOriginal'),
    openNamed: label => t('image.openOriginalLabel', { label }),
    loading: t('image.loading'),
    loadFailed: t('image.loadFailed'),
    lightbox: lightboxLabels(t),
  }
}

/**
 * Resolve the full-page drop overlay strings.
 * @param t - the conversation-namespace translate.
 * @param accepting - whether drops are currently accepted.
 * @param limits - per-message limits for the desc line, when known.
 * @returns the overlay title, with the limits desc while accepting.
 */
export function dropOverlayLabels(
  t: Translate<ConversationKey>,
  accepting: boolean,
  limits?: {
    image?: { count: number; size: string }
    file?: { count: number; size: string }
  },
): DropOverlayLabels {
  if (!accepting) return { title: t('file.dropBlocked') }
  if (limits?.file !== undefined) {
    return {
      title: t('file.dropTitle'),
      desc: t('file.dropDesc', {
        imageCount: limits.image?.count ?? 0,
        fileCount: limits.file.count,
        fileSize: limits.file.size,
      }),
    }
  }
  return {
    title: t('image.dropTitle'),
    desc: limits?.image === undefined ? undefined : t('image.dropDesc', { count: limits.image.count, size: limits.image.size }),
  }
}

/**
 * Resolve the composer draft-image rail strings.
 * @param t - the conversation-namespace translate.
 * @returns the rail group, open-tooltip, and paging-arrow labels.
 */
export function attachmentRailLabels(t: Translate<ConversationKey>): AttachmentRailLabels {
  return {
    group: t('image.pending'),
    open: t('image.openOriginal'),
    scrollLeft: t('image.scrollLeft'),
    scrollRight: t('image.scrollRight'),
  }
}
