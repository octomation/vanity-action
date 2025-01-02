import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { build } from 'esbuild'

const root = fileURLToPath(new URL('../', import.meta.url))
const target = join(root, 'dist')
const args = process.argv.slice(2)
if (args.length && (args.length !== 1 || args[0] !== '--check')) throw new Error('usage: node scripts/bundle.mjs [--check]')

function files(directory, prefix = '') {
  return readdirSync(directory).sort().flatMap((entry) => {
    const relative = prefix + entry
    const path = join(directory, entry)
    const stat = lstatSync(path)
    if (stat.isDirectory()) return files(path, relative + '/')
    if (!stat.isFile()) throw new Error(`unexpected file type in the bundle: ${relative}`)
    return [relative]
  })
}

const temp = mkdtempSync(join(root, '.bundle-'))
try {
  const schema = fileURLToPath(new URL('.', import.meta.resolve('@octolab/hugs/schema/core.cue')))
  const assets = join(temp, 'schema', 'hugs')
  mkdirSync(assets, { recursive: true })
  cpSync(join(schema, '..', 'LICENSE'), join(temp, 'HUGS-LICENSE'))
  for (const file of readdirSync(schema).filter((name) => name.endsWith('.cue')).sort()) {
    cpSync(join(schema, file), join(assets, file))
  }

  const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  writeFileSync(join(temp, 'package.json'), JSON.stringify({ version, type: 'module' }, null, 2) + '\n')
  await build({
    absWorkingDir: root,
    entryPoints: {
      'scripts/action': 'scripts/action.mjs',
      'bin/vanity-action': 'scripts/command.mjs',
    },
    bundle: true,
    outExtension: { '.js': '.mjs' },
    outdir: temp,
    platform: 'node',
    format: 'esm',
    target: 'node24',
    define: { HUGS_BUNDLED: 'true' },
    legalComments: 'eof',
  })
  cpSync(join(root, 'scripts/packages.go'), join(temp, 'scripts/packages.go'))
  chmodSync(join(temp, 'bin/vanity-action.mjs'), 0o755)

  if (args.includes('--check')) {
    const expected = files(temp)
    const actual = existsSync(target) ? files(target) : []
    if (expected.join('\n') !== actual.join('\n') ||
        expected.some((file) => !readFileSync(join(temp, file)).equals(readFileSync(join(target, file))))) {
      throw new Error('dist is stale; run npm run build and commit all additions and removals')
    }
  } else {
    rmSync(target, { recursive: true, force: true })
    renameSync(temp, target)
  }
} finally {
  rmSync(temp, { recursive: true, force: true })
}
