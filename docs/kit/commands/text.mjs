// Plain helpers shared by server components, client interactions and agent twins:
// version pinning, continued shell lines and unique accessible copy button labels.
import { cloneElement, isValidElement } from 'react'

export const RELEASE = 'vX.Y.Z'

export const releaseText = version => version || `${RELEASE} (no release is tagged yet)`

export function pin(text, version) {
  if (typeof text !== 'string') return text
  return version ? text.replaceAll(RELEASE, version) : text
}

export function pinTree(node, version) {
  if (typeof node === 'string') return pin(node, version)
  if (Array.isArray(node)) return node.map(child => pinTree(child, version))
  if (isValidElement(node) && node.props.children !== undefined) return cloneElement(node, { children: pinTree(node.props.children, version) })
  return node
}

export function markContinued(code) {
  const lines = code?.props?.children
  if (!isValidElement(code) || !Array.isArray(lines)) return code
  let open = false
  const marked = lines.map(line => {
    if (!isValidElement(line)) return line
    const next = open ? cloneElement(line, { 'data-continued': '' }) : line
    open = /(\\|&&|\|\|?)\s*$/.test(textOf(line))
    return next
  })
  return cloneElement(code, { children: marked })
}

export function textOf(node) {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isValidElement(node)) return textOf(node.props.children)
  return ''
}

const clip = (line, size = 60) => (line.length > size ? `${line.slice(0, size - 1).trimEnd()}…` : line)

export function copyName(text) {
  const lines = String(text).replace(/\n+$/, '').split('\n')
  const first = lines.find(line => line.trim()) || ''
  const more = lines.length - 1
  return `Copy “${clip(first.trim())}”${more ? ` and ${more} more ${more === 1 ? 'line' : 'lines'}` : ''}`
}
