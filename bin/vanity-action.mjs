#!/usr/bin/env node
// The command line of the action, for maintainers and publishers:
//
//   vanity-action check --tag vX.Y.Z [--path DIR] [--name NAME]
//                       [--packages auto|all|root] [--repository OWNER/NAME]
//       what the action's check prints: the entry and the card's preview of
//       the working copy, the warnings and the refusals; writes nothing
//   vanity-action link --tag vX.Y.Z [--path DIR] [--name NAME]
//                      [--repository OWNER/NAME] [--link-file FILE]
//       the link the catalog gives its neighbours for the module at the tag,
//       as the action's command link writes it: one JSON object, or
//       nothing when there is none
//   vanity-action link --hub <catalog dir>
//       the links of every public card of a catalog checkout, keyed by
//       repository_id, for the initial fill of the neighbouring hubs; of
//       several modules of one repository, the main one's, with a notice
//   vanity-action describe --hub <catalog dir> --gate <PUB_VANITY file>
//                          [--links <channel>=<file>]... [--out DIR] [--name NAME]
//       the initial fill of a catalog, run once and locally:
//       derived cards with the neighbours of the links files, and the files
//       of history of the versions the catalog held; writes to --out, or into
//       the working copy; reads GitHub with GITHUB_TOKEN or GH_TOKEN
//   vanity-action core <snapshot dir>...
//       the core block of a snapshot in the layout of the conformance
//       package (repo.json, release.json, README.md, thumb.png), as the
//       vanity channel carries it, with its diagnostics
//   vanity-action vet [<catalog dir>]
//       what cue cannot see in a catalog checkout: canonical
//       ASCII bytes of every entry and card, thumb.png next to a card exactly
//       when it says so; refuses a directory without modules/
//   vanity-action rewrite --hub <catalog dir>
//       the cards and the files of history of a catalog checkout in the form
//       of this version, in place and offline: packages and link of each
//       card, install of each version file; names each file it wrote on
//       stdout and each it left on stderr, exit 1 when it left one
//   vanity-action entry [--path DIR] [--name NAME] ...
//       the canonical modules/<module path>.json of a local module
//
// Exit codes: 0 done, 1 refused or failed, 2 usage.

import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { catalogWarnings, checkBytes, readCatalogDir } from '../scripts/bytes.mjs'
import { check } from '../scripts/check.mjs'
import { ENTRY_USAGE, entryCommand, originRepository, parseFlags } from '../scripts/cli.mjs'
import { coreOf } from '../scripts/core.mjs'
import { fill, readLinks } from '../scripts/fill.mjs'
import { rewriteCatalog } from '../scripts/rewrite.mjs'
import { link, linkBytes, linkHub } from '../scripts/link.mjs'
import { format } from '../scripts/entry.mjs'
import { client } from '../scripts/github.mjs'
import { requireTools, UsageError } from '../scripts/go.mjs'
import { snapshotOf } from '../scripts/snapshot.mjs'

const USAGE = `usage: vanity-action check [--tag vX.Y.Z] [--path DIR] [--name NAME] [--packages auto|all|root] [--repository OWNER/NAME]
       vanity-action link --tag vX.Y.Z [--path DIR] [--name NAME] [--repository OWNER/NAME] [--link-file FILE]
       vanity-action link --hub <catalog dir>
       vanity-action describe --hub <catalog dir> --gate <file> [--links <channel>=<file>]... [--out DIR] [--name NAME]
       vanity-action core <snapshot dir>...
       vanity-action vet [<catalog dir>]
       vanity-action rewrite --hub <catalog dir>
${ENTRY_USAGE}`

const [command, ...args] = process.argv.slice(2)

try {
  switch (command) {
    case 'core': {
      if (!args.length) throw new UsageError(USAGE)
      const out = args.map((d) => coreOf(snapshotOf(resolve(d))))
      process.stdout.write(`${JSON.stringify(out.length === 1 ? out[0] : out, null, 2)}\n`)
      break
    }
    case 'vet': {
      if (args.length > 1) throw new UsageError(USAGE)
      const root = resolve(args[0] || '.')
      const files = readCatalogDir(root)
      if (!files) {
        console.error(`${root}: no modules/ here: not the root of a catalog`)
        process.exit(1)
      }
      const problems = checkBytes(files)
      for (const p of problems) console.log(p)
      for (const w of catalogWarnings(files)) console.log(`warning: ${w}`)
      if (problems.length) process.exit(1)
      console.log(`OK ${[...files.keys()].filter((p) => p.endsWith('.json')).length} records`)
      break
    }
    case 'rewrite': {
      const flags = parseFlags(args, ['hub'])
      if (!flags.hub || Object.keys(flags).length !== 1) throw new UsageError(USAGE)
      const out = rewriteCatalog({ root: resolve(flags.hub) })
      for (const p of out.rewritten) console.log(`rewritten: ${p}`)
      for (const p of out.problems) console.error(`left: ${p}`)
      console.log(`rewritten ${out.rewritten.length} file(s), left ${out.problems.length}; run vanity-action vet and cue vet next`)
      if (out.problems.length) process.exit(1)
      break
    }
    case 'check': {
      requireTools()
      const flags = parseFlags(args, ['path', 'name', 'packages', 'repository', 'tag'])
      const repository = flags.repository || process.env.GITHUB_REPOSITORY || originRepository(resolve(flags.path || '.'))
      if (!repository) throw new UsageError('--repository OWNER/NAME is required outside GitHub Actions and without a GitHub origin')
      const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN
      await check(
        { path: resolve(flags.path || '.'), repository, name: flags.name, packages: flags.packages, tag: flags.tag },
        { sourceClient: client(token), log: (m) => console.log(m), warn: (m) => console.log(`warning: ${m}`) },
      )
      break
    }
    case 'link': {
      const flags = parseFlags(args, ['path', 'name', 'repository', 'tag', 'link-file', 'hub'])
      if (flags.hub !== undefined) {
        if (Object.keys(flags).length > 1) throw new UsageError(USAGE)
        const root = resolve(flags.hub)
        const files = readCatalogDir(root)
        if (!files) {
          console.error(`${root}: no modules/ here: not the root of a catalog`)
          process.exit(1)
        }
        process.stdout.write(linkBytes(linkHub(files, (m) => console.error(`notice: ${m}`))))
        break
      }
      requireTools()
      if (!flags.tag) throw new UsageError(USAGE)
      const repository = flags.repository || process.env.GITHUB_REPOSITORY || originRepository(resolve(flags.path || '.'))
      if (!repository) throw new UsageError('--repository OWNER/NAME is required outside GitHub Actions and without a GitHub origin')
      const out = await link({ path: resolve(flags.path || '.'), repository, name: flags.name, tag: flags.tag }, { sourceClient: client(process.env.GITHUB_TOKEN || process.env.GH_TOKEN) })
      if (!out.link) {
        console.error(`no link: ${out.reason}`)
        break
      }
      if (flags['link-file']) writeFileSync(flags['link-file'], linkBytes(out.link))
      process.stdout.write(linkBytes(out.link))
      break
    }
    case 'describe': {
      requireTools()
      // --links repeats: collect it before the flags of one value
      const links = []
      const rest = []
      for (let i = 0; i < args.length; i++) {
        if (args[i] === '--links') links.push(args[++i])
        else if (args[i].startsWith('--links=')) links.push(args[i].slice(8))
        else rest.push(args[i])
      }
      const flags = parseFlags(rest, ['hub', 'gate', 'out', 'name'])
      if (!flags.hub || !flags.gate) throw new UsageError(USAGE)
      const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version
      const out = await fill({
        hub: resolve(flags.hub),
        out: flags.out ? resolve(flags.out) : '',
        gate: readFileSync(flags.gate, 'utf8'),
        links: readLinks(links),
        name: flags.name,
        publisher: `octomation/vanity-action@v${version}`,
        token: process.env.GITHUB_TOKEN || process.env.GH_TOKEN,
      })
      console.log(`written: ${out.written.length} file(s)`)
      if (out.failed) {
        console.error(`failed:\n${out.failed}`)
        process.exit(1)
      }
      break
    }
    case 'entry':
      requireTools()
      process.stdout.write(format(await entryCommand(parseFlags(args))))
      break
    default:
      throw new UsageError(USAGE)
  }
} catch (err) {
  console.error(err.message)
  process.exit(err instanceof UsageError ? 2 : 1)
}
