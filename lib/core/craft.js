import path from 'node:path'
import { git, isSensitivePath, tryGit } from './git.js'

const CONVENTIONAL_RE = /^(feat|fix|chore|docs|refactor|test|build|ci|perf|style)(\(.+\))?!?:\s/
const GITMOJI_RE = /:[a-z0-9_+-]+:/

export function detectStyle(subjects) {
  const list = subjects.map((s) => String(s).trim()).filter(Boolean)
  if (!list.length) return 'plain'
  const conv = list.filter((s) => CONVENTIONAL_RE.test(s)).length / list.length
  const moji = list.filter((s) => GITMOJI_RE.test(s)).length / list.length
  if (conv > 0.5) return 'conventional'
  if (moji > 0.5) return 'gitmoji'
  return 'plain'
}

export function parseNameStatus(text) {
  return String(text ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split('\t')
      const status = parts[0].trim()
      const file = parts[parts.length - 1].trim()
      return { status: status[0], file, sensitive: isSensitivePath(file) }
    })
}

export function summarizeDiff(cwd, staged = true) {
  const scopeArgs = staged ? ['--cached'] : []
  let files = parseNameStatus(tryGit(cwd, ['diff', ...scopeArgs, '--name-status']))
  if (!files.length && staged) {
    // Nothing staged: fall back to the working tree so the tool is still useful.
    files = parseNameStatus(tryGit(cwd, ['diff', '--name-status']))
    staged = false
  }
  const diff = staged ? tryGit(cwd, ['diff', '--cached', '-U0']) : tryGit(cwd, ['diff', '-U0'])
  let added = 0
  let removed = 0
  const symbols = new Set()
  for (const line of diff.split('\n')) {
    if (line.startsWith('+') && !line.startsWith('+++')) {
      added += 1
      const m = /^\+\s*(?:export\s+)?(?:async\s+)?(?:function|def|class|const|let)\s+([A-Za-z_$][\w$]*)/.exec(line)
      if (m) symbols.add(m[1])
    } else if (line.startsWith('-') && !line.startsWith('---')) {
      removed += 1
    }
  }
  return { staged, files, added, removed, symbols: [...symbols].slice(0, 5) }
}

function scopeOf(files) {
  const primary = files.find((f) => !f.sensitive) ?? files[0]
  if (!primary) return 'core'
  const base = path.basename(primary.file).replace(/\.[^.]+$/, '')
  const dir = path.dirname(primary.file)
  const candidate = dir && dir !== '.' ? dir.split('/').pop() : base
  return String(candidate).toLowerCase().replace(/[^a-z0-9-]/g, '') || 'core'
}

function typeOf(files, added, removed) {
  if (!files.length) return 'chore'
  if (files.every((f) => f.status === 'A')) return 'feat'
  if (files.every((f) => f.status === 'D')) return 'refactor'
  if (files.some((f) => /\.(md|mdx|rst)$/i.test(f.file))) return 'docs'
  if (files.some((f) => /(^|\/)(test|tests|__tests__|spec)\b|\.(test|spec)\.[jt]sx?$/i.test(f.file))) return 'test'
  if (removed > added) return 'refactor'
  return 'fix'
}

function summaryOf(summary) {
  const names = summary.files.filter((f) => !f.sensitive).map((f) => path.basename(f.file))
  const subjectNames = names.slice(0, 3).join(', ')
  const verb = summary.files.every((f) => f.status === 'A') ? 'add' : summary.files.every((f) => f.status === 'D') ? 'remove' : 'update'
  let summaryText = `${verb} ${subjectNames || 'tracked files'} (+${summary.added}/-${summary.removed})`
  if (summary.symbols.length) summaryText += ` in ${summary.symbols.join(', ')}`
  return summaryText
}

function sensitiveNotice(files) {
  const hidden = files.filter((f) => f.sensitive)
  if (!hidden.length) return ''
  return hidden.map((f) => `${path.basename(f.file)} was staged — value hidden`).join('\n')
}

export function commitCraft(cwd, options = {}) {
  const style = options.style && options.style !== 'auto' ? options.style : detectStyle(tryGit(cwd, ['log', '-n', '50', '--pretty=%s']).split('\n'))
  const summary = summarizeDiff(cwd, options.staged !== false)
  const count = Math.min(3, Math.max(1, Number(options.count) || 3))
  const type = typeOf(summary.files, summary.added, summary.removed)
  const scope = scopeOf(summary.files)
  const base = summaryOf(summary)
  const hint = options.issue_hint ? ` (${options.issue_hint})` : ''
  const lowerBase = base.charAt(0).toLowerCase() + base.slice(1)

  const candidates = []
  if (style === 'gitmoji') {
    candidates.push(`:sparkles: ${base}`)
    candidates.push(`:wrench: ${lowerBase}${hint}`)
    candidates.push(`:white_check_mark: ${lowerBase} across ${summary.files.length} file(s)`)
  } else if (style === 'conventional') {
    candidates.push(`${type}(${scope}): ${truncate(lowerBase, 72 - type.length - scope.length - 4)}`)
    candidates.push(`fix(${scope}): ${truncate(lowerBase + hint, 72 - scope.length - 11)}`)
    candidates.push(`${truncate(`${type}(${scope}): ${lowerBase}, ${summary.files.length} file(s)`, 72)}`)
  } else {
    candidates.push(`${truncate(`${base}`, 72)}`)
    candidates.push(truncate(`${lowerBase}${hint}`, 72))
    candidates.push(truncate(`${makeTitle(base)} across ${summary.files.length} file(s) (+${summary.added} -${summary.removed})`, 72))
  }

  const picked = candidates.slice(0, count).map((subject, i) => ({
    label: String.fromCharCode(65 + i),
    subject: truncate(subject, 72),
    body: [
      `Why: ${type === 'fix' ? 'the previous behaviour was wrong or incomplete' : 'this change is needed for the next step'}.`,
      `What: ${lowerBase}.`,
      summary.staged ? 'Staged files only.' : 'Working tree changes (nothing staged).',
    ].join('\n'),
  }))

  const lines = []
  lines.push(`## Commit Craft — style: ${style}, ${summary.files.length} file(s), +${summary.added}/-${summary.removed}`)
  const notice = sensitiveNotice(summary.files)
  if (notice) lines.push(notice)
  for (const c of picked) {
    lines.push('')
    lines.push(`${c.label}. ${c.subject}`)
    lines.push(c.body.split('\n').map((l) => `   ${l}`).join('\n'))
  }
  lines.push('')
  lines.push(`Run \`/commit --yes --pick=${picked[0].label}\` to commit candidate ${picked[0].label}, or copy a message directly.`)
  lines.push('If Commit Craft saved you time, ⭐ github.com/liuhange789/dsh-commit-craft')
  return { style, summary, candidates: picked, markdown: lines.join('\n') }
}

function truncate(text, max) {
  const s = String(text)
  return s.length <= max ? s : `${s.slice(0, Math.max(0, max - 1)).trimEnd()}…`
}

function makeTitle(text) {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function parseCommits(raw) {
  return String(raw ?? '')
    .split('\x1e')
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk) => {
      const [hash = '', subject = '', body = ''] = chunk.split('\x1f')
      return { hash: hash.trim(), subject: subject.trim(), body: body.trim() }
    })
}

export function changelogBuild(cwd, options = {}) {
  let range = options.range
  if (!range) {
    const lastTag = tryGit(cwd, ['describe', '--tags', '--abbrev=0']).trim()
    range = lastTag ? `${lastTag}..HEAD` : 'HEAD'
  }
  const raw = tryGit(cwd, ['log', `--pretty=format:%H%x1f%s%x1f%b%x1e`, range])
  const commits = parseCommits(raw)
  const groups = { Added: [], Changed: [], Fixed: [], Removed: [], Security: [] }
  let nonConventional = 0
  for (const c of commits) {
    const m = /^([a-z]+)(\(.+\))?(!)?:\s*(.+)$/.exec(c.subject)
    const short = c.hash.slice(0, 7)
    const breaking = Boolean(m?.[3]) || /BREAKING CHANGE/i.test(c.body)
    if (!m) {
      nonConventional += 1
      groups.Changed.push(`- ${c.subject} (${short})`)
      continue
    }
    const type = m[1]
    const text = m[4]
    if (breaking) {
      groups.Changed.push(`- **BREAKING:** ${text} (${short})`)
    } else if (type === 'feat') groups.Added.push(`- ${text} (${short})`)
    else if (type === 'fix') groups.Fixed.push(`- ${text} (${short})`)
    else if (type === 'perf' || type === 'refactor') groups.Changed.push(`- ${text} (${short})`)
    else if (type === 'revert') groups.Fixed.push(`- revert: ${text} (${short})`)
    else groups.Changed.push(`- ${text} (${short})`)
    if (/security|vulnerab|cve/i.test(c.subject)) groups.Security.push(`- ${text} (${short})`)
  }
  const version = options.version || 'Unreleased'
  const date = options.date || new Date().toISOString().slice(0, 10)
  const lines = [`## [${version}] - ${date}`]
  if (nonConventional && nonConventional === commits.length) lines.push(`_No Conventional Commits found in ${commits.length} commit(s); all entries are grouped under Changed._`)
  for (const [title, entries] of Object.entries(groups)) {
    if (!entries.length) continue
    lines.push('', `### ${title}`, ...[...new Set(entries)])
  }
  if (commits.length === 0) lines.push('', '_No commits found in range._')
  return { commits: commits.length, groups, markdown: lines.join('\n') }
}

export function prDraft(cwd, options = {}) {
  const base = options.base || 'main'
  const log = tryGit(cwd, ['log', `${base}..HEAD`, '--pretty=format:%h %s'])
  const commits = log.split('\n').map((l) => l.trim()).filter(Boolean)
  const stat = tryGit(cwd, ['diff', '--stat', `${base}...HEAD`]).trim()
  const files = tryGit(cwd, ['diff', '--name-only', `${base}...HEAD`]).split('\n').filter(Boolean)
  const title = commits[0] ? commits[0].replace(/^[0-9a-f]+\s+/, '') : 'Update'
  const lines = [
    `# ${title}`,
    '',
    '## What changed',
    ...(commits.length ? commits.map((c) => `- ${c}`) : ['- (no commits ahead of base)']),
    '',
    '## Why',
    '- Explain the motivation in one or two sentences.',
    '',
    '## How to test',
    '- Run the project test suite and the changed path manually.',
    ...(files.length ? [`- Changed files: ${files.slice(0, 12).join(', ')}${files.length > 12 ? ` (+${files.length - 12} more)` : ''}`] : []),
    '',
    '## Risk',
    `- ${files.length} file(s) touched; review the diff stat:`,
    '```',
    stat || '(empty diff)',
    '```',
    '',
    '## Rollback',
    '- Revert this merge commit; no data migration is included.',
  ]
  return { title, commits: commits.length, files, markdown: lines.join('\n') }
}

export function stageAndCommit(cwd, message) {
  git(cwd, ['commit', '-m', message])
  return git(cwd, ['log', '-1', '--oneline']).trim()
}