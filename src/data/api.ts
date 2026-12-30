import {
  AppError,
  createApiClient,
  type ApiClient,
} from '@bluetape/core/api'
import type { UploadedFile } from '@bluetape/core/contracts'

/**
 * Web API client factory.
 *
 * The browser talks to the same origin in production (Cloudflare serves the
 * SPA and `/api/*` together). `VITE_API_BASE_URL` lets a dev server point at a
 * separately running API; when it is unset we fall back to the current origin
 * because `createApiClient` needs an absolute base URL to build requests.
 */
const configuredBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? '').trim()

/** Origin used for JSON requests and for same-origin cookie auth. */
export const apiBaseUrl = configuredBaseUrl || window.location.origin

/** Public base used when constructing browser-facing URLs (may be relative). */
const publicBaseUrl = configuredBaseUrl

export const apiClient: ApiClient = createApiClient({
  baseUrl: apiBaseUrl,
  mode: 'cookie',
})

/** Authenticated, cookie-scoped file read URL. Never a fabricated CDN URL. */
export function fileUrl(fileId: string): string {
  return `${publicBaseUrl.replace(/\/+$/, '')}/api/v1/files/${encodeURIComponent(fileId)}`
}

/** Raised when the API returns a non-JSON or unexpected upload failure. */
function uploadError(status: number, message: string): AppError {
  return new AppError(status, status >= 500 ? 'internal_error' : 'bad_request', message)
}

/**
 * Uploads raw image bytes to `POST /api/v1/files`.
 *
 * The server owns the file ID and stores the object in R2; clients never see a
 * presigned URL or an R2 key.
 */
export async function uploadFileBytes(
  blob: Blob,
  contentType: string,
): Promise<UploadedFile> {
  let response: Response
  try {
    response = await fetch(`${apiBaseUrl.replace(/\/+$/, '')}/api/v1/files`, {
      method: 'POST',
      credentials: 'include',
      headers: contentType ? { 'Content-Type': contentType } : undefined,
      body: blob,
    })
  } catch (cause) {
    throw new AppError(0, 'network_error', 'File upload failed', { cause })
  }

  const text = await response.text()
  let payload: unknown
  if (text.length > 0) {
    try {
      payload = JSON.parse(text)
    } catch {
      payload = undefined
    }
  }

  if (!response.ok) {
    const error = (payload as { error?: { message?: unknown } } | undefined)?.error
    throw uploadError(
      response.status,
      typeof error?.message === 'string' ? error.message : 'File upload failed',
    )
  }

  if (!payload || typeof payload !== 'object') {
    throw uploadError(500, 'File upload returned an invalid response')
  }

  return payload as UploadedFile
}
