/**
 * Base class for all MailCapture errors.
 * Check `error.code` for a machine-readable error type.
 */
export class MailCaptureError extends Error {
  /** Machine-readable error code. */
  readonly code: string

  constructor(message: string, code: string) {
    super(message)
    this.name = 'MailCaptureError'
    this.code = code
    // Maintains proper stack trace in V8 environments
    const captureStackTrace = (Error as unknown as Record<string, unknown>)['captureStackTrace']
    if (typeof captureStackTrace === 'function') {
      ;(captureStackTrace as (t: object, c: object) => void)(this, this.constructor)
    }
  }
}

/**
 * Thrown when authentication fails — invalid, expired, or revoked API key.
 *
 * @example
 * try {
 *   await mc.ping()
 * } catch (err) {
 *   if (err instanceof MailCaptureAuthError) {
 *     console.error('Check your MAILCAPTURE_API_KEY environment variable.')
 *   }
 * }
 */
export class MailCaptureAuthError extends MailCaptureError {
  constructor(detail?: string) {
    const lines = [
      'Authentication failed.',
      detail
        ? `Server said: "${detail}".`
        : 'Your API key was rejected.',
      'Make sure your key is valid and has not been revoked.',
      'Keys look like: mc_live_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
      'Find your keys at https://mailcapture.app/admin/api-keys',
    ]
    super(lines.join(' '), 'UNAUTHORIZED')
    this.name = 'MailCaptureAuthError'
  }
}

/**
 * Thrown when a capture is not found by ID.
 * The capture may have expired, been deleted, or the ID may be wrong.
 */
export class MailCaptureNotFoundError extends MailCaptureError {
  constructor(detail?: string) {
    super(
      detail ??
        'Capture not found. It may have expired, been deleted, or the ID is incorrect.',
      'NOT_FOUND',
    )
    this.name = 'MailCaptureNotFoundError'
  }
}

/**
 * Thrown by {@link MailCapture.waitFor} when no email arrives before the timeout.
 *
 * @example
 * try {
 *   const email = await mc.waitFor('signup', { timeout: 10_000 })
 * } catch (err) {
 *   if (err instanceof MailCaptureTimeoutError) {
 *     console.error(`Still waiting after ${err.waitedMs}ms for tag: ${err.tag}`)
 *   }
 * }
 */
export class MailCaptureTimeoutError extends MailCaptureError {
  /** The tag that was being waited on. */
  readonly tag: string
  /** How many milliseconds elapsed before giving up. */
  readonly waitedMs: number

  constructor(tag: string, waitedMs: number, hint?: string) {
    const hintText = hint ? ` ${hint}` : ''
    super(
      `No email arrived for tag "${tag}" within ${waitedMs / 1000}s.${hintText}`,
      'TIMEOUT',
    )
    this.name = 'MailCaptureTimeoutError'
    this.tag = tag
    this.waitedMs = waitedMs
  }
}

/**
 * Thrown when the SDK cannot reach the MailCapture API.
 * Check your network connection and the `baseUrl` option.
 */
export class MailCaptureNetworkError extends MailCaptureError {
  /** The underlying fetch error. */
  readonly cause: unknown

  constructor(baseUrl: string, cause?: unknown) {
    super(
      `Could not reach the MailCapture API at ${baseUrl}. ` +
        `Check your network connection and firewall settings.`,
      'NETWORK_ERROR',
    )
    this.name = 'MailCaptureNetworkError'
    this.cause = cause
  }
}

/**
 * Thrown when the API returns an unexpected error response.
 * Contains the HTTP status code and the server's error message.
 */
export class MailCaptureApiError extends MailCaptureError {
  /** HTTP status code returned by the server. */
  readonly statusCode: number
  /** Human-readable detail from the server, if any. */
  readonly detail: string | undefined

  constructor(statusCode: number, code: string, detail?: string) {
    super(
      detail
        ? `API error (${statusCode}): ${detail}`
        : `API error (${statusCode}): ${code}`,
      code,
    )
    this.name = 'MailCaptureApiError'
    this.statusCode = statusCode
    this.detail = detail
  }
}
