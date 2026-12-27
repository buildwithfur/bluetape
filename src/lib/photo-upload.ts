import type { Id } from '@/data/hooks'
import { createPhotoThumbnail } from '@/lib/image'

export interface UploadedPhoto {
  storageId: Id<'_storage'>
  thumbnailStorageId?: Id<'_storage'>
}

/**
 * Uploads one blob and resolves with the server-owned file ID.
 *
 * The web app posts the bytes to `POST /api/v1/files`; there is no
 * client-generated presigned URL in the new API.
 */
export type UploadFile = (blob: Blob, contentType: string) => Promise<Id<'_storage'>>

/**
 * Legacy name kept for the `PhotoCapture` prop; prefer `UploadFile` in new
 * code. The shape is an uploader, not a URL generator.
 */
export type GenerateUploadUrl = UploadFile

/**
 * Canonical upload path for user-provided photos.
 *
 * The original is always stored for full-size views. A resized JPEG derivative
 * is stored when the browser can decode and upload it; callers can safely use
 * the original as the catalog fallback when the derivative is unavailable.
 */
export async function uploadPhotoWithThumbnail(
  file: File,
  upload: UploadFile,
  uploadFailedMessage = 'Photo upload failed',
): Promise<UploadedPhoto> {
  // Start decoding while the original is uploading so large camera photos do
  // not pay both operations serially.
  const thumbnailPromise = createPhotoThumbnail(file).catch(() => null)
  const storageId = await uploadWithMessage(
    upload,
    file,
    file.type || 'image/jpeg',
    uploadFailedMessage,
  )
  const thumbnail = await thumbnailPromise

  if (!thumbnail) return { storageId }

  try {
    const thumbnailStorageId = await uploadWithMessage(
      upload,
      thumbnail,
      'image/jpeg',
      uploadFailedMessage,
    )
    return { storageId, thumbnailStorageId }
  } catch {
    // A derivative is an optimization. Preserve the original upload if the
    // optional thumbnail upload fails.
    return { storageId }
  }
}

async function uploadWithMessage(
  upload: UploadFile,
  blob: Blob,
  contentType: string,
  uploadFailedMessage: string,
): Promise<Id<'_storage'>> {
  try {
    return await upload(blob, contentType)
  } catch {
    throw new Error(uploadFailedMessage)
  }
}
