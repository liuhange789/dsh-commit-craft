import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { apply, name, inject } from '../src/index.js'
import { changelogBuild, commitCraft, detectStyle, prDraft } from '../src/core/craft.js'

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' })

async function fixture() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-commit-craft-'))
  git(dir, 'init', '-b', 'main')
  git(dir, 'config', 'user.email', 'test@example.com')
  git(dir, 'config', 'user.name', 'Test')
  git(dir, 'config', 'commit.gpgsign', 'false')
  await writeFile(path.join(dir, 'parser.js'), 'export function parse() { return [] }\n')
  git(dir, 'add', '-A')
  git(dir, 'commit', '-m', 'feat(parser): initial parser')
  return dir
}

test('plugin contract: 3 tools + 3 commands', () => {
  assert.equal(name, 'dsh-commit-craft')
  assert.deepEqual([...inject], ['tools', 'commands'])
  const tools = new Map()
  const commands = new Map()
  const ctx = {
    log() {},
    tools: { register: (d) => { tools.set(d.name, d); return () => tools.delete(d.name) } },
    commands: { register: (d) => { commands.set(d.name, d); return () => commands.delete(d.name) } },
  }
  const dispose = apply(ctx)
  assert.deepEqual([...tools.keys()].sort(), ['changelog_build', 'commit_craft', 'pr_draft'])
  assert.deepEqual([...commands.keys()].sort(), ['changelog', 'commit', 'pr'])
  dispose()
  assert.equal(tools.size, 0)
  assert.equal(commands.size, 0)
})

test('commit_craft: 3 candidates, subject <= 72, module name, conventional type(scope):', async () => {
  const dir = await fixture()
  try {
    await writeFile(path.join(dir, 'money.js'), 'export function parseCurrency(v) { return Number(v) }\n')
    await writeFile(path.join(dir, 'parser.js'), 'export function parse() { return [].filter(Boolean) }\n')
    git(dir, 'add', 'money.js', 'parser.js')
    const result = commitCraft(dir, { style: 'conventional' })
    assert.equal(result.candidates.length, 3)
    for (const c of result.candidates) {
      assert.ok(c.subject.length <= 72, `too long: ${c.subject}`)
      assert.match(c.subject, /^(feat|fix|refactor|docs|test|chore)(\([a-z0-9-]+\))?: /)
    }
    assert.match(result.markdown, /parser|money/i)
    assert.match(result.markdown, /A\. /)
    assert.ok(detectStyle(['feat(a): x', 'fix: y']) === 'conventional')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('changelog_build: groups 2 feat, 2 fix, 1 breaking; breaking bold in Changed; short hashes', async () => {
  const dir = await fixture()
  try {
    git(dir, 'tag', 'v0.1.0')
    const commits = [
      ['feat: add csv export', ''],
      ['feat(ui): add dark mode toggle', ''],
      ['fix: stop crash on empty row', ''],
      ['fix(api): handle timeout', ''],
      ['feat!: drop node 18 support', 'BREAKING CHANGE: node 18 is no longer supported'],
    ]
    for (const [subject, body] of commits) {
      await writeFile(path.join(dir, 'parser.js'), `export function parse() { return ${JSON.stringify(subject)} }\n`)
      git(dir, 'add', '-A')
      git(dir, 'commit', '-m', body ? `${subject}\n\n${body}` : subject)
    }
    const result = changelogBuild(dir, { version: '0.2.0', date: '2026-12-19' })
    assert.equal(result.commits, 5)
    assert.ok(result.groups.Added.some((l) => l.includes('add csv export')))
    assert.ok(result.groups.Added.some((l) => l.includes('dark mode toggle')))
    assert.ok(result.groups.Fixed.some((l) => l.includes('stop crash on empty row')))
    assert.ok(result.groups.Fixed.some((l) => l.includes('handle timeout')))
    assert.ok(result.groups.Changed.some((l) => l.includes('**BREAKING:**') && l.includes('drop node 18')))
    assert.match(result.markdown, /\([0-9a-f]{7}\)/)
    assert.match(result.markdown, /### Added/)
    assert.match(result.markdown, /### Fixed/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('pr_draft: 5 sections from commits ahead of main', async () => {
  const dir = await fixture()
  try {
    git(dir, 'checkout', '-b', 'feature/pr-draft')
    for (const subject of ['feat: first thing', 'fix: second thing', 'docs: third thing']) {
      await writeFile(path.join(dir, 'parser.js'), `export function parse() { return ${JSON.stringify(subject)} }\n`)
      git(dir, 'add', '-A')
      git(dir, 'commit', '-m', subject)
    }
    const draft = prDraft(dir, { base: 'main' })
    assert.equal(draft.commits, 3)
    for (const section of ['## What changed', '## Why', '## How to test', '## Risk', '## Rollback']) {
      assert.ok(draft.markdown.includes(section), `missing ${section}`)
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('security: a staged .env is shown by name only, its value never appears', async () => {
  const dir = await fixture()
  try {
    await writeFile(path.join(dir, '.env'), 'OPENAI_KEY=sk-supersecretvalue123\n')
    git(dir, 'add', '.env')
    const result = commitCraft(dir, { style: 'conventional' })
    assert.match(result.markdown, /\.env was staged — value hidden/)
    assert.ok(!result.markdown.includes('sk-supersecretvalue123'))
    assert.ok(!result.markdown.includes('OPENAI_KEY='))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('--yes commits candidate A through the command adapter', async () => {
  const dir = await fixture()
  try {
    await writeFile(path.join(dir, 'parser.js'), 'export function parse() { return [1] }\n')
    git(dir, 'add', '-A')
    const tools = new Map()
    const commands = new Map()
    const ctx = {
      log() {},
      tools: { register: (d) => { tools.set(d.name, d); return () => tools.delete(d.name) } },
      commands: { register: (d) => { commands.set(d.name, d); return () => commands.delete(d.name) } },
    }
    const dispose = apply(ctx)
    const preview = await commands.get('commit').handler({ rawInput: '', agent: { cwd: dir } })
    assert.equal(preview.kind, 'success')
    assert.match(preview.text, /Candidates|candidate|A\. /i)
    const committed = await commands.get('commit').handler({ rawInput: '--yes --pick=A', agent: { cwd: dir } })
    assert.equal(committed.kind, 'success')
    assert.match(committed.text, /Committed:/)
    assert.match(git(dir, 'log', '-1', '--pretty=%s'), /^fix\(parser\):|^refactor\(parser\):|^feat\(parser\):/)
    dispose()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})