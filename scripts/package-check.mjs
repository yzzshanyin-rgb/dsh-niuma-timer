import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import semver from 'semver'

test('packed client, docs, patch and assets match the declared package allowlist', () => {
  const cwd = new URL('../', import.meta.url)
  const pkg = JSON.parse(readFileSync(new URL('package.json', cwd)))
  const [pack] = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd }))
  const allowed = pkg.files.flatMap(item => item === 'locale/*.json' ? ['locale/en.json', 'locale/zh.json'] : [item])
  assert.equal(pack.version, pkg.version)
  const client = readFileSync(new URL(pkg.exports['./client'], cwd), 'utf8')
  assert.equal(client.match(/var CLIENT_VERSION = ["']([^"']+)["']/)?.[1], pkg.version)
  assert.equal(pkg.dependencies, undefined)
  assert(!pack.files.some(file => file.path.startsWith('src/')))
  assert.deepEqual(pack.files.map(file => file.path).sort(), [...allowed, 'package.json'].sort())
  const packed = new Set(pack.files.map(file => file.path))
  const readme = readFileSync(new URL('README.md', cwd), 'utf8')
  for (const match of readme.matchAll(/!?\[[^\]]*\]\(([^)]+)\)/g)) {
    const raw = match[1].trim().replace(/^<|>$/g, '').split(/\s+/)[0]
    if (!raw || raw.startsWith('#') || /^https?:\/\//i.test(raw)) continue
    const rel = raw.split(/[?#]/)[0].replace(/^\.\//, '')
    assert(packed.has(rel), `README relative link missing from npm pack: ${rel}`)
  }
  for (const entry of ['./client', './icon', '.']) {
    assert(allowed.includes(pkg.exports[entry].slice(2)))
  }
  assert(allowed.includes(pkg.dsh.bundle.patch.slice(2)))
})

test('the lockfile preserves the package DSH compatibility range', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)))
  const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url)))
  assert.equal(lock.packages[''].engines.dsh, pkg.engines.dsh)
})

test('DSH accepts the original 0.2, 0.3 and 0.4 ranges but stops before 0.5 prereleases', () => {
  const { engines } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)))
  // Match dsh-app-boot's evaluatePluginCompatibility, including prereleases.
  const accepts = version => semver.satisfies(version, engines.dsh, { includePrerelease: true })
  for (const version of [
    '0.2.2-rc.5', '0.2.2', '0.2.9', '0.3.0-rc.1', '0.3.0-rc.2', '0.3.0-rc.3',
    '0.3.0-rc.4', '0.3.0-rc.10', '0.3.0', '0.3.1-rc.1', '0.3.1', '0.3.99',
    '0.4.0-rc.1', '0.4.0-rc.2', '0.4.0', '0.4.1-rc.1', '0.4.9'
  ]) assert.equal(accepts(version), true, `expected DSH ${version} to match ${engines.dsh}`)
  for (const version of [
    '0.2.1', '0.2.2-rc.4', '0.3.0-alpha.1', '0.3.0-beta.1', '0.3.0-rc.0',
    '0.4.0-0', '0.4.0-alpha.1', '0.4.0-beta.1', '0.4.0-rc.0',
    '0.5.0-0', '0.5.0-alpha.1', '0.5.0-rc.1', '0.5.0', '1.0.0'
  ]) assert.equal(accepts(version), false, `unexpected DSH ${version} match for ${engines.dsh}`)
})
