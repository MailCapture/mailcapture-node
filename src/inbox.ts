import type { MailCapture } from './client.js'
import type { Capture, CaptureList, ListOptions, WaitForOptions } from './types.js'

/**
 * A scoped handle for a single capture inbox (tag).
 * Created via `mc.inbox('my-tag')`.
 *
 * Inboxes keep test code clean by binding the tag once and letting you
 * call `waitFor`, `list`, and `clear` without repeating the tag.
 *
 * @example
 * const inbox = mc.inbox('password-reset')
 * await inbox.clear()
 * await triggerPasswordReset(user.email)
 * const email = await inbox.waitFor({ timeout: 15_000 })
 * const link = email.body_text?.match(/https:\/\/\S+/)?.[0]
 */
export class Inbox {
  /** The tag this inbox is scoped to. */
  readonly tag: string

  private readonly _client: MailCapture

  constructor(client: MailCapture, tag: string) {
    this._client = client
    this.tag = tag
  }

  /**
   * The full capture email address for this inbox.
   *
   * Requires `client.ping()` to have been called first so the SDK
   * knows your username.
   *
   * @throws {Error} if `ping()` hasn't been called yet.
   *
   * @example
   * await mc.ping()
   * const inbox = mc.inbox('signup')
   * await registerUser(inbox.address)  // e.g. "alice-signup@mailcapture.app"
   */
  get address(): string {
    return this._client.address(this.tag)
  }

  /**
   * Wait for an email to arrive in this inbox.
   *
   * Long-polls the API and returns as soon as an email arrives,
   * or throws {@link MailCaptureTimeoutError} if the timeout is reached.
   *
   * @example
   * const email = await inbox.waitFor({ timeout: 15_000 })
   * expect(email.otp).toBe('123456')
   */
  async waitFor(options?: WaitForOptions): Promise<Capture> {
    return this._client.waitFor(this.tag, options)
  }

  /**
   * List recent captures in this inbox (newest first).
   *
   * @example
   * const { items } = await inbox.list({ limit: 5 })
   */
  async list(options?: Omit<ListOptions, 'tag'>): Promise<CaptureList> {
    return this._client.list({ ...options, tag: this.tag })
  }

  /**
   * Delete all captures in this inbox.
   *
   * Call this before each test to ensure a clean starting state.
   *
   * @example
   * beforeEach(() => inbox.clear())
   */
  async clear(): Promise<void> {
    return this._client.delete(this.tag)
  }
}
