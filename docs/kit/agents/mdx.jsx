// Agent-surface MDX components: explicit stop rules table and repository file links.
import { repoFile, STOP_HEAD } from './words.mjs'

function Inline({ children }) {
  return String(children)
    .split(/(`[^`]*`)/)
    .filter(Boolean)
    .map((part, i) => (part.startsWith('`') ? <code key={i}>{part.slice(1, -1)}</code> : part))
}

export function StopIf({ rules = [] }) {
  return (
    <div className="table">
      <table>
        <thead>
          <tr>
            {STOP_HEAD.map(name => (
              <th key={name}>{name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rules.map(rule => (
            <tr key={rule.condition}>
              <td>
                <Inline>{rule.condition}</Inline>
              </td>
              <td>
                <Inline>{rule.action}</Inline>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function RepoFile({ path }) {
  return (
    <a href={repoFile(path)} target="_blank" rel="noreferrer">
      <code>{path}</code>
    </a>
  )
}

export const components = { StopIf, RepoFile }
