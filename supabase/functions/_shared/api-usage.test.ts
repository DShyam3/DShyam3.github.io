import { createUsageBatcher, measuredFetch, outcomeFromStatus } from './api-usage.ts'
import { assertEquals } from './test-assert.ts'

function spy() {
  const usage = createUsageBatcher('edge')
  const events: Record<string, unknown>[] = []
  const record = usage.record
  usage.record = (event) => {
    events.push(event as unknown as Record<string, unknown>)
    record(event)
  }
  return { usage, events }
}

Deno.test('measuredFetch records the status against the hostname only', async () => {
  const { usage, events } = spy()
  const wrapped = measuredFetch(() => Promise.resolve(new Response('x', { status: 404, statusText: 'private path' })), usage, 'link_check')
  const res = await wrapped('https://example.com/private/path?token=1')
  assertEquals(res.status, 404)
  assertEquals(events.length, 1)
  assertEquals(events[0].provider, 'link_check')
  assertEquals(events[0].endpoint, 'example.com')
  assertEquals(events[0].statusCode, 404)
  assertEquals(events[0].errorMessage, 'HTTP 404')
  assertEquals(typeof events[0].durationMs, 'number')
})

Deno.test('measuredFetch records a thrown fetch as an error and rethrows', async () => {
  const { usage, events } = spy()
  const wrapped = measuredFetch(() => Promise.reject(new Error('boom')), usage, 'link_check')
  let thrown = ''
  try {
    await wrapped(new URL('https://example.org/a'))
  } catch (err) {
    thrown = (err as Error).message
  }
  assertEquals(thrown, 'boom')
  assertEquals(events[0].endpoint, 'example.org')
  assertEquals(events[0].statusCode, null)
  assertEquals(events[0].outcome, 'error')
  assertEquals(events[0].errorMessage, 'Fetch failed')
})

Deno.test('measuredFetch honours a custom endpointOf', async () => {
  const { usage, events } = spy()
  const wrapped = measuredFetch(() => Promise.resolve(new Response('ok')), usage, 'p', () => 'custom')
  await wrapped('https://example.com/x')
  assertEquals(events[0].endpoint, 'custom')
})

Deno.test('a title TMDB has removed is an answer; a 404 anywhere else is still an error', () => {
  assertEquals(outcomeFromStatus(404, 'tmdb'), 'ok')
  assertEquals(outcomeFromStatus(404, 'link_check'), 'error')
  assertEquals(outcomeFromStatus(404), 'error')
  assertEquals(outcomeFromStatus(500, 'tmdb'), 'error')
  assertEquals(outcomeFromStatus(429, 'tmdb'), 'rate_limited')
})
