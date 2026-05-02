import type {
  Capture,
  CaptureList,
  LatestResult,
  ListOptions,
  MailCaptureOptions,
  PingResult,
  WaitForOptions,
} from './types.js'
import {
  MailCaptureApiError,
  MailCaptureAuthError,
  MailCaptureNetworkError,
  MailCaptureNotFoundError,
  MailCaptureTimeoutError,
} from './errors.js'
import { Inbox } from './inbox.js'

const DEFAULT_BASE_URL = 'https://mailcapture.app'
const DEFAULT_REQUEST_TIMEOUT_MS = 10_000
const MAX_SERVER_POLL_SECONDS = 30
const SERVER_POLL_BUFFER_MS = 5_000

/**
 * MailCapture SDK client.
 *
 * All methods require a valid API key passed to the constructor.
 * Get yours at https://mailcapture.app/admin/api-keys
 *
 * @example
 * import MailCapture from 'mailcapture'
 *
 * const mc = new MailCapture(process.env.MAILCAPTURE_API_KEY)
 * const { username } = await mc.ping()
 *
 * // In your test:
 * await registerUser(`${username}-signup@mailcapture.app`)
 * const email = await mc.waitFor('signup', { timeout: 15_000 })
 * expect(email.otp).toBe('123456')
 */
export class MailCapture {
  private readonly _apiKey: string
  private readonly _baseUrl: string
  private readonly _requestTimeout: number
  private _username: string | null = null

  constructor(apiKey: string, options?: MailCaptureOptions) {
    if (!apiKey || typeof apiKey !== 'string') {
      throw new Error(
        'MailCapture: API key is required.\n' +
          '  new MailCapture("mc_live_...")\n' +
          '  or\n' +
          '  new MailCapture(process.env.MAILCAPTURE_API_KEY)',
      )
    }
    if (!apiKey.startsWith('mc_live_') && !apiKey.startsWith('mc_test_')) {
      console.warn(
        '[mailcapture] Warning: API key does not start with "mc_live_" or "mc_test_".\n' +
          '  Make sure you copied the full key from https://mailcapture.app/admin/api-keys',
      )
    }

    this._apiKey = apiKey
    this._baseUrl = (options?.baseUrl ?? DEFAULT_BASE_URL).replace(/\/$/, '')
    this._requestTimeout = options?.requestTimeout ?? DEFAULT_REQUEST_TIMEOUT_MS
  }

  // ---------------------------------------------------------------------------
  // Public API

  /**
   * Validate your API key and retrieve your capture address template.
   *
   * Also caches your `username` so {@link address} works without a network call.
   *
   * @example
   * const { username, address_template } = await mc.ping()
   * // username: "alice"
   * // address_template: "alice-{tag}@mailcapture.app"
   */
  async ping(): Promise<PingResult> {
    const result = await this._request<PingResult>('GET', '/v1/ping')
    this._username = result.username
    return result
  }

  /**
   * Wait for an email to arrive at the given tag and return it.
   *
   * This is the main method for integration tests. It long-polls the API
   * efficiently — the server holds the connection open and responds the
   * moment an email arrives.
   *
   * The `after` cursor defaults to 60 seconds ago, so recent emails are
   * included but old ones from previous test runs are ignored. For maximum
   * isolation, call `delete(tag)` before triggering the email, then call
   * `waitFor` with `after: new Date()`.
   *
   * @throws {MailCaptureTimeoutError} if no email arrives before `timeout`.
   * @throws {MailCaptureAuthError} if the API key is invalid.
   *
   * @example
   * // Basic usage
   * const email = await mc.waitFor('signup', { timeout: 15_000 })
   * expect(email.otp).toBeDefined()
   *
   * @example
   * // Maximum isolation: clear first, then wait
   * await mc.delete('signup')
   * await triggerSignup(email)
   * const email = await mc.waitFor('signup', { timeout: 15_000 })
   */
  async waitFor(tag: string, options?: WaitForOptions): Promise<Capture> {
    const totalMs = options?.timeout ?? 30_000
    const pollSeconds = Math.min(
      Math.max(1, options?.pollTimeout ?? 10),
      MAX_SERVER_POLL_SECONDS,
    )
    const deadline = Date.now() + totalMs

    let after: Date
    if (options?.after) {
      after =
        typeof options.after === 'string' ? new Date(options.after) : options.after
    } else {
      after = new Date(Date.now() - 60_000)
    }

    while (Date.now() < deadline) {
      const remainingMs = deadline - Date.now()
      if (remainingMs <= 0) break

      const effectivePollSeconds = Math.min(
        pollSeconds,
        Math.max(1, Math.ceil(remainingMs / 1000)),
      )

      const result = await this._latest(tag, {
        timeout: effectivePollSeconds,
        after,
      })

      if (result !== null) {
        if (result.items.length > 0) {
          return result.items[0]!
        }
        // Advance cursor so we don't re-poll items we already checked
        after = new Date(result.next_after)
      }
    }

    const addressHint = this._username
      ? `Make sure you're sending to ${this._username}-${tag}@mailcapture.app.`
      : `Check that you're sending to the right capture address (run ping() to get your username).`

    throw new MailCaptureTimeoutError(tag, totalMs, addressHint)
  }

  /**
   * List recent captures (newest first).
   *
   * @example
   * const { items } = await mc.list({ tag: 'signup', limit: 10 })
   */
  async list(options?: ListOptions): Promise<CaptureList> {
    const params: Record<string, string> = {}
    if (options?.tag != null) params['tag'] = options.tag
    if (options?.limit != null) params['limit'] = String(options.limit)
    if (options?.after != null) {
      params['after'] =
        typeof options.after === 'string'
          ? options.after
          : options.after.toISOString()
    }
    return this._request<CaptureList>('GET', '/v1/captures', params)
  }

  /**
   * Get a single capture by ID.
   *
   * @throws {MailCaptureNotFoundError} if the capture does not exist.
   *
   * @example
   * const capture = await mc.get('e0f5922d-d8a9-4b03-bc60-9507b2e2f665')
   */
  async get(id: string): Promise<Capture> {
    if (!id) throw new Error('MailCapture.get: capture ID is required')
    return this._request<Capture>('GET', `/v1/captures/${encodeURIComponent(id)}`)
  }

  /**
   * Delete all captures for a tag.
   *
   * Call this before each test to start with a clean inbox.
   *
   * @example
   * beforeEach(() => mc.delete('signup'))
   *
   * @example
   * afterAll(() => mc.delete('signup'))
   */
  async delete(tag: string): Promise<void> {
    if (!tag) throw new Error('MailCapture.delete: tag is required')
    await this._request<void>('DELETE', `/v1/captures/${encodeURIComponent(tag)}`)
  }

  /**
   * Get a scoped {@link Inbox} for a specific tag.
   *
   * Inboxes are the cleanest way to write per-test email assertions.
   *
   * @example
   * const inbox = mc.inbox('password-reset')
   * await inbox.clear()
   * await triggerPasswordReset(user.email)
   * const email = await inbox.waitFor({ timeout: 10_000 })
   * expect(email.otp).toBeDefined()
   */
  inbox(tag: string): Inbox {
    if (!tag) throw new Error('MailCapture.inbox: tag is required')
    return new Inbox(this, tag)
  }

  /**
   * Get the full capture email address for a given tag.
   *
   * Synchronous — requires `ping()` to have been called first.
   *
   * @throws {Error} if `ping()` hasn't been called yet.
   *
   * @example
   * await mc.ping()
   * await registerUser(mc.address('signup'))
   * // => e.g. "alice-signup@mailcapture.app"
   */
  address(tag: string): string {
    if (!this._username) {
      throw new Error(
        'MailCapture.address: username is not known yet.\n' +
          '  Call `await mc.ping()` first to fetch your username, then use `mc.address(tag)`.',
      )
    }
    return `${this._username}-${tag}@mailcapture.app`
  }

  /**
   * Your MailCapture username, set after a successful `ping()` call.
   * `null` until `ping()` is called.
   */
  get username(): string | null {
    return this._username
  }

  // ---------------------------------------------------------------------------
  // Internals

  /** Long-poll endpoint. Returns `null` on server-side timeout (408). */
  private async _latest(
    tag: string,
    opts: { timeout: number; after: Date },
  ): Promise<LatestResult | null> {
    const params: Record<string, string> = {
      timeout: String(opts.timeout),
      after: opts.after.toISOString(),
    }
    const clientTimeoutMs = opts.timeout * 1000 + SERVER_POLL_BUFFER_MS
    const response = await this._fetch(
      'GET',
      `/v1/latest/${encodeURIComponent(tag)}`,
      params,
      clientTimeoutMs,
    )

    if (response.status === 408) {
      // Server polled for the full timeout period and found nothing — not an error, just loop
      return null
    }

    if (!response.ok) {
      const body = await response.json().catch(() => ({}))
      this._throwApiError(response.status, body)
    }

    return response.json() as Promise<LatestResult>
  }

  private async _request<T>(
    method: string,
    path: string,
    params?: Record<string, string>,
  ): Promise<T> {
    const response = await this._fetch(method, path, params, this._requestTimeout)

    if (response.status === 204) {
      return undefined as unknown as T
    }

    let body: unknown
    try {
      body = await response.json()
    } catch {
      throw new MailCaptureApiError(
        response.status,
        'INVALID_RESPONSE',
        `Received a non-JSON response from ${this._baseUrl}${path}. ` +
          `Status: ${response.status} ${response.statusText}`,
      )
    }

    if (!response.ok) {
      this._throwApiError(response.status, body)
    }

    return body as T
  }

  private async _fetch(
    method: string,
    path: string,
    params?: Record<string, string>,
    timeoutMs: number = this._requestTimeout,
  ): Promise<Response> {
    let url = `${this._baseUrl}${path}`
    if (params && Object.keys(params).length > 0) {
      url = `${url}?${new URLSearchParams(params)}`
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)

    try {
      const response = await fetch(url, {
        method,
        headers: {
          'X-API-Key': this._apiKey,
          Accept: 'application/json',
        },
        signal: controller.signal,
      })
      return response
    } catch (err) {
      const isAbort = (err as Error)?.name === 'AbortError'
      if (isAbort) {
        throw new MailCaptureNetworkError(
          this._baseUrl,
          new Error(`Request timed out after ${timeoutMs}ms`),
        )
      }
      throw new MailCaptureNetworkError(this._baseUrl, err)
    } finally {
      clearTimeout(timer)
    }
  }

  private _throwApiError(status: number, body: unknown): never {
    const err = body as { message?: string; detail?: string } | null
    const code = err?.message ?? 'UNKNOWN_ERROR'
    const detail = err?.detail

    switch (status) {
      case 401:
        throw new MailCaptureAuthError(detail)
      case 404:
        throw new MailCaptureNotFoundError(detail)
      default:
        throw new MailCaptureApiError(status, code, detail)
    }
  }
}
