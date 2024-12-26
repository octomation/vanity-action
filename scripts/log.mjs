// The log of a run: the workflow commands for its notices and warnings, and
// the block of the step summary that lists the warnings.

// escape keeps a message on one workflow command line.
export const escape = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')

// escapeProperty keeps a property of a workflow command, such as its title,
// whole: a comma or a colon would end it.
export const escapeProperty = (s) => escape(s).replace(/:/g, '%3A').replace(/,/g, '%2C')

// TOPIC is the title of a warning that is not the gate's (gate.mjs titles
// its own with the variable).
export const TOPIC = 'Vanity'

// annotation is one workflow command: ::warning title=<title>::<message>.
export const annotation = (kind, message, title = '') => `::${kind}${title ? ` title=${escapeProperty(title)}` : ''}::${escape(message)}`

// A notice informs; a warning asks the owner or a maintainer to do
// something. warn(message, { title, command }): the title is the topic,
// TOPIC by default; command is a shell command in the message the owner
// runs, which the summary sets in a code span.
export const printWarning = (log) => (m, { title = TOPIC } = {}) => log(annotation('warning', m, title))
export const printNotice = (log) => (m) => log(annotation('notice', m))

// md keeps a message as plain text on one line of Markdown: the characters
// of markup and HTML are escaped (an underscore inside a word, as in
// PUB_VANITY, is none).
const md = (s) => String(s).replace(/\s*[\r\n]+\s*/g, ' ').replace(/[\\`*[\]<>|]/g, (c) => `\\${c}`)

// code sets a command in a code span, longer fences around its backticks.
function code(s) {
  const text = String(s).replace(/\s*[\r\n]+\s*/g, ' ')
  const fence = '`'.repeat(Math.max(0, ...(text.match(/`+/g) || []).map((x) => x.length)) + 1)
  const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : ''
  return `${fence}${pad}${text}${pad}${fence}`
}

// attention is the first block of the step summary: every warning of the
// run, one bullet each, its command in a code span; empty without warnings.
export function attention(warnings) {
  if (!warnings.length) return ''
  const bullets = warnings.map(({ message, title = TOPIC, command }) => {
    const at = command ? String(message).indexOf(command) : -1
    const text = !command ? md(message) : at < 0 ? `${md(message)} ${code(command)}` : `${md(message.slice(0, at))}${code(command)}${md(message.slice(at + command.length))}`
    return `- **${md(title)}**: ${text}`
  })
  return `### Needs attention\n\n${bullets.join('\n')}\n\n`
}
