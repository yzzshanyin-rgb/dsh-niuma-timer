import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const root = new URL('../', import.meta.url)

function read(path) {
  return readFileSync(new URL(path, root), 'utf8')
}

const { name, version } = JSON.parse(read('package.json'))
const versions = {
  'README.md': read('README.md').match(/^当前版本\s+\x60([^\x60]+)\x60\s*$/m)?.[1],
  'CHANGELOG.md': read('CHANGELOG.md').match(/^## \[([^\]\r\n]+)\]/m)?.[1]
}

for (const [file, documented] of Object.entries(versions)) {
  if (file === 'CHANGELOG.md' && documented?.toLowerCase() === 'unreleased') {
    console.error('CHANGELOG.md: assign a version to the Unreleased section before packing')
    process.exitCode = 1
  } else if (documented !== version) {
    console.error(`${file}: ${documented ?? '(missing)'} differs from package.json: ${version}`)
    process.exitCode = 1
  }
}

if (!process.exitCode && process.argv.includes('--release')) {
  const tag = 'v' + version
  const git = (...args) => execFileSync('git', args,
    { cwd:root, encoding:'utf8', stdio:['ignore','pipe','ignore'] })
  const rev = ref => git('rev-parse', '--verify', ref + '^{commit}').trim()
  try {
    if (rev('refs/tags/' + tag) !== rev('HEAD')) throw new Error('tag differs from HEAD')
  } catch {
    console.error(`Release tag ${tag} must point to HEAD before publishing.`)
    process.exitCode = 1
  }
  if (!process.exitCode) {
    try {
      const dirty = git('status', '--porcelain', '--untracked-files=all').trim()
      if (dirty) {
        console.error(`Release working tree must be clean before publishing:\n${dirty}`)
        process.exitCode = 1
      }
    } catch {
      console.error('Could not verify clean git working tree before publishing.')
      process.exitCode = 1
    }
  }
}

if (!process.exitCode && process.argv.includes('--published')) {
  try {
    const latest = JSON.parse(execFileSync('npm', ['view', name, 'dist-tags.latest', '--json'],
      { cwd:root, encoding:'utf8', stdio:['ignore','pipe','ignore'] }))
    if (latest !== version) throw new Error(`latest is ${latest ?? '(missing)'}`)
  } catch (error) {
    console.error(`Could not confirm npm latest for ${name}@${version}: ${error.message}`)
    process.exitCode = 1
  }
}

if (!process.exitCode && !process.argv.includes('--quiet')) console.log(`Version ${version} matches. Expected tarball: ${name}-${version}.tgz`)
