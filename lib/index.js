import { createLogger, registerCommand, registerTool, workspacePath } from './kit/host.js'
import { backupAndWrite, isRepo } from './core/git.js'
import { changelogBuild, commitCraft, prDraft, stageAndCommit } from './core/craft.js'
import path from 'node:path'

export const name = 'dsh-commit-craft'
export const inject = ['tools', 'commands']

const cwdOf = (exec) => exec?.agent?.workspace?.path ?? exec?.agent?.cwd ?? exec?.cwd ?? process.cwd()

export function apply(ctx) {
  const log = createLogger(ctx, name)
  const disposers = []

  const guardRepo = (cwd) => {
    if (!isRepo(cwd)) throw new Error(`Not a git repository: ${cwd}. Run this inside a git working tree.`)
  }

  disposers.push(
    registerTool(ctx, {
      name: 'commit_craft',
      description:
        'Read the staged diff of the current git repo and return 3 ready-to-use commit messages (short, standard, detailed) matched to the repository style (conventional / gitmoji / plain). Read-only: never commits. Hides values of staged secret-like files.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          staged: { type: 'boolean', description: 'Use the staged changes (default true); false uses the working tree diff' },
          count: { type: 'number', description: 'Number of candidates, 1-3 (default 3)' },
          style: { type: 'string', enum: ['auto', 'conventional', 'gitmoji', 'plain'], description: 'Commit message style, auto detects from git log' },
          issue_hint: { type: 'string', description: 'Optional issue reference to include, e.g. #128' },
        },
      },
      async execute(args, exec) {
        const cwd = cwdOf(exec)
        guardRepo(cwd)
        const result = commitCraft(cwd, { staged: args.staged !== false, count: args.count, style: args.style, issue_hint: args.issue_hint })
        log.info(`commit_craft: ${result.candidates.length} candidates, style=${result.style}`)
        return result.markdown
      },
    }),
  )

  disposers.push(
    registerTool(ctx, {
      name: 'changelog_build',
      description:
        'Turn a git range (default: last tag..HEAD) into a Keep a Changelog entry grouped into Added / Changed / Fixed / Removed / Security with short hashes. Read-only unless file=true, which appends to CHANGELOG.md after writing a .bak backup.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          range: { type: 'string', description: 'git range, default last-tag..HEAD' },
          version: { type: 'string', description: 'Version heading, default Unreleased' },
          file: { type: 'boolean', description: 'Append to CHANGELOG.md (creates a .bak first). Default false.' },
          date: { type: 'string', description: 'Release date YYYY-MM-DD, default today' },
        },
      },
      async execute(args, exec) {
        const cwd = cwdOf(exec)
        guardRepo(cwd)
        const result = changelogBuild(cwd, { range: args.range, version: args.version, date: args.date })
        if (args.file === true) {
          const file = path.join(cwd, 'CHANGELOG.md')
          const existing = await import('node:fs/promises').then((fs) => fs.readFile(file, 'utf8')).catch(() => '# Changelog\n')
          const next = `${result.markdown}\n\n${existing}`
          backupAndWrite(file, next)
          return `${result.markdown}\n\nWritten to CHANGELOG.md (backup: CHANGELOG.md.bak).`
        }
        return result.markdown
      },
    }),
  )

  disposers.push(
    registerTool(ctx, {
      name: 'pr_draft',
      description:
        'Draft a pull request title and Markdown body (What changed / Why / How to test / Risk / Rollback) from the commits and diff on the current branch relative to base. Read-only.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          base: { type: 'string', description: 'Base branch, default main' },
        },
      },
      async execute(args, exec) {
        const cwd = cwdOf(exec)
        guardRepo(cwd)
        return prDraft(cwd, { base: args.base || 'main' }).markdown
      },
    }),
  )

  disposers.push(
    registerCommand(ctx, {
      name: 'commit',
      description: 'Show 3 commit message candidates from the staged diff. Add --yes to commit (with --pick=A|B|C, default A).',
      input: '[--yes] [--pick=A|B|C] [--style=auto|conventional|gitmoji|plain]',
      handler: async (raw, invocation) => {
        const cwd = workspacePath(invocation)
        guardRepo(cwd)
        const parts = String(raw ?? '').split(/\s+/).filter(Boolean)
        const yes = parts.includes('--yes')
        const pickArg = parts.find((p) => p.startsWith('--pick='))
        const styleArg = parts.find((p) => p.startsWith('--style='))
        const style = styleArg ? styleArg.split('=')[1] : 'auto'
        if (!yes) return commitCraft(cwd, { style }).markdown
        const result = commitCraft(cwd, { style })
        const label = pickArg ? pickArg.split('=')[1].toUpperCase() : 'A'
        const candidate = result.candidates.find((c) => c.label === label) ?? result.candidates[0]
        const message = `${candidate.subject}\n\n${candidate.body}`
        const committed = stageAndCommit(cwd, message)
        return `Committed: ${committed}`
      },
    }),
  )

  disposers.push(
    registerCommand(ctx, {
      name: 'changelog',
      description: 'Build a Keep a Changelog entry for a git range. Add --write to prepend it to CHANGELOG.md (with .bak backup).',
      input: '[range] [--write] [--version=x.y.z]',
      handler: async (raw, invocation) => {
        const cwd = workspacePath(invocation)
        guardRepo(cwd)
        const parts = String(raw ?? '').split(/\s+/).filter(Boolean)
        const write = parts.includes('--write')
        const versionArg = parts.find((p) => p.startsWith('--version='))
        const range = parts.find((p) => !p.startsWith('--')) || undefined
        const result = changelogBuild(cwd, { range, version: versionArg?.split('=')[1] })
        if (write) {
          const file = path.join(cwd, 'CHANGELOG.md')
          const existing = await import('node:fs/promises').then((fs) => fs.readFile(file, 'utf8')).catch(() => '# Changelog\n')
          backupAndWrite(file, `${result.markdown}\n\n${existing}`)
          return `${result.markdown}\n\nWritten to CHANGELOG.md (backup: CHANGELOG.md.bak).`
        }
        return result.markdown
      },
    }),
  )

  disposers.push(
    registerCommand(ctx, {
      name: 'pr',
      description: 'Print a PR title and body draft for the current branch relative to base (default main).',
      input: '[base]',
      handler: async (raw, invocation) => {
        const cwd = workspacePath(invocation)
        guardRepo(cwd)
        return prDraft(cwd, { base: String(raw ?? '').trim() || 'main' }).markdown
      },
    }),
  )

  return () => {
    for (const dispose of disposers) {
      try {
        dispose?.()
      } catch {
        // best effort
      }
    }
  }
}