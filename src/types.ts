/** A captured email. */
export interface Capture {
  /** Unique ID for this capture. */
  id: string
  /** The tag portion of the address (e.g. "signup" from "user-signup@mailcapture.app"). */
  tag: string
  /** Email subject line. */
  subject: string
  /**
   * Extracted OTP / verification code, if one was detected in the email body.
   * `null` if no code was found.
   */
  otp: string | null
  /** Plain-text body of the email, if present. */
  body_text: string | null
  /** HTML body of the email, if present. */
  body_html: string | null
  /** Time from email send to capture receipt, in milliseconds. */
  latency_ms: number
  /** Email status (e.g. "captured"). */
  status: string
  /** ISO 8601 timestamp of when the email was received. */
  received_at: string
}

/** Response from GET /v1/captures (list). */
export interface CaptureList {
  items: Capture[]
  count: number
}

/** Response from GET /v1/latest/:tag (long-poll). */
export interface LatestResult {
  items: Capture[]
  count: number
  /**
   * ISO 8601 timestamp to pass as `after` in the next poll call.
   * Use this as a cursor to avoid re-processing the same emails.
   */
  next_after: string
}

/** Response from GET /v1/ping. */
export interface PingResult {
  status: string
  /** Your unique username — used as the prefix in all capture addresses. */
  username: string
  /** Template string: replace `{tag}` with your desired tag. */
  address_template: string
  /** A concrete example address. */
  example: string
}

/** Options for the MailCapture client. */
export interface MailCaptureOptions {
  /**
   * Base URL for the API. Useful for local development.
   * @default "https://mailcapture.app"
   */
  baseUrl?: string
  /**
   * Default timeout for non-polling requests, in milliseconds.
   * @default 10000
   */
  requestTimeout?: number
}

/** Result from {@link MailCapture.generate}. */
export interface GenerateResult {
  /** The generated tag, e.g. `"funky-otter-a3f2b8"`. */
  tag: string
  /** The full capture email address for this tag. */
  email: string
}

/** Options for {@link MailCapture.list}. */
export interface ListOptions {
  /** Filter captures by tag. */
  tag?: string
  /** Only return captures received strictly after this date. */
  after?: Date | string
  /** Maximum number of results to return (1-100).
   * @default 25
   */
  limit?: number
}

/** Options for {@link MailCapture.waitFor}. */
export interface WaitForOptions {
  /**
   * Total time to wait for an email, in milliseconds.
   * @default 60000
   */
  timeout?: number
  /**
   * Per-poll server timeout, in seconds (max 30).
   * Lower values mean more frequent check-ins but slightly more overhead.
   * @default 10
   */
  pollTimeout?: number
  /**
   * Only return captures received strictly after this date.
   * Defaults to 60 seconds before now, so recent emails are included
   * but old ones are ignored.
   */
  after?: Date | string
}
