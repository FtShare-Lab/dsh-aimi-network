import { execFileSync } from 'node:child_process'

const branch = execFileSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).trim()
if (branch !== 'master') {
  throw new Error(`verify:master must run on master, current branch is ${branch || '(detached)'}`)
}

execFileSync('npm', ['run', 'verify:merge'], { stdio: 'inherit' })
