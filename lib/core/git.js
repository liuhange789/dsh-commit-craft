import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import path from 'node:path'

/** Run a local git command in `cwd`; returns stdout (trimmed trailing newlines). */
export function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 16 * 1024 * 1024 })
}

export function isRepo(cwd) {
  try {
    return git(cwd, ['rev-parse', '--is-inside-work-tree']).trim() === 'true'
  } catch {
    return false
  }
}

export function tryGit(cwd, args) {
  try {
    return git(cwd, args)
  } catch {
    return ''
  }
}

export function backupAndWrite(file, content) {
  if (existsSync(file)) copyFileSync(file, `${file}.bak`)
  writeFileSync(file, content, 'utf8')
}

export function readIfExists(file) {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return null
  }
}

export function rel(cwd, file) {
  return path.relative(cwd, file).split(path.sep).join('/')
}

export const SENSITIVE_RE = /(^|\/)(\.env(\..+)?|.+secret.+|id_rsa|id_ed25519|\.npmrc|credentials\.json)$/i

export function isSensitivePath(file) {
  return SENSITIVE_RE.test(file)
}