/**
 * Writes trigger phrases into a skill's own `description:` frontmatter, as the macOS
 * app's SkillFileEditor does, so both edit a SKILL.md the same way: the phrases join
 * the trigger list (made at the end when there is none), duplicates dropped, the value
 * quoted whenever it would not parse bare. The rules for the lists and their labels
 * are those of the app's DescriptionSections.swift.
 */

type Kind = 'triggers' | 'commands'
type Section = { kind: Kind; at: number; start: number; end: number; russian: boolean }

/** The only labels written until 2.15.1; a list that has one keeps its language. */
const RUSSIAN: ReadonlyArray<[string, Kind]> = [
  ['Триггерные фразы:', 'triggers'],
  ['Триггеры (RU):', 'triggers'],
  ['Триггеры:', 'triggers'],
  ['Команды:', 'commands'],
]
const ENGLISH: ReadonlyArray<[string, Kind]> = [
  ['Triggers:', 'triggers'],
  ['Commands:', 'commands'],
]

/**
 * The lists at the end of a description. Authors write "Triggers:" in the middle of
 * their own prose too, with more sentences after it: only a closing list counts, so the
 * English labels are read from the end.
 */
function sections(text: string): Section[] {
  const marks: Array<Omit<Section, 'end'>> = []
  for (const [label, kind] of RUSSIAN) {
    const at = text.indexOf(label)
    if (at >= 0) marks.push({ kind, at, start: at + label.length, russian: true })
  }
  const english: Array<Omit<Section, 'end'>> = []
  for (const [label, kind] of ENGLISH) {
    for (let at = text.indexOf(label); at >= 0; at = text.indexOf(label, at + label.length)) {
      english.push({ kind, at, start: at + label.length, russian: false })
    }
  }
  english.sort((a, b) => b.at - a.at)
  for (const mark of english) {
    const end = Math.min(text.length, ...marks.map(m => m.at).filter(at => at >= mark.start))
    if (startsSentence(text.slice(0, mark.at)) && isList(text.slice(mark.start, end), mark.kind)) marks.push(mark)
  }
  marks.sort((a, b) => a.at - b.at)
  return marks.map((mark, i) => ({ ...mark, end: marks[i + 1]?.at ?? text.length }))
}

function startsSentence(before: string): boolean {
  return before.trim() === '' || /[.!?)"'»]\s+$/.test(before)
}

/** One run of comma-separated items; "Commands: build and test" is prose. */
function isList(body: string, kind: Kind): boolean {
  const content = body.trim()
  if (content === '' || /[.!?]["')»]*\s+\p{Lu}/u.test(content)) return false
  return kind === 'triggers' || content.startsWith('/')
}

/** The list's own language, else that of the list next to it, else that of the description. */
function labelFor(kind: Kind, text: string, all: readonly Section[]): string {
  const russian = (all.find(s => s.kind === kind) ?? all[0])?.russian ?? /[\u0400-\u04FF]/.test(text)
  if (kind === 'triggers') return russian ? 'Триггеры:' : 'Triggers:'
  return russian ? 'Команды:' : 'Commands:'
}

export type EditResult = { text: string } | { error: 'frontmatter' | 'description' | 'nothing' }

/** The file with `phrases` (comma-separated) added to the skill's triggers. */
export function appendTriggers(file: string, phrases: string): EditResult {
  return rewrite(file, current => merged(current, phrases, 'triggers'))
}

/** One trigger phrase out; the section goes when it was the last. */
export function removeTrigger(file: string, phrase: string): EditResult {
  return rewrite(file, current => removing(current, phrase, 'triggers'))
}

/** One trigger phrase renamed in place. */
export function renameTrigger(file: string, from: string, to: string): EditResult {
  return rewrite(file, current => renaming(current, from, to.trim(), 'triggers'))
}

/** One slash command added: only the first of a comma list, as the app's Add (a second /command is routing noise). */
export function appendCommand(file: string, command: string): EditResult {
  return rewrite(file, current => merged(current, firstPhrase(command), 'commands'))
}

export function removeCommand(file: string, command: string): EditResult {
  return rewrite(file, current => removing(current, command, 'commands'))
}

/** The command file the app registers with an added command: `~/.claude/commands/<name>.md`, invoking the skill. */
export function commandFile(command: string, skill: string): { name: string; text: string } | undefined {
  const name = firstPhrase(command).replace(/\.$/, '').replace(/^\//, '')
  if (name === '') return undefined
  return { name, text: `Use the Skill tool to invoke "${skill}", then follow its instructions for this request: $ARGUMENTS\n` }
}

function firstPhrase(text: string): string {
  return (text.split(',')[0] ?? text).trim()
}

function rewrite(file: string, transform: (current: string) => string | undefined): EditResult {
  // A BOM and CRLF would fail the frontmatter guard; the write-back is LF, BOM-less.
  const raw = file.startsWith('\uFEFF') ? file.slice(1) : file
  const lines = raw.replace(/\r\n/g, '\n').split('\n')
  if (lines[0] !== '---') return { error: 'frontmatter' }
  const closing = lines.indexOf('---', 1)
  if (closing < 0) return { error: 'frontmatter' }
  let at = -1
  for (let i = 1; i < closing; i++) if ((lines[i] as string).startsWith('description:')) { at = i; break }
  if (at < 0) return { error: 'description' }

  const afterColon = (lines[at] as string).slice('description:'.length).trim()
  // `>` or `|` (with any chomp or indent indicator) heads a block scalar.
  const wasBlock = afterColon === '' || afterColon.startsWith('>') || afterColon.startsWith('|')
  let end = at
  let current: string
  if (wasBlock) {
    const collected: string[] = []
    for (let i = at + 1; i < closing && (lines[i] as string).startsWith(' '); i++) {
      collected.push((lines[i] as string).trim())
      end = i
    }
    current = collected.join(' ')
  } else {
    current = scalarValue(afterColon)
  }

  const next = transform(current)
  if (next === undefined) return { error: 'nothing' }
  const replacement = wasBlock ? ['description: >-', `  ${next}`] : isSafePlain(next) ? [`description: ${next}`] : [`description: ${doubleQuoted(next)}`]
  lines.splice(at, end - at + 1, ...replacement)
  return { text: lines.join('\n') }
}

function merged(current: string, adding: string, kind: Kind): string | undefined {
  const all = sections(current)
  const target = all.find(s => s.kind === kind)
  const label = labelFor(kind, current, all)
  if (!target) {
    const fresh = deduped(adding, '')
    if (fresh === undefined) return undefined
    let base = current.trim()
    if (base !== '' && !base.endsWith('.')) base += '.'
    return `${base === '' ? '' : `${base} `}${label} ${fresh}.`
  }
  const { content, before, after } = split(current, target)
  const fresh = deduped(adding, content)
  if (fresh === undefined) return undefined
  const joined = `${label} ${content}, ${fresh}.`
  return after === '' ? `${before}${joined}` : `${before}${joined} ${after}`
}

function removing(current: string, phrase: string, kind: Kind): string | undefined {
  const all = sections(current)
  const target = all.find(s => s.kind === kind)
  const label = labelFor(kind, current, all)
  if (!target) return undefined
  const { content, before, after } = split(current, target)
  const phrases = content.split(',').map(p => p.trim()).filter(p => p !== '')
  const remaining = phrases.filter(p => p !== phrase)
  if (remaining.length === phrases.length) return undefined
  if (remaining.length === 0) {
    // The whole section goes rather than leave "Triggers: .".
    const head = before.trim()
    if (head === '') return after
    return after === '' ? head : `${head} ${after}`
  }
  const joined = `${label} ${remaining.join(', ')}.`
  return after === '' ? `${before}${joined}` : `${before}${joined} ${after}`
}

function renaming(current: string, from: string, to: string, kind: Kind): string | undefined {
  const all = sections(current)
  const target = all.find(s => s.kind === kind)
  const label = labelFor(kind, current, all)
  if (!target || to === '' || to === from) return undefined
  const { content, before, after } = split(current, target)
  const phrases = content.split(',').map(p => p.trim())
  if (!phrases.includes(from)) return undefined
  const joined = `${label} ${phrases.map(p => (p === from ? to : p)).filter(p => p !== '').join(', ')}.`
  return after === '' ? `${before}${joined}` : `${before}${joined} ${after}`
}

/** The new phrases less those already there or repeated (case-insensitive); undefined when none is left. */
function deduped(adding: string, existing: string): string | undefined {
  const seen = new Set(existing.split(',').map(p => p.trim().toLowerCase()))
  const out: string[] = []
  for (const raw of adding.split(',')) {
    const phrase = raw.trim()
    if (phrase === '' || seen.has(phrase.toLowerCase())) continue
    seen.add(phrase.toLowerCase())
    out.push(phrase)
  }
  return out.length > 0 ? out.join(', ') : undefined
}

/** A list without its closing period, and what stands before its label and after it. */
function split(text: string, section: Section): { content: string; before: string; after: string } {
  let content = text.slice(section.start, section.end).trim()
  if (content.endsWith('.')) content = content.slice(0, -1)
  return { content, before: text.slice(0, section.at), after: text.slice(section.end).trim() }
}

/** Not full YAML: what separates a description that still parses bare from one that would break. */
function isSafePlain(text: string): boolean {
  const first = text[0]
  if (first === undefined) return true
  if ('"\'{[&*!|>%@`#-?:,'.includes(first)) return false
  if (text.includes(': ') || text.includes(' #') || text.endsWith(':') || text.endsWith(' ')) return false
  return !text.includes('\n') && !text.includes('\r')
}

function doubleQuoted(text: string): string {
  const escaped = text.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t')
  return `"${escaped}"`
}

/** A one-line YAML scalar as a reader sees it: quotes and escapes undone. */
function scalarValue(value: string): string {
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    let out = ''
    let escaping = false
    for (const ch of value.slice(1, -1)) {
      if (escaping) {
        out += ch === 'n' ? '\n' : ch === 'r' ? '\r' : ch === 't' ? '\t' : ch === '"' || ch === '\\' ? ch : `\\${ch}`
        escaping = false
      } else if (ch === '\\') escaping = true
      else out += ch
    }
    return escaping ? `${out}\\` : out
  }
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1).replace(/''/g, "'")
  return value
}
