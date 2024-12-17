// The Pages guardrails of the documentation site: .github/scripts/pages.mjs.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { test } from 'node:test'

import { expectedSite, pagesCheck, pagesConfig, settingsCheck, siteEnv, smoke, smokeOnce } from '../.github/scripts/pages.mjs'

const PAGES = { cname: 'vanity-action.octolab.org', https_enforced: true, build_type: 'workflow' }
const SLUG = 'octomation/vanity-action'

test('settings.json declares the custom domain with HTTPS enforced', () => {
  assert.deepEqual(pagesConfig(), PAGES)
})

test('the expected site is the custom domain, or the default one', () => {
  assert.equal(expectedSite(PAGES, SLUG), 'https://vanity-action.octolab.org/')
  assert.equal(expectedSite(null, SLUG), 'https://octomation.github.io/vanity-action/')
  assert.equal(expectedSite(null, 'Octo/octo.github.io'), 'https://octo.github.io/')
  assert.equal(expectedSite(null, null), null)
  assert.deepEqual(siteEnv(PAGES, SLUG), { SITE_URL: 'https://vanity-action.octolab.org/', BASE_PATH: '' })
  assert.deepEqual(siteEnv(null, SLUG), { SITE_URL: 'https://octomation.github.io/vanity-action/', BASE_PATH: '/vanity-action' })
})

test('the Pages URL must be the expected one', () => {
  assert.deepEqual(pagesCheck('https://vanity-action.octolab.org', PAGES, SLUG), [])
  assert.match(pagesCheck('https://octomation.github.io/vanity-action/', PAGES, SLUG)[0], /expects https:\/\/vanity-action\.octolab\.org\//)
  assert.match(pagesCheck('', PAGES, SLUG)[0], /configure-pages/)
  assert.match(pagesCheck('http://vanity-action.octolab.org/', PAGES, SLUG)[0], /turn on Enforce HTTPS/)
})

test('the Pages settings on GitHub must match, HTTPS enforced', () => {
  const site = {
    build_type: 'workflow', cname: 'vanity-action.octolab.org', https_enforced: true,
    https_certificate: { state: 'approved' }, protected_domain_state: 'verified',
  }
  assert.deepEqual(settingsCheck(site, PAGES, SLUG), [])
  assert.match(settingsCheck(null, PAGES, SLUG)[0], /not enabled/)
  assert.match(settingsCheck({ ...site, https_enforced: false }, PAGES, SLUG)[0], /Enforce HTTPS is off/)
  assert.match(settingsCheck({ ...site, build_type: 'legacy' }, PAGES, SLUG)[0], /builds from legacy/)
  assert.match(settingsCheck({ ...site, cname: null }, PAGES, SLUG)[0], /the default/)
  assert.match(settingsCheck({ ...site, https_certificate: { state: 'new', description: 'pending' } }, PAGES, SLUG)[0], /certificate .* is new/)
  assert.match(settingsCheck({ ...site, protected_domain_state: 'unverified' }, PAGES, SLUG)[0], /not verified/)
})

// serve answers like GitHub Pages: the site under base, its own 404, and a
// redirect from the old base to the new one.
async function serve(routes) {
  const server = createServer((req, res) => {
    const route = routes(req.url, `http://${req.headers.host}`)
    res.writeHead(route.status, route.headers || {})
    res.end(req.method === 'HEAD' ? undefined : route.body || '')
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((resolve) => server.close(resolve)) }
}

const html = (origin, base) => `<html><head><link href="${base}/_next/static/css/a.css" rel="stylesheet"><script src="${base}/_next/static/chunks/a.js"></script>
<meta property="og:image" content="${origin}${base}/thumb.png"></head></html>`

function pagesSite(base) {
  return (url, origin) => {
    if (url === `${base}/` || url === `${base}/changelog/`) return { status: 200, headers: { 'content-type': 'text/html' }, body: html(origin, base) }
    if (url.startsWith(`${base}/_next/static/`)) return { status: 200 }
    if (url === `${base}/thumb.png`) return { status: 200, headers: { 'content-type': 'image/png' } }
    if (url.startsWith('/old/')) return { status: 301, headers: { location: `${origin}${base}/${url.slice(5)}` } }
    return { status: 404, headers: { 'content-type': 'text/html' }, body: html(origin, base) }
  }
}

test('smoke passes on a site that serves its pages, assets and 404', async () => {
  const srv = await serve(pagesSite('/site'))
  try {
    assert.deepEqual(await smokeOnce(`${srv.origin}/site/`, `${srv.origin}/old/`), [])
  } finally {
    await srv.close()
  }
})

test('smoke names a stale base path and a missing redirect', async () => {
  const srv = await serve((url, origin) => {
    if (url === '/site/' || url === '/site/changelog/') return { status: 200, headers: { 'content-type': 'text/html' }, body: html(origin, '/other') }
    if (url === '/other/thumb.png') return { status: 200, headers: { 'content-type': 'image/png' } }
    return { status: 404, body: 'not found' }
  })
  try {
    const errors = await smokeOnce(`${srv.origin}/site/`, `${srv.origin}/old/`)
    assert.ok(errors.some((e) => /built for another base path/.test(e)), errors.join('\n'))
    assert.ok(errors.some((e) => /og:image .* is outside/.test(e)), errors.join('\n'))
    assert.ok(errors.some((e) => /want the site's own 404/.test(e)), errors.join('\n'))
    assert.ok(errors.some((e) => /old\/changelog\/: HTTP 404 .* want a redirect/.test(e)), errors.join('\n'))
    assert.deepEqual(await smoke(`${srv.origin}/site/`, { retries: -1 }), ['--retries must be a non-negative integer, got -1'])
    assert.match((await smoke(undefined, { retries: 0 }))[0], /must be http\(s\)/)
  } finally {
    await srv.close()
  }
})

// fakeHTTPS answers like a Pages site at https://docs.example/, whose plain
// HTTP address answers with plain, and whose default URL redirects to it.
function fakeHTTPS(plain) {
  const site = 'https://docs.example/'
  const page = `<html><link href="/_next/static/a.css"><script src="/_next/static/a.js"></script><meta property="og:image" content="${site}thumb.png"></html>`
  return async (url) => {
    if (url.startsWith('http://docs.example/')) return plain(url)
    if (url.startsWith('https://owner.github.io/docs/')) return { status: 301, type: '', location: url.replace('https://owner.github.io/docs/', site), text: '' }
    if (url === site || url === `${site}changelog/`) return { status: 200, type: 'text/html', location: null, text: page }
    if (url.includes('/_next/static/')) return { status: 200, type: 'text/css', location: null, text: '' }
    if (url === `${site}thumb.png`) return { status: 200, type: 'image/png', location: null, text: '' }
    return { status: 404, type: 'text/html', location: null, text: page }
  }
}

test('smoke requires plain HTTP to redirect to HTTPS', async () => {
  const site = 'https://docs.example/'
  const fallback = 'https://owner.github.io/docs/'
  const redirect = fakeHTTPS((url) => ({ status: 301, type: '', location: url.replace('http:', 'https:'), text: '' }))
  assert.deepEqual(await smokeOnce(site, fallback, redirect), [])

  const served = fakeHTTPS(() => ({ status: 200, type: 'text/html', location: null, text: '<html></html>' }))
  assert.match((await smokeOnce(site, fallback, served)).join('\n'), /http:\/\/docs\.example\/changelog\/: HTTP 200 .* turn on Enforce HTTPS/)

  const elsewhere = fakeHTTPS(() => ({ status: 301, type: '', location: 'https://elsewhere.example/', text: '' }))
  assert.match((await smokeOnce(site, fallback, elsewhere)).join('\n'), /want a redirect to https:\/\/docs\.example\/changelog\//)
})

test('smoke retries while Pages serves the previous deployment', async () => {
  const good = fakeHTTPS((url) => ({ status: 301, type: '', location: url.replace('http:', 'https:'), text: '' }))
  let calls = 0
  const stale = async (url, init) => (url === 'https://docs.example/' && ++calls === 1 ? { status: 404, type: 'text/html', location: null, text: '' } : good(url, init))
  assert.deepEqual(await smoke('https://docs.example', { retries: 1, wait: 0, get: stale, fallback: 'https://owner.github.io/docs/' }), [])
  assert.equal(calls, 2)
  calls = 0
  const errors = await smoke('https://docs.example', { retries: 0, wait: 0, get: stale })
  assert.match(errors[0], /HTTP 404, want an HTML page/)
})
