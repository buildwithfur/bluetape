import { describe, expect, it } from 'vitest'
import { checkEntry, checkSource } from './check-copy.mjs'

describe('phone app text', () => {
  it.each([
    ['today.anyTime', 'Any time'],
    ['task.due', 'Due {{date}}'],
    ['task.add', 'Add a task'],
    ['shopping.empty', 'No items'],
  ])('allows facts, names and actions: %s', (key, text) => {
    expect(checkEntry(key, text)).toBeNull()
  })

  it.each([
    ['today.anyTime', 'Any time today, in any order'],
    ['today.empty', 'Nothing here yet. Add a task to begin.'],
    ['task.assign', 'Choose who should do this'],
    ['auth.next', 'Next you can join a family'],
    ['task.titleHint', 'Task name'],
  ])('rejects text that explains: %s', (key, text) => {
    expect(checkEntry(key, text)).not.toBeNull()
  })

  it('allows errors and warnings to say what is needed', () => {
    expect(checkEntry('login.invalidCode', 'That code has expired. Request a new one.')).toBeNull()
  })

  it('reads text written directly in a screen', () => {
    const screen = (text: string) => `export const Screen = () => <Text>${text}</Text>`
    expect(checkSource('a.tsx', screen('Tap a task to mark it done.'))).toHaveLength(1)
    expect(checkSource('a.tsx', screen('Shopping'))).toEqual([])
    expect(checkSource('a.tsx', `// copy-ok-file: legal text\n${screen('We keep it safe.')}`)).toEqual([])
  })
})
