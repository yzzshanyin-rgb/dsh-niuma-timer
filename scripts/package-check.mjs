import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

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
  for (const entry of ['./client', './icon', '.']) {
    assert(allowed.includes(pkg.exports[entry].slice(2)))
  }
  assert(allowed.includes(pkg.dsh.bundle.patch.slice(2)))
})

test('the package opts in to DSH 0.3.0-rc.1, rc.2 and rc.3 explicitly and retains its 0.2 compatibility range', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)))
  const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url)))
  assert.equal(pkg.engines.dsh, '>=0.2.2-rc.5 <0.3.0-0 || 0.3.0-rc.1 || 0.3.0-rc.2 || 0.3.0-rc.3')
  assert.equal(lock.packages[''].engines.dsh, pkg.engines.dsh)
})
