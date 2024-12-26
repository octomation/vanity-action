// ownership.yml: the names a showcase holds, one line per name, at the root
// of the showcase, in its git history. The first publication of a name
// claims it, a maintainer may reserve a name by hand, and only removing its
// line frees it; a revocation does not. The gate admits publishers and never
// reads this file.
//
//   <name>: {"<repository id>": "owner/repo"}
//
// One line per name and nothing else: no comments, no blank lines, no
// indentation, no other keys; LF line ends and a newline at the end of the
// file; an empty file holds no names. The lines are sorted bytewise by name,
// every name once. It is valid YAML, parsed by this line grammar alone. The
// label owner/repo is for people: the id decides, and a stale label is
// rewritten by the next publication of the name.

export const FILE = 'ownership.yml'

// LABEL is the shape of the owner/repo of a line, the gate's.
export const LABEL = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/
const ID = /^[1-9][0-9]*$/
const LINE = /^([^:\s"'{}]+): \{"([^"]*)": "([^"]*)"\}$/

export const EXPECTED = `expected <name>: {"<repository id>": "owner/repo"}`
export const MISSING = `${FILE} is missing; every showcase holds its names in it`

const isId = (s) => ID.test(s) && Number.isSafeInteger(Number(s))
const before = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)) < 0

export class OwnershipError extends Error {}

const byBytes = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b))

// parseOwnership reads the text of ownership.yml: { entries, problems },
// entries a Map of name to { id, label, line } (id the decimal string),
// problems [] or the one message naming the first line that breaks the
// grammar. isName is the domain's rule for a name.
export function parseOwnership(text, { isName = () => true } = {}) {
  const entries = new Map()
  if (text === '') return { entries, problems: [] }
  const lines = text.split('\n')
  // the text after the last newline: empty when the file ends with one
  const tail = lines.pop()
  if (tail !== '') lines.push(null)
  let last = null
  for (let i = 0; i < lines.length; i++) {
    const n = i + 1
    // a last line without its newline is not a line of the form
    const m = lines[i] === null ? null : LINE.exec(lines[i])
    if (!m || !isName(m[1]) || !isId(m[2]) || !LABEL.test(m[3])) return { entries, problems: [`${FILE}:${n}: ${EXPECTED}`] }
    const [, name, id, label] = m
    if (entries.has(name)) return { entries, problems: [`${FILE}:${n}: ${name} appears twice`] }
    if (last !== null && !before(last, name)) return { entries, problems: [`${FILE}:${n}: ${name} is out of order; lines are sorted by name`] }
    entries.set(name, { id, label, line: n })
    last = name
  }
  return { entries, problems: [] }
}

// readOwnership is parseOwnership that refuses: the entries, or an
// OwnershipError with the first problem. bytes null is a missing file.
export function readOwnership(bytes, opts) {
  if (bytes === null || bytes === undefined) throw new OwnershipError(MISSING)
  const { entries, problems } = parseOwnership(Buffer.isBuffer(bytes) ? bytes.toString('utf8') : bytes, opts)
  if (problems.length) throw new OwnershipError(problems[0])
  return entries
}

// lineOf writes the line of one name.
export const lineOf = (name, id, label) => `${name}: {${JSON.stringify(String(id))}: ${JSON.stringify(label)}}`

// formatOwnership writes the entries in the form parseOwnership reads back:
// sorted bytewise by name, a newline after every line, '' for none.
export function formatOwnership(entries) {
  const names = [...entries.keys()].sort(byBytes)
  return names.map((n) => `${lineOf(n, entries.get(n).id, entries.get(n).label)}\n`).join('')
}

// heldBy is the refusal of a name whose line names another repository.
export const heldBy = (name, e) => `${name} is held by ${e.label} (repository ${e.id}) in ${FILE}; choose another name, or a maintainer moves the line`

// noLine is the check's error of a name with records and no line.
export const noLine = (name) => `${name} has records but no line in ${FILE}`

// notHolder is the check's error of a record of another repository than its
// name's line gives.
export const notHolder = (path, id, name, e) => `${path}: repository ${id} does not hold ${name}; ${FILE} gives it to ${e.label} (${e.id})`

// claim decides what a publication of name by the repository id, now
// called label, does to the entries: { status, entries, notice }. status is
// held (another id: refuse with heldBy), claimed (no line: one is added),
// relabelled (this id under another label: the label is rewritten) or yours.
// entries is the new Map when it changes, else the same one.
export function claim(entries, name, id, label) {
  const e = entries.get(name)
  if (e && e.id !== String(id)) return { status: 'held', entries, entry: e }
  if (!e) {
    const next = new Map(entries).set(name, { id: String(id), label })
    return { status: 'claimed', entries: next, notice: `${name}: claimed in ${FILE} for ${label} (repository ${id})` }
  }
  if (e.label !== label) {
    const next = new Map(entries).set(name, { ...e, label })
    return { status: 'relabelled', entries: next, notice: `${name}: the line of ${FILE} named ${e.label}, now ${label} (repository ${id}); rewritten` }
  }
  return { status: 'yours', entries }
}

// checkRecords checks the invariant of a showcase: names maps every name
// with records to the list of { path, id } of its records (id the
// repository_id, or undefined when the record names none: its own check
// says so). Returns the problems: a name without a line, a record of
// another repository than the line's. A line without records is a
// reservation, which is fine.
export function checkRecords(entries, names) {
  const problems = []
  for (const name of [...names.keys()].sort(byBytes)) {
    const e = entries.get(name)
    if (!e) {
      problems.push(noLine(name))
      continue
    }
    for (const r of names.get(name)) {
      if (r.id !== undefined && String(r.id) !== e.id) problems.push(notHolder(r.path, r.id, name, e))
    }
  }
  return problems
}

// The early check of a publisher: whose is the name in the showcase now.
export const UNCHECKED = `${FILE} is not checked: no catalog-repository`
export const UNREADABLE = (showcase) => `not checked: ${FILE} of ${showcase} is not readable`
export const yours = (name) => `${name}: yours`
export const free = (name) => `${name}: free, claimed by the first publication; a maintainer can reserve it now`
export const held = (name, e) => `${name}: held by ${e.label} (repository ${e.id})`

// rawOwnership reads ownership.yml of a public showcase without a token:
// its text, or null.
export async function rawOwnership(showcase) {
  try {
    const res = await fetch(`https://raw.githubusercontent.com/${showcase}/HEAD/${FILE}`, { signal: AbortSignal.timeout(30_000) })
    return res.ok ? await res.text() : null
  } catch {
    return null
  }
}

// fetchOwnership reads the file of a showcase for the early check: the raw
// file of a public showcase first (raw, without a token), else the contents
// API with the token the command has (rest). { text }, { missing } when the
// showcase is readable and has no file, or { unreadable }: the early check
// never passes silently.
export async function fetchOwnership(showcase, { raw = rawOwnership, rest = null } = {}) {
  const text = raw ? await raw(showcase).catch(() => null) : null
  if (typeof text === 'string') return { text }
  if (rest) {
    try {
      const f = await rest('GET', `/repos/${showcase}/contents/${FILE}`)
      if (f && f.type === 'file' && typeof f.content === 'string') return { text: Buffer.from(f.content, 'base64').toString('utf8') }
      // no such file: missing when the showcase itself is readable, since a
      // repository the token cannot see answers 404 too
      if (f === null && (await rest('GET', `/repos/${showcase}`))) return { missing: `${showcase}: ${MISSING}` }
    } catch {
      // not readable with this token
    }
  }
  return { unreadable: UNREADABLE(showcase) }
}

// earlyCheck answers whose the name is: { status, message }, status yours,
// free, held (a refusal), invalid (the file breaks the grammar: the
// publication would be refused with message), missing (the showcase has no
// file: the publication would be refused) or unreadable (never a pass).
export async function earlyCheck({ showcase, name, repositoryId, isName, raw, rest }) {
  const read = await fetchOwnership(showcase, { raw, rest })
  if (read.missing) return { status: 'missing', message: read.missing }
  if (read.unreadable) return { status: 'unreadable', message: read.unreadable }
  const { entries, problems } = parseOwnership(read.text, { isName })
  if (problems.length) return { status: 'invalid', message: `${showcase}: ${problems[0]}` }
  const e = entries.get(name)
  if (!e) return { status: 'free', message: free(name) }
  if (e.id === String(repositoryId)) return { status: 'yours', message: yours(name) }
  return { status: 'held', message: held(name, e) }
}
