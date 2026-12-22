import { expect, test } from 'bun:test'
import { sizeLabel } from '../src/size'

test('sizeLabel', () => {
  expect(sizeLabel(639)).toBe('phone')
  expect(sizeLabel(640)).toBe('tablet')
  expect(sizeLabel(1023)).toBe('tablet')
  expect(sizeLabel(1024)).toBe('desktop')
})
