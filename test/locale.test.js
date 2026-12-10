import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { STR } from '../src/locale/strings.js'

function placeholders(message) {
  return [...message.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort()
}

test('ARC-06 both UI dictionaries agree on supported keys and interpolation parameters', () => {
  assert.deepEqual(Object.keys(STR.zh).sort(), Object.keys(STR.en).sort())
  for (const key of Object.keys(STR.zh)) {
    assert.deepEqual(placeholders(STR.zh[key]), placeholders(STR.en[key]), key)
  }
})

test('ARC-06 both public locale files retain the same metadata shape', () => {
  for (const language of ['zh', 'en']) {
    const { meta } = JSON.parse(readFileSync(new URL('../locale/' + language + '.json', import.meta.url), 'utf8'))
    assert.deepEqual(Object.keys(meta).sort(), ['description', 'title'])
    assert(meta.title.length && meta.description.length)
  }
})
