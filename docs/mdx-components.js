import { components as agents } from './kit/agents/mdx.jsx'
import { components } from './kit/mdx.jsx'

export function useMDXComponents(extra) {
  return { ...components, ...agents, ...extra }
}
