/**
 * Example: OTP / 2FA email integration test
 *
 * This pattern works with any test runner (Vitest, Jest, Mocha, etc.).
 * The key flow:
 *   1. Clear the inbox before the test
 *   2. Trigger the action that sends the email
 *   3. Call waitFor() — it returns as soon as the email arrives
 *   4. Assert on the captured email
 *   5. Clean up
 */

import { MailCapture, MailCaptureTimeoutError } from '../src/index.js'

const mc = new MailCapture(process.env['MAILCAPTURE_API_KEY']!)

// -----------------------------------------------------------------------
// Example 1: OTP code extraction (signup flow)
// -----------------------------------------------------------------------

async function testSignupOtp() {
  const { username } = await mc.ping()
  const captureEmail = `${username}-signup@mailcapture.app`

  // Clear any old captures so we don't accidentally read a stale email
  await mc.delete('signup')

  // Trigger the email (replace with your real signup call)
  console.log(`Signing up with: ${captureEmail}`)
  // await yourApp.register({ email: captureEmail })

  // Wait up to 15 seconds for the email to arrive
  const email = await mc.waitFor('signup', { timeout: 15_000 })

  console.log('Email arrived!')
  console.log('Subject:', email.subject)
  console.log('OTP:', email.otp)        // e.g. "123456"
  console.log('Latency:', email.latency_ms, 'ms')

  // assert(email.otp === '123456')

  await mc.delete('signup')
}

// -----------------------------------------------------------------------
// Example 2: Using the Inbox abstraction (cleaner for multi-step tests)
// -----------------------------------------------------------------------

async function testPasswordReset() {
  await mc.ping()

  const inbox = mc.inbox('password-reset')

  // Clear before test
  await inbox.clear()

  // Trigger the reset
  console.log(`Sending reset to: ${inbox.address}`)
  // await yourApp.requestPasswordReset(inbox.address)

  // Wait for the email
  const email = await inbox.waitFor({ timeout: 15_000 })
  console.log('Reset link:', email.body_text?.match(/https:\/\/\S+/)?.[0])

  await inbox.clear()
}

// -----------------------------------------------------------------------
// Example 3: Handling timeout gracefully
// -----------------------------------------------------------------------

async function testWithTimeoutHandling() {
  try {
    const email = await mc.waitFor('signup', { timeout: 10_000 })
    console.log('Got it:', email.subject)
  } catch (err) {
    if (err instanceof MailCaptureTimeoutError) {
      console.error(`Timed out waiting for "${err.tag}" after ${err.waitedMs}ms`)
      console.error('Did the email actually send? Check your email service logs.')
    } else {
      throw err
    }
  }
}

// -----------------------------------------------------------------------
// Example 4: Multiple inboxes in one test suite (parallel tests)
// -----------------------------------------------------------------------

async function testMultipleInboxes() {
  await mc.ping()

  // Each tag is independent — safe to run concurrently
  const signupInbox = mc.inbox('signup')
  const resetInbox = mc.inbox('password-reset')
  const inviteInbox = mc.inbox('invite')

  await Promise.all([signupInbox.clear(), resetInbox.clear(), inviteInbox.clear()])

  // Trigger emails
  // await yourApp.register(signupInbox.address)
  // await yourApp.requestReset(resetInbox.address)
  // await yourApp.sendInvite(inviteInbox.address)

  const [signupEmail, resetEmail, inviteEmail] = await Promise.all([
    signupInbox.waitFor({ timeout: 15_000 }),
    resetInbox.waitFor({ timeout: 15_000 }),
    inviteInbox.waitFor({ timeout: 15_000 }),
  ])

  console.log('Signup OTP:', signupEmail.otp)
  console.log('Reset subject:', resetEmail.subject)
  console.log('Invite subject:', inviteEmail.subject)
}

// -----------------------------------------------------------------------
// Example 5: Local development (pointing at a local server)
// -----------------------------------------------------------------------

async function testLocalDevelopment() {
  const localMc = new MailCapture('mc_live_your_key_here', {
    baseUrl: 'http://localhost:3002',
  })

  const result = await localMc.ping()
  console.log('Connected to local server, username:', result.username)
}

// Run all examples
;(async () => {
  try {
    await testSignupOtp()
    await testPasswordReset()
    await testWithTimeoutHandling()
    await testLocalDevelopment()
  } catch (err) {
    console.error(err)
    process.exit(1)
  }
})()
