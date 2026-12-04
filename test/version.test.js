import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

test('an Unreleased heading blocks packing under the previous version', () => {
  const root = mkdtempSync(join(tmpdir(), 'niuma-version-'))
  try {
    const scripts = join(root, 'scripts')
    mkdirSync(scripts)
    const script = join(scripts, 'check-version.js')
    copyFileSync(new URL('../scripts/check-version.js', import.meta.url), script)
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'niuma-test', version: '1.8.4', type: 'module' }))
    writeFileSync(join(root, 'README.md'), '当前版本 `1.8.4`\n')
    const changelog = join(root, 'CHANGELOG.md')

    writeFileSync(changelog, '## [Unreleased]\n\n- Pending fix\n\n## [1.8.4]\n')
    const blocked = spawnSync(process.execPath, [script, '--quiet'], { encoding: 'utf8' })
    assert.equal(blocked.status, 1)
    assert.match(blocked.stderr, /Unreleased/)

    writeFileSync(changelog, '## [1.8.4]\n\n- Fix\n\n## [1.8.3]\n')
    const allowed = spawnSync(process.execPath, [script, '--quiet'], { encoding: 'utf8' })
    assert.equal(allowed.status, 0)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
