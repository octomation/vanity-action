import { member } from './kit/family.mjs'

export const site = {
  ...member('vanity-action'),
  description: 'A Node.js 24 GitHub Action that lists the Go packages of a signed release commit and writes its canonical 11-key module manifest and Hugs card into a vanity showcase such as go.octolab.org.',
  github: 'https://github.com/octomation/vanity-action',
  indexDoc: 'quick-start',
  legacyDocs: ['publish', 'rules', 'decisions', 'packages', 'entry', 'card', 'reference', 'entry-command', 'troubleshooting'],
  wire: {
    uses: `uses: octomation/vanity-action@<sha> # vX.Y.Z\nwith:\n  command: publish\n  tag: \${{ needs.tag.outputs.tag }}\n  links: \${{ needs.links.outputs.links }}\n  token: \${{ steps.token.outputs.token }}\n  catalog-repository: octolab/vanity\n  packages: auto`,
    command: 'npx --yes github:octomation/vanity-action#vX.Y.Z entry --path .',
    note: 'Replace <sha> with the release commit SHA (entry resolves --repository from git origin). Admitting a new repository into PUB_VANITY requires a showcase organization owner.',
  },
}
