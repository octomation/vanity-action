// Runs the card through the schema with the cue CLI: the schema is the
// contract, so the action checks it with cue itself, not a port of its rules.
// The pinned release is downloaded and checked against its sha256 when the
// runner has no cue of that version.

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { RefusedError } from './go.mjs'

export const CUE_VERSION = 'v0.18.0'
// sha256 of the release archives, from the digests GitHub reports for them
export const CUE_SHA256 = {
  'darwin-amd64': 'd122cb6717bc6b80240882a3a85ae5d364e5483e57829c185d58214bd93206e9',
  'darwin-arm64': '9f8959a8a8bee82db08facd890b138f285c0b850b8b18125086761c0fded58a5',
  'linux-amd64': '6f763cc20c42174344fbead70737714d63a50c3fa7ec71179e67974c4f9c5f81',
  'linux-arm64': '20b99a70821f358413318d80c956d36214aa98f61307af19130d31c3490b8451',
}

export const SCHEMA = fileURLToPath(new URL('../schema/vanity.cue', import.meta.url))

const platform = () => {
  const os = { darwin: 'darwin', linux: 'linux' }[process.platform]
  const arch = { x64: 'amd64', arm64: 'arm64' }[process.arch]
  return os && arch ? `${os}-${arch}` : null
}

// onPath returns "cue" when the runner's own cue is the pinned version.
function onPath() {
  try {
    const out = execFileSync('cue', ['version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    return out.split('\n')[0].trim() === `cue version ${CUE_VERSION}` ? 'cue' : null
  } catch {
    return null
  }
}

// ensureCue returns the path of a cue binary of CUE_VERSION.
export async function ensureCue({ env = process.env, fetcher = fetch } = {}) {
  if (env.VANITY_CUE) return env.VANITY_CUE
  const local = onPath()
  if (local) return local
  const p = platform()
  if (!p) throw new RefusedError(`cue ${CUE_VERSION} has no pinned build for ${process.platform}/${process.arch}; run the job on Linux or macOS`)
  const dir = join(env.RUNNER_TEMP || tmpdir(), `vanity-action-cue-${CUE_VERSION}`)
  const bin = join(dir, 'cue')
  if (existsSync(bin)) return bin
  const [os, arch] = p.split('-')
  const name = `cue_${CUE_VERSION}_${os}_${arch}.tar.gz`
  const res = await fetcher(`https://github.com/cue-lang/cue/releases/download/${CUE_VERSION}/${name}`, { signal: AbortSignal.timeout(120_000) })
  if (!res.ok) throw new RefusedError(`downloading ${name}: ${res.status}`)
  const bytes = Buffer.from(await res.arrayBuffer())
  const sum = createHash('sha256').update(bytes).digest('hex')
  if (sum !== CUE_SHA256[p]) throw new RefusedError(`${name}: sha256 ${sum} is not the pinned ${CUE_SHA256[p]}`)
  // processes that download at once (the test files run in parallel) each
  // unpack into their own directory; the binary appears at bin only whole,
  // by an atomic rename, so no one runs a file another is still writing
  mkdirSync(dir, { recursive: true })
  const own = mkdtempSync(join(dir, 'download-'))
  try {
    const archive = join(own, name)
    writeFileSync(archive, bytes)
    execFileSync('tar', ['-xzf', archive, '-C', own, 'cue'])
    renameSync(join(own, 'cue'), bin)
  } finally {
    rmSync(own, { recursive: true, force: true })
  }
  return bin
}

// vet checks a card against a definition of the schema and returns the
// problems cue reports, empty when it passes.
export function vet(cue, card, definition = '#Card') {
  const dir = mkdtempSync(join(tmpdir(), 'vanity-card-'))
  try {
    const file = join(dir, 'index.json')
    writeFileSync(file, card)
    execFileSync(cue, ['vet', '-c', '-d', definition, SCHEMA, file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    return []
  } catch (err) {
    if (err.status === undefined || err.status === null) throw err
    const text = `${err.stderr || ''}${err.stdout || ''}`.replaceAll(dir, '.').trim()
    return text ? text.split('\n') : [`cue vet exited with ${err.status}`]
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// vetCatalog runs the check of the catalog's working copy, the one command
// of the contract, over the entries and cards of files (a Map of path to
// bytes): every cross-file rule of schema/vanity.cue applies. Returns the
// problems, empty when it passes.
export function vetCatalog(cue, files) {
  const dir = mkdtempSync(join(tmpdir(), 'vanity-catalog-'))
  try {
    const listed = []
    for (const [path, bytes] of files) {
      if (!/^modules\/.+\.json$/.test(path) && !/^cards\/.+\/index\.json$/.test(path) && !/^history\/.+\/v[0-9]+\.[0-9]+\.[0-9]+\.json$/.test(path) && !/^revoked\/.+\.json$/.test(path)) continue
      const file = join(dir, ...path.split('/'))
      mkdirSync(join(file, '..'), { recursive: true })
      writeFileSync(file, bytes)
      listed.push(file)
    }
    if (!listed.length) return []
    execFileSync(cue, ['vet', '-c', SCHEMA, '--with-context', '-l', '"files"', '-l', 'filename', ...listed.sort()], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 64 << 20,
    })
    return []
  } catch (err) {
    if (err.status === undefined || err.status === null) throw err
    const text = `${err.stderr || ''}${err.stdout || ''}`.replaceAll(`${dir}/`, '').trim()
    return text ? text.split('\n') : [`cue vet exited with ${err.status}`]
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
