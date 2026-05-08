export { MailCapture, generateTag } from './client.js'
export { Inbox } from './inbox.js'

export type {
  Capture,
  CaptureList,
  GenerateResult,
  LatestResult,
  ListOptions,
  MailCaptureOptions,
  PingResult,
  WaitForOptions,
} from './types.js'

export {
  MailCaptureError,
  MailCaptureAuthError,
  MailCaptureNotFoundError,
  MailCaptureTimeoutError,
  MailCaptureNetworkError,
  MailCaptureApiError,
} from './errors.js'

// Default export so `import MailCapture from 'mailcapture'` works
export { MailCapture as default } from './client.js'
