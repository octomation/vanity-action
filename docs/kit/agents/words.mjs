// Shared vocabulary between HTML pages, Markdown twins and JSON records.
import { site } from '../../site.config.mjs'

export const STOP_HEAD = ['Stop when', 'What to do']

export const repoFile = path => `${site.github}/blob/HEAD/${String(path).replace(/^\//, '')}`

export const CHOOSE = 'Choose one of these ways:'

export function releaseNotice(version, start, tagged = true) {
  const before = tagged
    ? `This is the note of ${version} as it was released, and its workflow pins or commands can be out of date.`
    : `This is a draft note of ${version}, which is not tagged in this repository yet, and its workflow pins or commands are not released yet.`
  return start ? { before: `${before} To wire a repository now, follow `, title: start.title, after: '.' } : { before, title: '', after: '' }
}

export const historical = (version, start) => releaseNotice(version, start, true)

export const historicalText = notice => `${notice.before}${notice.title}${notice.after}`

export const plain = text => String(text).replace(/`([^`]*)`/g, '$1')
