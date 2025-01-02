// Builds the Nextra documentation site. On a static export (TARGET=static),
// cleans placeholder dynamic routes and verifies the agent surface (HTML,
// Markdown twins, JSON records, schema and local links).
import { execFileSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { join } from 'node:path'

const staticExport = process.env.TARGET === 'static'
const nextBin = join(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next')

execFileSync(process.execPath, [nextBin, 'build'], { stdio: 'inherit', env: process.env })

if (staticExport) {
  for (const ghost of ['dist/docs/_none', 'dist/changelog/_none']) {
    rmSync(join(process.cwd(), ghost), { recursive: true, force: true })
  }
  execFileSync(process.execPath, [join(process.cwd(), 'kit', 'agents', 'check.mjs'), 'dist'], {
    stdio: 'inherit',
    env: process.env,
  })
}
