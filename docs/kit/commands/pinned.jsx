// MDX helpers that pin vX.Y.Z placeholders to the newest stable release note.
import { latestStable } from '../releases.mjs'
import { pinTree, releaseText } from './text.mjs'

export function Pinned({ children }) {
  return pinTree(children, latestStable()?.version)
}

export function Release() {
  return releaseText(latestStable()?.version)
}
