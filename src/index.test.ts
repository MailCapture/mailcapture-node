import { describe, it, expect, vi, beforeEach } from 'vitest'
import { MailCapture, MailCaptureAuthError, MailCaptureTimeoutError, MailCaptureNotFoundError, MailCaptureNetworkError } from './index.js'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function mockFetch(responses: Array<{ status: number; body: unknown }>) {
  let call = 0
  return vi.fn(async () => {
    const res = responses[call++ % responses.length]!
    return {
      status: res.status,
      ok: res.status >= 200 && res.status < 300,
      statusText: String(res.status),
      json: async () => res.body,
    } as Response
  })
}

// ---------------------------------------------------------------------------
// Constructor
// ---------------------------------------------------------------------------

describe('MailCapture constructor', () => {
  it('throws if no API key is provided', () => {
    expect(() => new MailCapture('')).toThrow('API key is required')
  })

  it('warns if key does not start with mc_live_ or mc_test_', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    new MailCapture('bad_key_format')
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('mc_live_'))
    warn.mockRestore()
  })

  it('does not warn for mc_live_ keys', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    new MailCapture('mc_live_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx')
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it('does not warn for mc_test_ keys', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    new MailCapture('mc_test_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx')
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })
})

// ---------------------------------------------------------------------------
// ping()
// ---------------------------------------------------------------------------

describe('ping()', () => {
  it('returns ping result and caches username', async () => {
    const fetchMock = mockFetch([{
      status: 200,
      body: {
        status: 'ok',
        username: 'alice',
        address_template: 'alice-{tag}@mailcapture.app',
        example: 'alice-signup@mailcapture.app',
      },
    }])
    vi.stubGlobal('fetch', fetchMock)

    const mc = new MailCapture('mc_live_test')
    const result = await mc.ping()

    expect(result.username).toBe('alice')
    expect(mc.username).toBe('alice')

    vi.unstubAllGlobals()
  })

  it('throws MailCaptureAuthError on 401', async () => {
    const fetchMock = mockFetch([{
      status: 401,
      body: { status: 'fail', message: 'UNAUTHORIZED', detail: 'Invalid API key' },
    }])
    vi.stubGlobal('fetch', fetchMock)

    const mc = new MailCapture('mc_live_bad')
    await expect(mc.ping()).rejects.toThrow(MailCaptureAuthError)
    await expect(mc.ping()).rejects.toThrow('Authentication failed')

    vi.unstubAllGlobals()
  })
})

// ---------------------------------------------------------------------------
// address()
// ---------------------------------------------------------------------------

describe('address()', () => {
  it('throws if ping has not been called', () => {
    const mc = new MailCapture('mc_live_test')
    expect(() => mc.address('signup')).toThrow('ping()')
  })

  it('returns correct address after ping', async () => {
    const fetchMock = mockFetch([{
      status: 200,
      body: { status: 'ok', username: 'alice', address_template: '', example: '' },
    }])
    vi.stubGlobal('fetch', fetchMock)

    const mc = new MailCapture('mc_live_test')
    await mc.ping()
    expect(mc.address('signup')).toBe('alice-signup@mailcapture.app')

    vi.unstubAllGlobals()
  })
})

// ---------------------------------------------------------------------------
// waitFor()
// ---------------------------------------------------------------------------

describe('waitFor()', () => {
  it('returns first item when email arrives immediately', async () => {
    const capture = {
      id: 'abc',
      tag: 'signup',
      subject: 'Welcome',
      otp: '123456',
      body_text: null,
      body_html: null,
      latency_ms: 100,
      status: 'captured',
      received_at: new Date().toISOString(),
    }
    const fetchMock = mockFetch([{
      status: 200,
      body: { items: [capture], count: 1, next_after: capture.received_at },
    }])
    vi.stubGlobal('fetch', fetchMock)

    const mc = new MailCapture('mc_live_test')
    const result = await mc.waitFor('signup', { timeout: 5_000 })
    expect(result.id).toBe('abc')
    expect(result.otp).toBe('123456')

    vi.unstubAllGlobals()
  })

  it('loops on 408 and returns email on second poll', async () => {
    const capture = {
      id: 'xyz',
      tag: 'signup',
      subject: 'OTP',
      otp: '999',
      body_text: null,
      body_html: null,
      latency_ms: 50,
      status: 'captured',
      received_at: new Date().toISOString(),
    }
    const fetchMock = mockFetch([
      { status: 408, body: { status: 'error', message: 'REQUEST_TIMEOUT', detail: '' } },
      { status: 200, body: { items: [capture], count: 1, next_after: capture.received_at } },
    ])
    vi.stubGlobal('fetch', fetchMock)

    const mc = new MailCapture('mc_live_test')
    const result = await mc.waitFor('signup', { timeout: 30_000, pollTimeout: 1 })
    expect(result.id).toBe('xyz')

    vi.unstubAllGlobals()
  })

  it('throws MailCaptureTimeoutError when deadline passes', async () => {
    const fetchMock = mockFetch([
      { status: 408, body: {} },
    ])
    vi.stubGlobal('fetch', fetchMock)

    const mc = new MailCapture('mc_live_test')
    await expect(
      mc.waitFor('signup', { timeout: 100, pollTimeout: 1 })
    ).rejects.toThrow(MailCaptureTimeoutError)

    vi.unstubAllGlobals()
  })

  it('MailCaptureTimeoutError has correct tag and waitedMs', async () => {
    vi.stubGlobal('fetch', mockFetch([{ status: 408, body: {} }]))

    const mc = new MailCapture('mc_live_test')
    try {
      await mc.waitFor('password-reset', { timeout: 100 })
      expect.fail('should have thrown')
    } catch (err) {
      expect(err).toBeInstanceOf(MailCaptureTimeoutError)
      const te = err as MailCaptureTimeoutError
      expect(te.tag).toBe('password-reset')
      expect(te.waitedMs).toBe(100)
    }

    vi.unstubAllGlobals()
  })
})

// ---------------------------------------------------------------------------
// list()
// ---------------------------------------------------------------------------

describe('list()', () => {
  it('returns capture list', async () => {
    const fetchMock = mockFetch([{
      status: 200,
      body: { items: [], count: 0 },
    }])
    vi.stubGlobal('fetch', fetchMock)

    const mc = new MailCapture('mc_live_test')
    const result = await mc.list({ tag: 'signup', limit: 10 })
    expect(result.items).toEqual([])
    expect(result.count).toBe(0)

    const url = (fetchMock.mock.calls[0] as unknown[])[0] as string
    expect(url).toContain('tag=signup')
    expect(url).toContain('limit=10')

    vi.unstubAllGlobals()
  })
})

// ---------------------------------------------------------------------------
// get()
// ---------------------------------------------------------------------------

describe('get()', () => {
  it('throws if no ID provided', async () => {
    const mc = new MailCapture('mc_live_test')
    await expect(mc.get('')).rejects.toThrow('capture ID is required')
  })

  it('throws MailCaptureNotFoundError on 404', async () => {
    vi.stubGlobal('fetch', mockFetch([{
      status: 404,
      body: { status: 'fail', message: 'NOT_FOUND', detail: 'Resource not found' },
    }]))

    const mc = new MailCapture('mc_live_test')
    await expect(mc.get('nonexistent')).rejects.toThrow(MailCaptureNotFoundError)

    vi.unstubAllGlobals()
  })
})

// ---------------------------------------------------------------------------
// delete()
// ---------------------------------------------------------------------------

describe('delete()', () => {
  it('throws if no tag provided', async () => {
    const mc = new MailCapture('mc_live_test')
    await expect(mc.delete('')).rejects.toThrow('tag is required')
  })

  it('resolves on 204', async () => {
    vi.stubGlobal('fetch', mockFetch([{ status: 204, body: null }]))

    const mc = new MailCapture('mc_live_test')
    await expect(mc.delete('signup')).resolves.toBeUndefined()

    vi.unstubAllGlobals()
  })
})

// ---------------------------------------------------------------------------
// inbox()
// ---------------------------------------------------------------------------

describe('inbox()', () => {
  it('returns an Inbox with the correct tag', () => {
    const mc = new MailCapture('mc_live_test')
    const inbox = mc.inbox('signup')
    expect(inbox.tag).toBe('signup')
  })

  it('throws if no tag provided', () => {
    const mc = new MailCapture('mc_live_test')
    expect(() => mc.inbox('')).toThrow('tag is required')
  })

  it('inbox.address throws if ping not called', () => {
    const mc = new MailCapture('mc_live_test')
    const inbox = mc.inbox('signup')
    expect(() => inbox.address).toThrow('ping()')
  })
})

// ---------------------------------------------------------------------------
// Network errors
// ---------------------------------------------------------------------------

describe('network errors', () => {
  it('throws MailCaptureNetworkError when fetch fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')))

    const mc = new MailCapture('mc_live_test')
    await expect(mc.ping()).rejects.toThrow(MailCaptureNetworkError)

    vi.unstubAllGlobals()
  })
})
