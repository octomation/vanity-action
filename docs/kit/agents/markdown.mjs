// Converts MDX/Markdown documentation and release notes into clean plain Markdown
// for index.md twins, rewriting internal links to their twin URLs and classifying
// shell blocks into runnable commands, templates and terminal transcripts.
import remarkGfm from 'remark-gfm'
import remarkMdx from 'remark-mdx'
import remarkParse from 'remark-parse'
import remarkStringify from 'remark-stringify'
import { unified } from 'unified'
import { parse as parseYaml } from 'yaml'
import { site } from '../../site.config.mjs'
import { siteUrl } from '../../site.mjs'
import { classifyShell, SHELL_LANGS, TEMPLATE_SHELL_LANGS } from '../commands/classify.mjs'
import { pin, releaseText } from '../commands/text.mjs'
import { latestStable } from '../releases.mjs'
import { CHOOSE, repoFile, STOP_HEAD } from './words.mjs'

export const SHELL = new Set([...SHELL_LANGS, ...TEMPLATE_SHELL_LANGS])

const LABELS = { info: 'Note', tip: 'Tip', warning: 'Careful', agent: 'For an agent' }

export function split(text) {
  const match = /^---\n([\s\S]*?)\n---\n?/.exec(text)
  return { front: (match && parseYaml(match[1])) || {}, body: match ? text.slice(match[0].length) : text }
}

export function normalizeLocalHref(href = '') {
  if (!href.startsWith('/') || href.startsWith('//') || href.startsWith('/docs/') || href.startsWith('/changelog/')) return href
  const [path, hash = ''] = href.split('#')
  const seg = path.split('/').filter(Boolean)[0]
  if (!seg) return href
  const suffix = hash ? `#${hash}` : ''
  if (seg === site.indexDoc) return `/docs/${suffix}`
  if (site.legacyDocs?.includes(seg)) return `/docs/${seg}/${suffix}`
  return href
}

export function twinUrl(href) {
  const normalized = normalizeLocalHref(href)
  const [path, hash = ''] = normalized.split('#')
  const rel = path.replace(/^\//, '')
  const tail = hash ? `#${hash}` : ''
  if (!rel || rel.endsWith('/')) return `${siteUrl}${rel}index.md${tail}`
  return `${siteUrl}${rel}${tail}`
}

const local = href => typeof href === 'string' && href.startsWith('/') && !href.startsWith('//')

const attr = (node, name) => node.attributes?.find(item => item.name === name)

function attrValue(node, name) {
  const found = attr(node, name)
  if (!found) return undefined
  if (typeof found.value === 'string') return found.value
  const expression = found.value?.data?.estree?.body?.[0]?.expression
  if (expression?.type === 'ArrayExpression') return expression.elements.map(item => item?.value)
  if (expression?.type === 'Literal') return expression.value
  return undefined
}

const PHRASING = new Set(['text', 'inlineCode', 'emphasis', 'strong', 'delete', 'link', 'linkReference', 'image', 'break', 'html', 'mdxJsxTextElement', 'mdxTextExpression'])

function blocks(children) {
  const out = []
  let run = []
  const flush = () => run.length && (out.push({ type: 'paragraph', children: run }), (run = []))
  for (const child of children) {
    if (PHRASING.has(child.type)) run.push(child)
    else flush(), out.push(child)
  }
  flush()
  return out
}

const text = value => ({ type: 'text', value })
const paragraph = (...children) => ({ type: 'paragraph', children })
const cell = value => ({ type: 'tableCell', children: inline(value) })

function inline(value) {
  return String(value)
    .split(/(`[^`]*`)/)
    .filter(Boolean)
    .map(part => (part.startsWith('`') ? { type: 'inlineCode', value: part.slice(1, -1) } : text(part)))
}

export function stopTable(rules = []) {
  return {
    type: 'table',
    align: [null, null],
    children: [
      { type: 'tableRow', children: STOP_HEAD.map(cell) },
      ...rules.map(rule => ({ type: 'tableRow', children: [cell(rule.condition), cell(rule.action)] })),
    ],
  }
}

function component(node, front) {
  const kids = () => transform(node.children || [], front)
  switch (node.name) {
    case 'Callout': {
      const label = LABELS[attrValue(node, 'type')] || LABELS.info
      const body = blocks(kids())
      const first = body[0]?.type === 'paragraph' ? body[0] : (body.unshift(paragraph()), body[0])
      first.children.unshift({ type: 'strong', children: [text(`${label}:`)] }, text(' '))
      return [{ type: 'blockquote', children: body }]
    }
    case 'Tabs': {
      const items = attrValue(node, 'items') || []
      const tabs = (node.children || []).filter(child => child.name === 'Tab')
      const labels = tabs.map((_, i) => items[i] || `Tab ${i + 1}`)
      const mark = (nodes, tab) => nodes.forEach(child => (child.type === 'code' ? (child.data = { ...child.data, tab, tabs: labels }) : mark(child.children || [], tab)))
      return [
        paragraph(text(`${CHOOSE} ${labels.join(', ')}.`)),
        ...tabs.flatMap((tab, i) => {
          const body = blocks(transform(tab.children || [], front))
          mark(body, labels[i])
          return [paragraph({ type: 'strong', children: [text(labels[i])] }), ...body]
        }),
      ]
    }
    case 'Cards': {
      const cards = (node.children || []).flatMap(child => (child.type === 'paragraph' ? child.children : [child])).filter(child => child.name === 'Card')
      return [
        {
          type: 'list',
          ordered: false,
          spread: false,
          children: cards.map(card => {
            const href = attrValue(card, 'href') || ''
            const label = transform(card.children || [], front).flatMap(child => (child.type === 'paragraph' ? child.children : [child]))
            const link = { type: 'link', url: local(href) ? twinUrl(href) : href, children: [text(attrValue(card, 'title') || href)] }
            return { type: 'listItem', spread: false, children: [paragraph(link, ...(label.length ? [text(': '), ...label] : []))] }
          }),
        },
      ]
    }
    case 'Pinned':
      return pinNodes(node.type === 'mdxJsxTextElement' ? kids() : blocks(kids()), latestStable()?.version)
    case 'Release':
      return [text(releaseText(latestStable()?.version))]
    case 'StopIf':
      return [stopTable(front.stop_if)]
    case 'RepoFile': {
      const path = attrValue(node, 'path') || ''
      return [{ type: 'link', url: repoFile(path), children: [{ type: 'inlineCode', value: path }] }]
    }
    default:
      if (!node.children?.length) throw new Error(`${front.__source || 'a page'}: <${node.name || 'fragment'} /> has no Markdown form; teach kit/agents/markdown.mjs to write it`)
      return node.type === 'mdxJsxTextElement' ? kids() : blocks(kids())
  }
}

function pinNodes(nodes, version) {
  for (const node of nodes) {
    if (typeof node.value === 'string') node.value = pin(node.value, version)
    if (node.type === 'code' && SHELL.has(node.lang)) {
      const authorMeta = node.data?.authorMeta ?? (node.meta || '')
      const shellKind = classifyShell(node.value, node.lang, authorMeta)
      node.data = { ...node.data, authorMeta, shellKind }
      if (shellKind === 'session') {
        node.lang = 'console'
        node.meta = null
      } else if (shellKind === 'template') {
        node.lang = (node.lang || 'sh').replace(/-template$/, '') || 'sh'
        node.meta = 'template'
      } else {
        node.meta = null
      }
    }
    if (node.children) pinNodes(node.children, version)
  }
  return nodes
}

const comment = node => /^\s*\/\*[\s\S]*\*\/\s*$/.test(node.value || '')

function transform(nodes, front) {
  const out = []
  for (const node of nodes) {
    if (node.type === 'mdxjsEsm' || node.type === 'yaml') continue
    if (node.type === 'mdxFlowExpression' || node.type === 'mdxTextExpression') {
      if (comment(node)) continue
      throw new Error(`${front.__source || 'a page'}: the expression {${node.value}} has no Markdown form; write its value into the page`)
    }
    if (node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement') {
      out.push(...component(node, front))
      continue
    }
    if ((node.type === 'link' || node.type === 'image' || node.type === 'definition') && local(node.url)) {
      node.url = node.type === 'link' || node.type === 'definition' ? twinUrl(node.url) : `${siteUrl}${node.url.slice(1)}`
    }
    if (node.type === 'code') {
      const authorMeta = node.data?.authorMeta ?? (node.meta || '')
      const shellKind = classifyShell(node.value, node.lang, authorMeta)
      if (shellKind) {
        node.data = { ...node.data, authorMeta, shellKind }
        if (shellKind === 'session') {
          node.lang = 'console'
          node.meta = null
        } else if (shellKind === 'template') {
          node.lang = (node.lang || 'sh').replace(/-template$/, '') || 'sh'
          node.meta = 'template'
        } else {
          node.meta = null
        }
      } else {
        node.meta = null
      }
    }
    if (node.children) node.children = transform(node.children, front)
    out.push(node)
  }
  return out
}

const parser = mdx => (mdx ? unified().use(remarkParse).use(remarkMdx).use(remarkGfm) : unified().use(remarkParse).use(remarkGfm))
const printer = unified().use(remarkGfm, { tablePipeAlign: false }).use(remarkStringify, { bullet: '-', fences: true, rule: '-', emphasis: '_', listItemIndent: 'one' })

export function tree(body, { mdx = true } = {}) {
  return parser(mdx).parse(body)
}

function convert(body, { mdx = true, front = {}, dropHeading = false, source } = {}) {
  const root = tree(body, { mdx })
  if (dropHeading) {
    const at = root.children.findIndex(node => node.type === 'heading' && node.depth === 1)
    if (at !== -1) root.children.splice(at, 1)
  }
  root.children = transform(root.children, { ...front, __source: source })
  return root
}

export const toMarkdown = (body, options) => printer.stringify(convert(body, options)).trim()

export function shellBlocksOf(body, options) {
  const commands = []
  const templates = []
  const sessions = []
  let section = ''
  const textOf = node => (node.type === 'text' || node.type === 'inlineCode' ? node.value : (node.children || []).map(textOf).join(''))
  const walk = node => {
    if (node.type === 'heading' && node.depth > 1) section = textOf(node)
    if (node.type === 'code') {
      const shellKind = node.data?.shellKind || classifyShell(node.value, node.lang, node.meta)
      if (shellKind) {
        const entry = {
          text: node.value.trim(),
          ...(section && { section }),
          ...(node.data?.tab && { tab: node.data.tab, tabs: node.data.tabs }),
        }
        if (shellKind === 'command') commands.push({ run: entry.text, ...(entry.section && { section: entry.section }), ...(entry.tab && { tab: entry.tab, tabs: entry.tabs }) })
        else if (shellKind === 'template') templates.push(entry)
        else sessions.push(entry)
      }
    }
    node.children?.forEach(walk)
  }
  walk(convert(body, options))
  return { commands, templates, sessions }
}

export const commandsOf = (body, options) => shellBlocksOf(body, options).commands

export function sectionsOf(body, { mdx = true } = {}) {
  const textOf = node => (node.type === 'text' || node.type === 'inlineCode' ? node.value : (node.children || []).map(textOf).join(''))
  return tree(body, { mdx })
    .children.filter(node => node.type === 'heading' && node.depth === 2)
    .map(textOf)
}
