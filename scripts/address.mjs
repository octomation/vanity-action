// The rule of addresses and commands of the vanity catalog, the one code path
// of every link the action writes or checks: the link link prints for the
// neighbours, the link and the packages of a card, the commands of a file of
// the history, check before the tag, the vet of a catalog and rewrite.
//
//   url      https://<module path>/               the page the catalog serves
//                                                 at the import path
//   install  go install <package>@<tag>           each package main a user
//                                                 installs, in their order
//            go get <module>@<tag>                a module without one
//
// <tag> is the release; a card of a module without a version (a derived card
// of a seed) installs @latest. Every name is checked before it enters a
// command: a module of the catalog's one domain, a package of that module
// (the root or cmd/<name> for a command), a stable tag. Anything else throws,
// so no command is ever made of a value outside those forms.

import { UsageError } from './go.mjs'

export const HOST = 'go.octolab.org'

// a module path of the catalog, as #Module of schema/vanity.cue reads one
const MODULE = /^go\.octolab\.org(\/[a-z0-9]([a-z0-9._-]*[a-z0-9])?)*$/
// a path inside a module: "" for the root, else /<segment>...
const INSIDE = /^(\/[A-Za-z0-9._~+-]+)*$/
// the directory of a command a user installs: cmd/<name>
const COMMAND_DIR = /^\/cmd\/[A-Za-z0-9~+-][A-Za-z0-9._~+-]*$/
const STABLE = /^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/

// checkModule returns a module path of the catalog, or throws.
export function checkModule(module) {
  if (typeof module !== 'string' || !MODULE.test(module) || module.includes('..')) {
    throw new UsageError(`module ${JSON.stringify(module ?? null)}: not a module path of ${HOST}`)
  }
  return module
}

// checkTag returns a stable tag, or null for a module without a version.
export function checkTag(tag) {
  if (tag === null) return null
  if (typeof tag !== 'string' || !STABLE.test(tag)) throw new UsageError(`tag ${JSON.stringify(tag ?? null)}: a stable release tag, vX.Y.Z`)
  return tag
}

// checkMain returns a package main of module a user installs: the module
// root or <module>/cmd/<name>; anything else throws.
function checkMain(module, p) {
  const dir = typeof p === 'string' && (p === module || p.startsWith(`${module}/`)) ? p.slice(module.length) : null
  if (dir === null || (dir !== '' && (!COMMAND_DIR.test(dir) || /^\/cmd\/(testdata|vendor)$/.test(dir)))) {
    throw new UsageError(`main package ${JSON.stringify(p ?? null)}: not the root or cmd/<name> of ${module}`)
  }
  return p
}

// pageOf is the page of a module in the catalog: https://<module path>/.
export const pageOf = (module) => `https://${checkModule(module)}/`

// installOf is the commands that install a module at tag: go install of each
// package main, in their order, or go get of the module when it has none.
// tag null (a module the catalog knows without a version) installs @latest.
export function installOf(module, mainPackages, tag) {
  checkModule(module)
  const at = checkTag(tag) ?? 'latest'
  if (!Array.isArray(mainPackages)) throw new UsageError(`main packages of ${module}: not a list`)
  if (!mainPackages.length) return [{ id: 'go-get', command: `go get ${module}@${at}` }]
  return mainPackages.map((p) => ({ id: 'go-install', command: `go install ${checkMain(module, p)}@${at}` }))
}

// linkOf is the link of a module at tag, { url, install }: the link a card
// carries and what link prints for the neighbours.
export const linkOf = ({ module, mainPackages, tag }) => ({ url: pageOf(module), install: installOf(module, mainPackages, tag) })

// packagesOf turns the paths of an entry's packages ("" the module root, then
// /<dir>...) into the full import paths a card lists, in the entry's order,
// which is sorted.
export function packagesOf(module, paths) {
  checkModule(module)
  if (!Array.isArray(paths) || paths[0] !== '') throw new UsageError(`packages of ${module}: a list that starts with "", the module root`)
  return paths.map((p) => {
    if (typeof p !== 'string' || !INSIDE.test(p) || p.split('/').some((s) => s === '.' || s === '..')) {
      throw new UsageError(`package ${JSON.stringify(p ?? null)} of ${module}: not a path inside the module`)
    }
    return `${module}${p}`
  })
}
