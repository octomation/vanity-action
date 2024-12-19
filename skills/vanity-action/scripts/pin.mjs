// The pin of the action in what the skill writes, so that a release needs no
// patch to pin itself: the templates and the block hold only the version,
// vX.Y.Z; connect resolves it to the commit of that tag and writes
// `octomation/vanity-action@<sha> # vX.Y.Z` in the workflows and
// `github:octomation/vanity-action#<sha>` in npx. An annotated tag is
// dereferenced: its own object is not a commit and cannot be pinned.
//
// Without the network or without the tag the pin stays the tag, marked on
// the same line, `octomation/vanity-action@vX.Y.Z # pin: sha after release`,
// and a note says so; a SHA already pinned for the same version is kept.
// Connecting again with the network replaces the tag with the SHA.

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export const ACTION = 'octomation/vanity-action'
// VANITY_ACTION_REMOTE: another remote of the action, a local path in tests
export const REMOTE = () => process.env.VANITY_ACTION_REMOTE || `https://github.com/${ACTION}.git`
const SHA = /^[0-9a-f]{40}$/
// the mark of a pin by the tag, on the line of uses, until the SHA is known
export const PIN_MARK = '# pin: sha after release'

// version reads metadata.version of the skill: the tag of the action it
// connects, with v.
export function version(skill) {
  const m = /^\s*version:\s*"?([0-9]+\.[0-9]+\.[0-9]+)"?\s*$/m.exec(/^---\n([\s\S]*?)\n---\n/.exec(readFileSync(join(skill, 'SKILL.md'), 'utf8'))[1])
  return `v${m[1]}`
}

// lsRemote returns the commit of the tag at the remote, or null: the peeled
// ^{} of an annotated tag, else the lightweight tag itself. Protocol v0: the
// refs and their peeled values come in one GET.
export function lsRemote(remote, tag) {
  try {
    const out = execFileSync('git', ['-c', 'protocol.version=0', 'ls-remote', '--tags', remote, `refs/tags/${tag}`, `refs/tags/${tag}^{}`], {
      encoding: 'utf8',
      timeout: 20000,
      stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    })
    const refs = new Map(out.split('\n').filter(Boolean).map((l) => l.split('\t').reverse()))
    const sha = refs.get(`refs/tags/${tag}^{}`) ?? refs.get(`refs/tags/${tag}`)
    return sha && SHA.test(sha) ? sha : null
  } catch {
    return null
  }
}

// held finds a SHA already pinned for this version, kept when the tag cannot
// be resolved now: in a workflow, `@<sha> # vX.Y.Z`; else, when no workflow
// pins the action at all (the action's own repository, no workflows yet), the
// `#<sha>` of npx in the block hub:vanity of AGENTS.md.
export function held(workflows, tag, agents = '') {
  const action = ACTION.replace('/', '\\/')
  for (const t of workflows) {
    const m = new RegExp(`${action}@([0-9a-f]{40}) # ${tag.replace(/\./g, '\\.')}$`, 'm').exec(t)
    if (m) return m[1]
  }
  // a workflow that pins the action otherwise (a tag, another version) says
  // nothing of this version: the block's SHA may be of another release
  if (workflows.some((t) => new RegExp(`${action}@`).test(t))) return null
  const block = /^<!-- hub:vanity v[0-9]+ -->$([\s\S]*?)^<!-- \/hub:vanity -->$/m.exec(agents)
  const m = block && new RegExp(`github:${action}#([0-9a-f]{40})\\b[^\`\\n]* # ${tag.replace(/\./g, '\\.')}(?=\`|$)`, 'm').exec(block[1])
  return m ? m[1] : null
}

// resolve: { tag, sha (or null), note (or null) }.
export function resolve(tag, { texts = [], agents = '', remote = REMOTE(), ls = lsRemote } = {}) {
  const sha = ls(remote, tag)
  if (sha) return { tag, sha, note: null }
  const kept = held(texts, tag, agents)
  if (kept) return { tag, sha: kept, note: `${ACTION}: ${tag} could not be resolved to a commit now (no network or no tag); the SHA already pinned for it, ${kept}, is kept` }
  return { tag, sha: null, note: `${ACTION}: ${tag} could not be resolved to a commit (no network or no tag): pinned by the tag for now, marked ${PIN_MARK}; connect again with the network to pin its SHA` }
}

// apply puts the pin into a text of the skill: @vX.Y.Z of uses becomes
// @<sha> # vX.Y.Z; #vX.Y.Z of npx becomes #<sha>, with # vX.Y.Z at the end
// of its command.
export function apply(text, { tag, sha }) {
  const t = tag.replace(/\./g, '\\.')
  // no SHA: uses keeps the tag, marked; npx keeps the tag as it is
  if (!sha) return text.replace(new RegExp(`(${ACTION.replace('/', '\\/')})@${t}[ \\t]*$`, 'gm'), `$1@${tag} ${PIN_MARK}`)
  return text
    .replace(new RegExp(`(${ACTION.replace('/', '\\/')})@${t}(?=\\s|$)`, 'gm'), `$1@${sha} # ${tag}`)
    // npx: the commit, and the tag as a comment at the end of the command,
    // before the closing backtick of inline code
    .replace(new RegExp(`(github:${ACTION.replace('/', '\\/')})#${t}\\b([^\`\\n]*)`, 'g'), (_, a, rest) => `${a}#${sha}${rest.replace(/\s+$/, '')} # ${tag}`)
}
