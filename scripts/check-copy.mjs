// Fails when phone-app text explains instead of informing.
//
// The rule: a screen shows facts, names and actions. It never says how the app
// works, what to do next, or why. Errors, invalid input, delete confirmations
// and warnings before something is lost or shared are allowed.
//
// Usage: node scripts/check-copy.mjs [mobile]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const MAX_WORDS = 6
/** Locale keys whose text a person needs before losing data or to recover. */
const ALLOWED_KEY = /(confirm|error|failed|invalid|required|requirements|warning|tooMany|unsupported|incomplete|needsAccount|notFound|consent|handOver)/i
const EXPLAINING_KEY = /(hint|description|instructions|explanation|help)$/i
const PATTERNS = [
  [/[a-z')][.!](\s|$)/i, 'is a sentence'],
  [/^(tap|tick|press|swipe|choose|pick|enter|paste|start|use|try|type|ask)\b.*\b(to|and|or|what|who|how|your|the|this|for)\b/i, 'tells people what to do'],
  [/\b(you can|you'll|you will|we'll|we will|lets? you|so you can|this will)\b/i, 'explains what the app does'],
  [/\b(in any order|then switch|when it's (time|ready|done)|until it's)\b/i, 'explains how it works'],
]

/** Why the text breaks the rule, or null when it is fine. */
export function explains(text) {
  const plain = text.replace(/[’‘]/g, "'").replace(/{{.*?}}/g, 'x').trim()
  for (const [pattern, why] of PATTERNS) if (pattern.test(plain)) return why
  return plain.split(/\s+/).length > MAX_WORDS ? `is longer than ${MAX_WORDS} words` : null
}

export function checkEntry(key, text) {
  if (ALLOWED_KEY.test(key)) return null
  return EXPLAINING_KEY.test(key) ? 'has a key for explaining text' : explains(text)
}

/**
 * Text written directly in a screen. `// copy-ok-file: reason` exempts a file
 * that must spell things out, such as the privacy statement.
 */
export function checkSource(file, contents) {
  if (contents.includes('// copy-ok-file: ')) return []
  const source = ts.createSourceFile(file, contents, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const found = []
  const visit = (node) => {
    if (ts.isImportDeclaration(node)) return
    const text = ts.isJsxText(node)
      ? node.text.replace(/\s+/g, ' ').trim()
      : ts.isStringLiteralLike(node) && /^[A-Z][^/]*\s/.test(node.text)
        ? node.text
        : ''
    const why = /[a-z]{3}/i.test(text) ? explains(text) : null
    if (why) {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart(source))
      found.push({ line: line + 1, text, why })
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

function files(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name)
    if (entry.isDirectory()) return files(file)
    return /(?<!\.test)\.tsx?$/.test(file) ? [file] : []
  })
}

function run(app) {
  const localeDirectory = path.join(app, 'src/locales')
  const read = (name) => JSON.parse(fs.readFileSync(path.join(localeDirectory, name), 'utf8'))
  const english = read('en.json')
  const sources = [...files(path.join(app, 'app')), ...files(path.join(app, 'src'))]
  const code = sources.map((file) => [file, fs.readFileSync(file, 'utf8')])
  const problems = []

  for (const [key, text] of Object.entries(english)) {
    const why = checkEntry(key, text)
    if (why) problems.push(`en.json: ${key} ${why}: ${JSON.stringify(text)}`)
  }
  for (const [file, contents] of code) {
    for (const { line, text, why } of checkSource(file, contents)) {
      problems.push(`${file}:${line} ${why}: ${JSON.stringify(text)}`)
    }
  }

  // Dead and missing text hides from the rule, so keep the files in step.
  const all = code.map(([, contents]) => contents).join('\n')
  const prefixes = [...all.matchAll(/`([a-zA-Z.]+\.)\$\{/g)].map((match) => match[1])
  // `x_one` and `x_other` are the singular and plural of `x`.
  const base = (key) => key.replace(/_(one|other)$/, '')
  const known = new Set(Object.keys(english).flatMap((key) => [key, base(key)]))
  for (const key of known) {
    if (key !== base(key)) continue
    if (!all.includes(`'${key}'`) && !prefixes.some((prefix) => key.startsWith(prefix))) {
      problems.push(`en.json: ${key} is not used`)
    }
  }
  for (const [, key] of all.matchAll(/\bt\(\s*'([^']+)'/g)) {
    if (!known.has(key)) problems.push(`en.json: ${key} is missing`)
  }
  for (const name of fs.readdirSync(localeDirectory).filter((name) => name !== 'en.json')) {
    const locale = read(name)
    for (const key of Object.keys(english)) if (!(key in locale)) problems.push(`${name}: ${key} is missing`)
    for (const key of Object.keys(locale)) if (!(key in english)) problems.push(`${name}: ${key} is not in en.json`)
  }

  if (problems.length) {
    console.error(`${problems.join('\n')}\n\n${problems.length} text problems. The rule is at the top of scripts/check-copy.mjs.`)
    process.exitCode = 1
  } else {
    console.log(`copy check passed (${Object.keys(english).length} texts, ${sources.length} files)`)
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run(process.argv[2] ?? 'mobile')
}
