import { fileURLToPath } from 'node:url'

import { bundle } from '@octolab/hugs/build'
import { build } from 'esbuild'

await bundle({ root: fileURLToPath(new URL('../', import.meta.url)), build })
