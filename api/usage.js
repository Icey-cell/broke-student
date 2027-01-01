import {analyticsConfig, events} from '../analytics.mjs'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const validId = value => typeof value === 'string' && uuid.test(value)

export default async function usage(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  const finish = code => res.status(code).end()
  const config = analyticsConfig(process.env)
  if (!config) return finish(404)
  if (req.method !== 'POST') return finish(405)
  if (req.headers.origin !== 'https://brokestudent.app' || req.headers.host !== 'brokestudent.app') return finish(403)
  if (req.headers['content-type'] !== 'application/json' || Number(req.headers['content-length']) > 512) return finish(400)
  const {event, browser, session, time} = req.body || {}
  if (!events.includes(event) || !validId(browser) || !validId(session) ||
      !Number.isSafeInteger(time) || Object.keys(req.body).length !== 4) return finish(400)
  // Construct a fresh request. Never forward client IP, headers, URL, or user fields.
  const now = Date.now()
  const payload = {
    api_key: config.token, event, distinct_id: browser,
    timestamp: new Date(Math.abs(now-time) < 60000 ? time : now).toISOString(),
    properties: {$session_id: session, $geoip_disable: true, $process_person_profile: false}
  }
  try {
    const result = await fetch(config.endpoint, {
      method: 'POST', headers: {'Content-Type':'application/json'},
      redirect: 'error', signal: AbortSignal.timeout(3000), body: JSON.stringify(payload)
    })
    return finish(result.ok ? 204 : 502)
  } catch {
    return finish(502)
  }
}
