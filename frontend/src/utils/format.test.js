import { describe, expect, it } from 'vitest'
import { formatDay, isOverdue } from './format'

const now = new Date(2026, 11, 17, 15, 0)

describe('isOverdue', () => {
  it.each([
    ['2026-12-16', 'Pending', true],
    ['2026-12-17', 'Pending', false],
    ['2026-12-16', 'Completed', false],
    [null, 'Pending', false],
  ])('due %s while %s is %s', (dueDate, status, expected) => {
    expect(isOverdue({ dueDate, status }, now)).toBe(expected)
  })
})

describe('formatDay', () => {
  it('keeps years below 100 as written', () => {
    const expected = new Date(0)
    expected.setFullYear(99, 0, 11)

    expect(formatDay('0099-01-11')).toBe(expected.toLocaleDateString())
    expect(formatDay('0099-01-11')).not.toContain('1999')
  })
})
