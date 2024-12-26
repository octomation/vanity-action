// The gate of a catalog: one organization variable, PUB_VANITY, shared with
// the catalog repository alone (visibility "selected"). It admits
// publishers, nothing else: a JSON object of repository id to owner/repo,
//
//   {"<repository id>": "owner/repo", ...}
//
// and the repository that runs the release is admitted when its id is a key
// of it. That is the whole check. The value is for the people who read the
// variable: repositories are renamed and moved, the id stays, so the value
// decides nothing; a value that does not name the caller brings a warning.
// One repository is admitted once, whatever modules it publishes. The gate
// holds no module names: a module name belongs to one repository by the
// records of the showcase, its own rule (entry.mjs, bytes.mjs), which publish
// runs on the catalog it is about to write. The model of
// octomation/changelog-action and its PUB_CHANGELOG.
//
// The gate states intent and stops mistakes; it is not a boundary: anyone
// who can mint a token for the catalog repository writes past it.

export const VARIABLE = 'PUB_VANITY'

// FORM is the form of the gate, as the messages name it.
export const FORM = '{"<repository id>": "owner/repo"}'

const ID = /^[1-9][0-9]*$/
const OWNER_REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/

// isId tells whether a key of the gate is a repository id: decimal, no
// leading zero, a safe integer.
export const isId = (key) => ID.test(key) && Number.isSafeInteger(Number(key))

// gateOf parses the value of the variable: { gate } or { error }. It fails
// closed: anything but an object of id to owner/repo is an error.
export function gateOf(value) {
  // the messages are fixed: a parser message, a key or a value of the gate
  // would reach the log of the caller's job
  let gate
  try {
    gate = JSON.parse(value)
  } catch {
    return { error: `${VARIABLE} is not valid JSON; the gate is ${FORM}` }
  }
  if (!gate || typeof gate !== 'object' || Array.isArray(gate)) return { error: `${VARIABLE} is not a JSON object; the gate is ${FORM}` }
  // the keys first: a gate of the earlier form, module name to id, fails here
  if (!Object.keys(gate).every(isId)) return { error: `${VARIABLE}: a key is not a repository id; the gate is ${FORM}` }
  if (!Object.values(gate).every((v) => typeof v === 'string' && OWNER_REPO.test(v))) return { error: `${VARIABLE}: a value is not an owner/repo string; the gate is ${FORM}` }
  return { gate }
}

// decide answers from the gate: { admitted }, and stale when the value of
// the key does not name the repository as it is now. Only the id decides.
export function decide(gate, { repositoryId, repository }) {
  const key = String(repositoryId)
  if (!Object.hasOwn(gate, key)) return { admitted: false, stale: false }
  return { admitted: true, stale: gate[key].toLowerCase() !== String(repository).toLowerCase() }
}

// orgOf is the organization of a catalog: its variable lives there.
const orgOf = (catalog) => catalog.split('/')[0]

// GUARD is the jq condition of the commands that change the gate: an
// object whose every key is a repository id and every value a string.
// Unless it holds, MERGE and UNMERGE fail and nothing is written, so that a
// command never writes a gate of the earlier form, module name to id, with
// a pair added or taken out.
const GUARD = 'type == "object" and (keys | all(test("^[1-9][0-9]*$"))) and all(.[]; type == "string")'
const NOT_FORM = 'error("PUB_VANITY is not of the form {\\"<repository id>\\": \\"owner/repo\\"}, the earlier form perhaps; rewrite it first")'

// MERGE is the jq filter of the command that admits a repository: it adds
// the pair id → owner/repo.
export const MERGE = `if ${GUARD} then . + {($id): $r} else ${NOT_FORM} end`

// UNMERGE is the jq filter of the command that takes a repository out: it
// drops the key id.
export const UNMERGE = `if ${GUARD} then del(.[$id]) else ${NOT_FORM} end`

// registration is the command that admits a repository: read the gate, add
// the pair id → owner/repo with MERGE, write the value back, and read it
// again to show the key is there after the write. Run for a repository that
// is admitted already, it brings the value up to date. The read-back does
// not make two edits at once safe: GitHub has no conditional write, so one
// owner edits the gate at a time. Every step must succeed before the next:
// an empty read never overwrites the gate. The value goes back with PATCH,
// which keeps the repositories the variable is shared with. first creates
// the variable with the pair, shared with the catalog repository alone:
// POST, which GitHub refuses for a variable that exists, so it never
// overwrites one.
export function registration({ catalog, repository, first = false }) {
  const org = orgOf(catalog)
  const id = `id="$(gh api repos/${repository} -q .id)"`
  const check = `gh variable get ${VARIABLE} --org ${org} | jq -e --arg id "$id" '.[$id] != null'`
  if (first) {
    return (
      `${id} && cid="$(gh api repos/${catalog} -q .id)" ` +
      `&& v="$(jq -cn --arg id "$id" --arg r ${repository} '{($id): $r}')" ` +
      `&& gh api -X POST orgs/${org}/actions/variables -f name=${VARIABLE} -f value="$v" -f visibility=selected -F "selected_repository_ids[]=$cid" ` +
      `&& ${check}`
    )
  }
  return (
    `${id} && v="$(gh variable get ${VARIABLE} --org ${org})" ` +
    `&& v="$(printf '%s' "$v" | jq -ce --arg id "$id" --arg r ${repository} '${MERGE}')" ` +
    `&& gh api -X PATCH orgs/${org}/actions/variables/${VARIABLE} -f value="$v" ` +
    `&& ${check}`
  )
}

// removal is the command that takes a repository out of the gate, read
// back: the owner runs it, the action never does. It stops every module of
// that repository, not one.
export function removal({ catalog, repositoryId }) {
  if (!Number.isSafeInteger(repositoryId) || repositoryId <= 0) throw new TypeError('removal: the repository id is not a positive integer')
  const org = orgOf(catalog)
  return (
    `v="$(gh variable get ${VARIABLE} --org ${org})" ` +
    `&& v="$(printf '%s' "$v" | jq -ce --arg id ${repositoryId} '${UNMERGE}')" ` +
    `&& gh api -X PATCH orgs/${org}/actions/variables/${VARIABLE} -f value="$v" ` +
    `&& gh variable get ${VARIABLE} --org ${org} | jq -e --arg id ${repositoryId} '.[$id] == null'`
  )
}

// admitted reads the organization variables shared with the catalog
// repository with its token (the App needs Variables: read) and decides:
// { status: 'admitted', warning, command } or { status: 'refused', reason }:
// warning, when the value does not name the caller, asks the owner to run
// command, which it ends with. A failure
// to read them refuses too: the job is rerunnable, and nothing unchecked is
// written. Only the decision is logged, never a key or a value of the gate.
export async function admitted({ rest, catalog, repository, repositoryId }) {
  let found = null
  try {
    for (let page = 1; page <= 50 && found === null; page++) {
      const res = await rest('GET', `/repos/${catalog}/actions/organization-variables?per_page=30&page=${page}`)
      if (!res) return { status: 'refused', reason: `${catalog}: the organization variables are not readable (404); install the App on it, then run the job again` }
      const vars = res.variables ?? []
      found = vars.find((v) => v.name === VARIABLE) ?? null
      if (!vars.length || page * 30 >= (res.total_count ?? 0)) break
    }
  } catch (err) {
    const status = Number(err?.status ?? 0)
    if (status === 401 || status === 403) {
      return {
        status: 'refused',
        reason: `${catalog}: the token cannot read the organization variables shared with it (${status}); grant the App the repository permission Variables: read and mint the token without permission-* inputs, or wait out a rate limit, then run the job again`,
      }
    }
    return { status: 'refused', reason: `${catalog}: the organization variables could not be read (${status || 'no response'}); run the job again` }
  }
  if (!found) {
    return {
      status: 'refused',
      reason: `${catalog} has no ${VARIABLE} shared with it, so it admits no repository. The owner of ${orgOf(catalog)} creates it with the first repository: ` +
        `${registration({ catalog, repository, first: true })}. Then run the job again.`,
    }
  }
  const parsed = gateOf(found.value)
  if (parsed.error) return { status: 'refused', reason: `${catalog}: ${parsed.error}; the owner fixes the variable` }
  const command = registration({ catalog, repository })
  const d = decide(parsed.gate, { repositoryId, repository })
  if (!d.admitted) {
    return { status: 'refused', reason: `${catalog} does not admit ${repository} (repository ${repositoryId}). The owner admits it: ${command}. Then run the job again.` }
  }
  // the value is never logged: only that it does not name the caller
  return {
    status: 'admitted',
    warning: d.stale ? `${catalog} admits ${repository} by its id, but the value of its key in ${VARIABLE} does not name ${repository}; the owner may bring it up to date: ${command}` : null,
    command: d.stale ? command : null,
  }
}
