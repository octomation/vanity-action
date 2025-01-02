// Classifies fenced shell blocks in documentation and release notes into three
// distinct kinds while preserving the original prose and examples untouched:
//   - 'command'  : runnable shell command (exported into index.json -> commands[].run)
//   - 'template' : CLI usage synopsis, explicit `*-template` / `template` fence,
//                  or command with unfilled placeholders / sample org mutations
//   - 'session'  : interactive terminal transcript ($ prompt + command output)

export const SHELL_LANGS = new Set(['sh', 'shell', 'bash', 'zsh', 'console'])
export const TEMPLATE_SHELL_LANGS = new Set(['sh-template', 'shell-template', 'bash-template', 'zsh-template'])

const SINGLE_QUOTE_WHOLE_PLACEHOLDER = /^'(?:…|\.{3}|<[a-zA-Z][a-zA-Z0-9 _./:-]*>)'$/
const DOUBLE_QUOTE_WHOLE_PLACEHOLDER = /^"(?:…|\.{3}|<[a-zA-Z][a-zA-Z0-9 _./:-]*>)"$/
const INTERPOLATED_PLACEHOLDER =
  /<[a-zA-Z][a-zA-Z0-9 _./:-]*>|\bOWNER\/(?:NAME|REPO)\b|\bowner\/(?:repo|tool|name)\b|\bvX\.Y\.Z\b|\/path\/to\/|\borgs\/acme\/|(?:^|\s)--org(?:=|\s+)acme\b|\bgithub\.example\.com\b/

// Tokenizes POSIX shell single quotes ('...'), double quotes ("..."), and nested
// $(...) command substitutions so literal jq filter programs inside '...' never
// trigger false-positive template matches, while single-quoted path/repo tokens
// (like 'repos/OWNER/REPO') and placeholders inside "..." or $(...) do.
function stripQuoted(source) {
  let hasQuotedPlaceholder = false
  let i = 0
  const n = source.length

  function scanUnquoted(stopOnParen) {
    let out = ''
    let parenDepth = 0
    while (i < n) {
      const ch = source[i]
      if (ch === '\\' && i + 1 < n) {
        out += source.slice(i, i + 2)
        i += 2
        continue
      }
      if (ch === "'") {
        const start = i++
        while (i < n && source[i] !== "'") i++
        if (i < n) i++
        const token = source.slice(start, i)
        const inner = token.slice(1, -1)
        if (SINGLE_QUOTE_WHOLE_PLACEHOLDER.test(token) || (!/\s/.test(inner) && INTERPOLATED_PLACEHOLDER.test(inner))) {
          hasQuotedPlaceholder = true
        }
        out += '""'
        continue
      }
      if (ch === '"') {
        scanDoubleQuoted()
        out += '""'
        continue
      }
      if (stopOnParen) {
        if (ch === '(') parenDepth++
        else if (ch === ')') {
          if (parenDepth === 0) {
            i++
            return out
          }
          parenDepth--
        }
      }
      out += ch
      i++
    }
    return out
  }

  function scanDoubleQuoted() {
    i++ // skip opening "
    let plainSegment = '"'
    while (i < n) {
      const ch = source[i]
      if (ch === '\\' && i + 1 < n) {
        plainSegment += source.slice(i, i + 2)
        i += 2
        continue
      }
      if (ch === '$' && source[i + 1] === '(' && source[i + 2] !== '(') {
        i += 2
        const innerMasked = scanUnquoted(true)
        if (INTERPOLATED_PLACEHOLDER.test(innerMasked)) hasQuotedPlaceholder = true
        plainSegment += 'x'
        continue
      }
      if (ch === '"') {
        plainSegment += '"'
        i++
        break
      }
      plainSegment += ch
      i++
    }
    if (DOUBLE_QUOTE_WHOLE_PLACEHOLDER.test(plainSegment) || INTERPOLATED_PLACEHOLDER.test(plainSegment)) {
      hasQuotedPlaceholder = true
    }
  }

  const masked = scanUnquoted(false)
  return { masked, hasQuotedPlaceholder }
}

function stripComments(source) {
  return source
    .split('\n')
    .map(line => line.replace(/(^|\s)#.*$/, '$1'))
    .join('\n')
}

export function classifyShell(code = '', lang = 'sh', meta = '') {
  const info = `${lang || ''} ${meta || ''}`.trim().split(/\s+/).filter(Boolean)
  const cleanLang = info[0] || ''
  if (TEMPLATE_SHELL_LANGS.has(cleanLang)) return 'template'
  if (!SHELL_LANGS.has(cleanLang)) return null

  const metaTokens = info.slice(1)
  if (metaTokens.includes('template') || /\bfilename=["']template["']/.test(meta || lang || '')) return 'template'

  const trimmed = String(code).trim()
  if (!trimmed) return 'template'
  if (cleanLang === 'console') return 'session'

  const rawLines = trimmed.split('\n')
  if (/^\$\s+\S/.test(rawLines[0])) return 'session'

  const { masked, hasQuotedPlaceholder } = stripQuoted(trimmed)
  if (hasQuotedPlaceholder) return 'template'

  const uncommented = stripComments(masked)

  // Unfilled angle-bracket placeholders outside quotes: <name>, <tool>, <hub checkout>, <owner/name>
  if (/<[a-zA-Z][a-zA-Z0-9 _./:-]*>/.test(uncommented)) return 'template'

  // CLI usage synopses with optional flag/arg brackets: [--root DIR], [--dry-run], [tag]
  if (/\[\s*--[a-zA-Z0-9-]/.test(uncommented)) return 'template'

  // Parenthesized mutually-exclusive flag synopses: (--formula FILE | --cask FILE)
  if (/\(\s*--[a-zA-Z0-9-]+\b[^)]*\|\s*--[a-zA-Z0-9-]+\b/.test(uncommented)) return 'template'

  // Placeholder repositories, sample orgs/hosts, unpinned vX.Y.Z tags, or local path placeholders
  if (INTERPOLATED_PLACEHOLDER.test(uncommented)) return 'template'

  return 'command'
}

// Independent defense-in-depth validator for exported commands[].run across all
// page kinds (home, doc, release, releases). Returns null when safe or a reason string.
export function validateRunnableCommand(command = '') {
  if (/\b[A-Za-z_][A-Za-z0-9_]*=(?:['"](?:…|\.{3})['"]|(?:…|\.{3})(?=\s|$))/.test(command)) {
    return 'placeholder ellipsis token in environment assignment'
  }
  // Keep single-quoted whitespace-free path/repo arguments inspectable while masking multi-token jq programs
  const inspectable = command.replace(/'([^']*)'/g, (_, inner) => (/\s/.test(inner) ? "''" : `'${inner}'`))
  if (
    /\bOWNER\/(?:NAME|REPO)\b|\bowner\/(?:repo|tool|name)\b|\bvX\.Y\.Z\b|\/path\/to\/|\borgs\/acme\/|(?:^|\s)--org(?:=|\s+)acme\b|\bgithub\.example\.com\b/.test(
      inspectable,
    )
  ) {
    return 'unfilled placeholder or sample org/host'
  }
  if (
    /\bgh\s+repo\s+edit\b/.test(inspectable) ||
    /\bgh\s+api\b[^\n]*?(?:^|\s)(?:-X\s*|--method(?:=|\s+))(?:PATCH|POST|PUT|DELETE)\b/.test(inspectable) ||
    /\bgit\s+push\b/.test(inspectable) ||
    /\bgit\s+config\s+--global\b/.test(inspectable)
  ) {
    return 'mutating GitHub/Git command must be marked template, not exported in commands[].run'
  }
  const workflowRuns = [...inspectable.matchAll(/\bgh\s+workflow\s+run\b/g)]
  if (workflowRuns.length > 1) {
    return 'multiple gh workflow run invocations in a single commands[].run block'
  }
  return null
}
