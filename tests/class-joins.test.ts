/**
 * Guards class names built from pieces. prettier-plugin-tailwindcss trimmed the leading space from ' selected' in
 * `card${on ? ' selected' : ''}`, gluing class names together (Orbs slots, Krillion, Noillirk), until
 * tailwindPreserveWhitespace was set. It also sorted 'space-y-3 theme-' + color into 'theme- space-y-3' + color, which
 * dropped every Orbs puzzle's color theme, so a class prefix goes in a template literal instead. This test fails if
 * the setting goes, a glued join is back in src, or a string literal puts a space after a '-' prefix.
 */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'

test('prettier keeps class whitespace and no class join glues 2 names together', () => {
  assert.equal(JSON.parse(readFileSync('.prettierrc.json', 'utf8')).tailwindPreserveWhitespace, true)
  const glued: string[] = []
  for (const file of readdirSync('src', { recursive: true, encoding: 'utf8' })) {
    if (!file.endsWith('.tsx')) continue
    const text = readFileSync(path.join('src', file), 'utf8')
    for (const m of text.matchAll(/className=\{`[^`]*?[\w-]\$\{[^}]*\?\s*'[a-z][^}]*\}/g))
      glued.push(`${file}: ${m[0]}`)
    for (const m of text.matchAll(/'[^'\n]*[a-z]- [^'\n]*'\s*\+/g)) glued.push(`${file}: ${m[0]}`)
  }
  assert.deepEqual(glued, [])
})
