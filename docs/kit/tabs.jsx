'use client'

// Accessible WAI-ARIA tablist helper with roving tabIndex and ArrowLeft /
// ArrowRight / Home / End keyboard navigation.

export function onTabKeyDown(event, ids, activeId, onSelect, idPrefix) {
  const idx = ids.indexOf(activeId)
  if (idx === -1 || !ids.length) return
  let nextIdx = -1
  if (event.key === 'ArrowRight') nextIdx = (idx + 1) % ids.length
  else if (event.key === 'ArrowLeft') nextIdx = (idx - 1 + ids.length) % ids.length
  else if (event.key === 'Home') nextIdx = 0
  else if (event.key === 'End') nextIdx = ids.length - 1
  if (nextIdx === -1) return
  event.preventDefault()
  const nextId = ids[nextIdx]
  onSelect(nextId, nextIdx)
  const el = document.getElementById(`${idPrefix}-tab-${nextId}`)
  el?.focus()
}
