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

test('release validation requires the version tag on the current commit', () => {
  const root = mkdtempSync(join(tmpdir(), 'niuma-release-version-'))
  const command = (...args) => spawnSync('git', args, { cwd:root, encoding:'utf8' })
  try {
    mkdirSync(join(root,'scripts'))
    const script = join(root,'scripts','check-version.js')
    copyFileSync(new URL('../scripts/check-version.js',import.meta.url),script)
    writeFileSync(join(root,'package.json'), JSON.stringify({ name:'niuma-test',version:'1.12.1',type:'module' }))
    writeFileSync(join(root,'README.md'), '当前版本 `1.12.1`\n')
    writeFileSync(join(root,'CHANGELOG.md'), '## [1.12.1]\n')
    assert.equal(command('init','-q').status,0)
    assert.equal(command('add','.').status,0)
    assert.equal(command('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','candidate').status,0)
    const check=() => spawnSync(process.execPath,[script,'--release','--quiet'],{ cwd:tmpdir(),encoding:'utf8' })
    assert.match(check().stderr,/v1\.12\.1.*HEAD/)
    assert.equal(command('tag','v1.12.1').status,0)
    assert.equal(check().status,0)
    // Dirty tracked file (e.g. local README edit after tagging) must block release gate.
    writeFileSync(join(root,'README.md'), '当前版本 `1.12.1`\n本地未提交改动\n')
    const dirtyTracked = check()
    assert.equal(dirtyTracked.status,1)
    assert.match(dirtyTracked.stderr,/working tree must be clean/)
    writeFileSync(join(root,'README.md'), '当前版本 `1.12.1`\n')
    assert.equal(check().status,0)
    // Untracked file in the workspace must also block release gate.
    writeFileSync(join(root,'stray.tmp'), 'leftover\n')
    assert.equal(check().status,1)
    rmSync(join(root,'stray.tmp'))
    assert.equal(check().status,0)
    assert.equal(command('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','--allow-empty','-qm','newer candidate').status,0)
    assert.equal(check().status,1)
  } finally { rmSync(root,{ recursive:true,force:true }) }
})
