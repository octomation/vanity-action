#!/usr/bin/env node
// The command line of the action, for maintainers and publishers:
//
//   vanity-action check (--event-file FILE|- | --repository-file FILE|-)
//                       [--tag vX.Y.Z] [--path DIR] [--name NAME]
//                       [--packages auto|all|root] [--repository OWNER/NAME]
//       what the action's check prints: zero network calls, the entry and the
//       card's preview of the working copy from explicit local JSON inputs,
//       the warnings and the refusals; writes nothing
//   vanity-action link --tag vX.Y.Z --catalog-repository OWNER/NAME [--path DIR]
//                      [--name NAME] [--repository OWNER/NAME] [--link-file FILE]
//       the link the channel gives its neighbours for the module at the tag,
//       as the action's command link writes it: one #VanityRef, or nothing
//       when there is none
//   vanity-action link --hub <catalog dir> --catalog-repository OWNER/NAME
//       the links of every public card of a showcase checkout, keyed by
//       repository_id, for the initial fill of the neighbouring channels; of
//       several modules of one repository, the main one's, with a notice
//   vanity-action describe --hub <catalog dir> --catalog-repository OWNER/NAME
//                          [--links <file>]... [--out DIR] [--name NAME]
//       the initial fill of a showcase, run once and locally:
//       derived cards with the neighbours of the links files, and the files
//       of history of the versions the showcase held; a module with no card
//       is found by the repository its entry names, a card by its
//       repository_id; writes to --out, or into the working copy; reads
//       GitHub with GITHUB_TOKEN or GH_TOKEN
//   vanity-action core <snapshot dir>...
//       the core block of a snapshot in the layout of the conformance
//       package (repo.json, release.json, README.md, thumb.png), as the
//       vanity channel carries it, with its diagnostics
//   vanity-action vet [<catalog dir>]
//       the check of a vanity showcase for its CI: hugs.json, every record
//       against the contract, canonical bytes, the pictures, the invariants
//       of the entries and the agreement of the records, one module name to
//       one repository_id among them; reads no gate; refuses a directory
//       without hugs.json or modules/
//   vanity-action entry [--path DIR] [--name NAME] ...
//       the canonical modules/<module path>.json of a local module
//
// Exit codes: 0 done, 1 refused or failed, 2 usage.

import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { readCatalogDir } from './bytes.mjs'
import { check } from './check.mjs'
import { ENTRY_USAGE, entryCommand, originRepository, parseFlags } from './cli.mjs'
import { coreOf } from './core.mjs'
import { ensureCue } from '@octolab/hugs/cue'
import { EventInputError } from './event.mjs'
import { fill, readLinks } from './fill.mjs'
import { link, linkBytes, linkHub } from './link.mjs'
import { vetDir } from './vet.mjs'
import { format } from './entry.mjs'
import { client } from './github.mjs'
import { requireTools, UsageError } from './go.mjs'
import { snapshotOf } from './snapshot.mjs'

const USAGE = `usage: vanity-action check (--event-file FILE|- | --repository-file FILE|-) [--tag vX.Y.Z] [--path DIR] [--name NAME] [--packages auto|all|root] [--repository OWNER/NAME]
       vanity-action link --tag vX.Y.Z --catalog-repository OWNER/NAME [--path DIR] [--name NAME] [--repository OWNER/NAME] [--link-file FILE]
       vanity-action link --hub <catalog dir> --catalog-repository OWNER/NAME
       vanity-action describe --hub <catalog dir> --catalog-repository OWNER/NAME [--links <file>]... [--out DIR] [--name NAME]
       vanity-action core <snapshot dir>...
       vanity-action vet [<catalog dir>]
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
      if (args.some((a) => a.startsWith('-'))) throw new UsageError(USAGE)
      const root = resolve(args[0] || '.')
      const out = vetDir(await ensureCue(), root)
      for (const p of out.problems) console.log(p)
      for (const w of out.warnings) console.log(`warning: ${w}`)
      if (out.problems.length) process.exit(1)
      console.log(`OK ${[...out.files.keys()].filter((p) => p.endsWith('.json')).length} records`)
      break
    }
    case 'check': {
      const flags = parseFlags(args, ['path', 'name', 'packages', 'repository', 'tag', 'event-file', 'repository-file', 'catalog-repository', 'token'])
      if (flags['catalog-repository'] !== undefined) throw new UsageError('--catalog-repository: not with check; check makes no network calls and reads no showcase')
      if (flags.token !== undefined) throw new UsageError('--token: not with check; check makes no network calls')
      requireTools()
      check(
        {
          path: resolve(flags.path || '.'),
          eventFile: flags['event-file'],
          repositoryFile: flags['repository-file'],
          allowStdin: true,
          repository: flags.repository || process.env.GITHUB_REPOSITORY || undefined,
          repositoryId: process.env.GITHUB_REPOSITORY_ID || undefined,
          name: flags.name,
          packages: flags.packages,
          tag: flags.tag,
        },
        { log: (m) => console.log(m), warn: (m) => console.log(`warning: ${m}`) },
      )
      break
    }
    case 'link': {
      const flags = parseFlags(args, ['path', 'name', 'repository', 'tag', 'link-file', 'hub', 'catalog-repository'])
      if (!flags['catalog-repository']) throw new UsageError(USAGE)
      if (flags.hub !== undefined) {
        if (Object.keys(flags).length > 2) throw new UsageError(USAGE)
        const root = resolve(flags.hub)
        const files = readCatalogDir(root)
        if (!files) {
          console.error(`${root}: no modules/ here: not the root of a catalog`)
          process.exit(1)
        }
        process.stdout.write(linkBytes(linkHub(files, flags['catalog-repository'], (m) => console.error(`notice: ${m}`))))
        break
      }
      requireTools()
      if (!flags.tag) throw new UsageError(USAGE)
      const repository = flags.repository || process.env.GITHUB_REPOSITORY || originRepository(resolve(flags.path || '.'))
      if (!repository) throw new UsageError('--repository OWNER/NAME is required outside GitHub Actions and without a GitHub origin')
      const out = await link(
        { path: resolve(flags.path || '.'), repository, name: flags.name, tag: flags.tag, showcase: flags['catalog-repository'] },
        { sourceClient: client(process.env.GITHUB_TOKEN || process.env.GH_TOKEN) },
      )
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
      const flags = parseFlags(rest, ['hub', 'out', 'name', 'catalog-repository'])
      if (!flags.hub || !flags['catalog-repository']) throw new UsageError(USAGE)
      const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version
      const out = await fill({
        hub: resolve(flags.hub),
        catalog: flags['catalog-repository'],
        out: flags.out ? resolve(flags.out) : '',
        links: readLinks(links),
        name: flags.name,
        writtenBy: `octomation/vanity-action@v${version}`,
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
  process.exit(err instanceof UsageError || err instanceof EventInputError ? 2 : 1)
}
