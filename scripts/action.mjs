#!/usr/bin/env node
// The action's entry point: maps the inputs from action.yml to check, link
// or publish, writes the outputs and the step summary, which opens with
// every warning of the run. Exit codes: 0 success or
// nothing to do, 1 refused or an API failure, 2 usage.

import { appendFileSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { ensureCue } from '@octolab/hugs/cue'
import { vetDir } from './vet.mjs'
import { check } from './check.mjs'
import { rawOwnership } from './ownership.mjs'
import { client } from './github.mjs'
import { compareStable, isStable } from './entry.mjs'
import { requireTools, UsageError } from './go.mjs'
import { link, linkBytes } from './link.mjs'
import { annotation, attention, escape, printWarning } from './log.mjs'
import { publish } from './publish.mjs'

// VERSION is the action's own version, from package.json: written_by of
// its records and its catalog commits whatever ref the workflow pins (a tag,
// its commit, a branch). cd refuses a tag that differs from it.
export const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version

// input reads an action input the way @actions/core does.
const input = (name, env = process.env) => (env[`INPUT_${name.replace(/ /g, '_').toUpperCase()}`] || '').trim()

export { escape }

const OUTPUTS = ['decision', 'changed', 'catalog-commit', 'catalog-tag', 'card-path', 'history-path', 'module', 'name', 'entry-path', 'link']

function writeOutputs(out, env) {
  if (!env.GITHUB_OUTPUT) return
  // a value of several lines goes as a heredoc
  const lines = OUTPUTS.filter((k) => out[k] !== undefined).map((k) => {
    const value = String(out[k])
    if (!/[\r\n]/.test(value)) return `${k}=${value}\n`
    const eof = `EOF_${Math.random().toString(36).slice(2)}`
    return `${k}<<${eof}\n${value}\n${eof}\n`
  })
  appendFileSync(env.GITHUB_OUTPUT, lines.join(''))
}

// summaryOf is the usual summary of a command; main writes it after the
// warnings of the run (attention).
function summaryOf(out, dryRun) {
  const cell = (s) => String(s ?? '').replace(/[|\r\n<>`]/g, ' ')
  const rows = [
    '| Module | Decision | Scope | Packages | Catalog tag |',
    '|:--|:--|:--|--:|:--|',
    `| \`${cell(out.module)}\` ${cell(out.version)} | ${cell(out.decision)}${dryRun ? ' (dry run)' : ''} | ${cell(out.scope)} | ${cell(out.packageCount)} | ${cell(out['catalog-tag']) || '—'} |`,
  ]
  const progress = out.progress ? `\n${cell(out.progress)}${dryRun ? ' (with this release)' : ''}\n` : ''
  const card = out['card-path'] ? `\nCard: \`${cell(out['card-path'])}\`${dryRun ? ' (with this release)' : ''}\n` : ''
  return `### Vanity\n\n${rows.join('\n')}\n${progress}${card}`
}

// latestStable is the newest stable vX.Y.Z tag of a repository, or null.
export async function latestStable(rest, repository) {
  let best = null
  for (let page = 1; page <= 50; page++) {
    const tags = await rest('GET', `/repos/${repository}/tags?per_page=100&page=${page}`)
    for (const t of tags || []) if (isStable(t.name) && (!best || compareStable(t.name, best) > 0)) best = t.name
    if (!tags || tags.length < 100) break
  }
  return best
}

// latestRelease is the tag of the newest stable GitHub release of a
// repository, vX.Y.Z, neither a draft nor a prerelease; or null. A tag
// without a release is not a release: publishing it again would fail.
export async function latestRelease(rest, repository) {
  let best = null
  for (let page = 1; ; page++) {
    const releases = await rest('GET', `/repos/${repository}/releases?per_page=100&page=${page}`)
    for (const r of releases || []) {
      if (r.draft || r.prerelease || !/^v\d+\.\d+\.\d+$/.test(r.tag_name || '') || !isStable(r.tag_name)) continue
      if (!best || compareStable(r.tag_name, best) > 0) best = r.tag_name
    }
    if (!releases || releases.length < 100) break
  }
  return best
}

// releasedTag is the tag publish and link work on: the input tag, else the
// tag of the latest stable release of the repository the workflow runs in,
// read from the API. Never the ref the workflow runs on.
async function releasedTag(env, deps, command) {
  const given = input('tag', env)
  if (given) return given
  const tag = await latestRelease((deps.sourceClient || client(input('github-token', env))).rest, env.GITHUB_REPOSITORY)
  if (!tag) throw new UsageError(`${env.GITHUB_REPOSITORY} has no stable vX.Y.Z release to ${command}`)
  console.log(`tag: ${tag}, the latest stable release`)
  return tag
}

// nextPatch is the tag check assumes when none is given: the patch after
// the latest stable tag, v0.1.0 (vN.0.0 on a /vN path) for the first one.
export function nextPatch(latest, module = '') {
  if (!latest) {
    const major = /\/v([2-9]|[1-9][0-9]+)$/.exec(module)?.[1]
    return major ? `v${major}.0.0` : 'v0.1.0'
  }
  const [maj, min, pat] = latest.slice(1).split('.').map(Number)
  return `v${maj}.${min}.${pat + 1}`
}

export async function main(env = process.env, given = {}) {
  const command = input('command', env) || 'publish'
  // every warning of the run, for the summary: printed as it comes
  const warnings = []
  const print = given.warn || printWarning(given.log || console.log)
  const warn = (message, how = {}) => {
    warnings.push({ ...how, message })
    print(message, how)
  }
  const deps = { ...given, warn }
  let summary = ''
  try {
    if (command === 'vet') {
      const root = resolve(env.GITHUB_WORKSPACE || '.', input('path', env) || '.')
      const out = vetDir(deps.cue || (await ensureCue({ env })), root)
      for (const problem of out.problems) console.log(annotation('error', problem))
      for (const warning of out.warnings) warn(warning)
      const ok = out.problems.length === 0
      writeOutputs({ decision: ok ? 'pass' : 'refuse', changed: false }, env)
      if (ok) console.log(`OK ${[...out.files.keys()].filter((path) => path.endsWith('.json')).length} records`)
      return ok ? 0 : 1
    }
    requireTools()
    switch (command) {
      case 'publish': {
        const missing = ['token', 'catalog-repository'].filter((n) => !input(n, env))
        if (missing.length) throw new UsageError(`publish needs the input(s): ${missing.join(', ')}`)
        const tag = await releasedTag(env, deps, 'publish')
        // the gate admits a repository id: the one the workflow runs in
        if (!/^[1-9]\d*$/.test(env.GITHUB_REPOSITORY_ID || '')) throw new UsageError('GITHUB_REPOSITORY_ID is not set; publish runs in GitHub Actions')
        const dry = input('dry-run', env) || 'false'
        if (!['true', 'false'].includes(dry)) throw new UsageError(`dry-run must be true or false, not ${dry}`)
        const out = await publish(
          {
            workspace: env.GITHUB_WORKSPACE || process.cwd(),
            token: input('token', env),
            githubToken: input('github-token', env),
            sourceTag: tag,
            links: input('links', env),
            sourceSha: input('source-sha', env),
            callerRepository: env.GITHUB_REPOSITORY,
            repositoryId: env.GITHUB_REPOSITORY_ID,
            catalog: input('catalog-repository', env),
            name: input('name', env),
            packages: input('packages', env) || 'auto',
            dryRun: dry === 'true',
            writtenBy: `${env.GITHUB_ACTION_REPOSITORY || 'octomation/vanity-action'}@v${VERSION}`,
          },
          deps,
        )
        writeOutputs(out, env)
        summary = summaryOf(out, dry === 'true')
        break
      }
      case 'check': {
        const catalog = input('catalog-repository', env)
        if (!catalog) throw new UsageError('check needs the input catalog-repository')
        // the tag the release will get; in CI, the patch after the latest
        // stable tag
        let tag = input('tag', env)
        if (!tag) {
          const latest = await latestStable((deps.sourceClient || client(input('github-token', env))).rest, env.GITHUB_REPOSITORY)
          // no stable tag yet: the first release, by the major version of the module path
          let module = ''
          try {
            module = /^module\s+(\S+)/m.exec(readFileSync(join(env.GITHUB_WORKSPACE || process.cwd(), 'go.mod'), 'utf8'))?.[1] ?? ''
          } catch {
            module = ''
          }
          tag = nextPatch(latest, module)
          console.log(latest ? `tag: ${tag}, the patch after ${latest}; before every tag run check with that tag` : `tag: ${tag}, the first release; name another one in the input tag`)
        }
        const token = input('token', env)
        let out
        try {
          out = await check(
            { path: env.GITHUB_WORKSPACE || process.cwd(), repository: env.GITHUB_REPOSITORY, name: input('name', env), packages: input('packages', env) || 'auto', tag, catalog },
            // raw reads ownership.yml of a public showcase on github.com
            // without a token; against another API (a fake), or with clients
            // of its own, the API's contents alone
            { sourceClient: deps.sourceClient || client(input('github-token', env)), catalogClient: token ? deps.catalogClient || client(token) : null, raw: deps.sourceClient || (env.GITHUB_API_URL && env.GITHUB_API_URL !== 'https://api.github.com') ? null : rawOwnership, ...deps },
          )
        } catch (err) {
          if (err.out) writeOutputs({ ...err.out, changed: false }, env)
          throw err
        }
        writeOutputs({ ...out, changed: false }, env)
        summary = summaryOf({ ...out, scope: out.entry.scope, packageCount: out.entry.packages.length, version: tag }, false)
        break
      }
      case 'link': {
        // the link never fails the publication: the step runs with
        // continue-on-error, and "no link" is no file
        const catalog = input('catalog-repository', env)
        if (!catalog) throw new UsageError('link needs the input catalog-repository: the showcase the channel publishes into')
        const tag = await releasedTag(env, deps, 'link')
        const file = input('link-file', env)
        const workspace = env.GITHUB_WORKSPACE || process.cwd()
        const target = file ? resolve(workspace, file) : ''
        if (target) rmSync(target, { force: true })
        const out = await link(
          { path: workspace, repository: env.GITHUB_REPOSITORY, name: input('name', env), tag, showcase: catalog },
          { sourceClient: deps.sourceClient || client(input('github-token', env)), ...deps },
        )
        if (!out.link) {
          console.log(annotation('notice', `no link for ${tag}: ${out.reason}`))
          writeOutputs({ decision: 'none', changed: false, link: '' }, env)
          break
        }
        const bytes = linkBytes(out.link)
        console.log(bytes.trimEnd())
        if (target) {
          mkdirSync(dirname(target), { recursive: true })
          writeFileSync(target, bytes)
        }
        writeOutputs({ decision: 'link', changed: false, link: JSON.stringify(out.link), module: out.module }, env)
        break
      }
      default:
        throw new UsageError(`command must be check, link, publish or vet, not ${command}`)
    }
    return 0
  } catch (err) {
    if (command === 'vet') writeOutputs({ decision: 'refuse', changed: false }, env)
    console.log(annotation('error', err.message))
    return err instanceof UsageError ? 2 : 1
  } finally {
    // the warnings first, whatever the outcome; then the usual summary
    const text = attention(warnings) + summary
    if (env.GITHUB_STEP_SUMMARY && text) appendFileSync(env.GITHUB_STEP_SUMMARY, text)
  }
}

// isMain compares real paths: a file URL built from argv by hand breaks on
// spaces, non-ASCII and symlinked install paths.
function isMain() {
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
  } catch {
    return false
  }
}

if (isMain()) process.exitCode = await main()
