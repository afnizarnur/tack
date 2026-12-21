import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

async function load() {
  vi.resetModules()
  return import('../src/storage')
}

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('storage', () => {
  test('deviceId is a lowercase uuid, created once and persisted', async () => {
    const storage = await load()
    const id = storage.deviceId()
    expect(id).toMatch(UUID)
    expect(storage.deviceId()).toBe(id)
    expect(localStorage.getItem('stet:device')).toBe(id)
    const again = await load()
    expect(again.deviceId()).toBe(id)
  })

  test('deviceId falls back to getRandomValues when randomUUID is missing', async () => {
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) })
    const storage = await load()
    expect(storage.deviceId()).toMatch(UUID)
  })

  test('name is trimmed, cut to 60 characters and empty is not saved', async () => {
    const storage = await load()
    expect(storage.name()).toBeNull()
    storage.setName('  Ada  ')
    expect(storage.name()).toBe('Ada')
    storage.setName('x'.repeat(80))
    expect(storage.name()).toBe('x'.repeat(60))
    storage.setName('Ada')
    storage.setName('   ')
    expect(storage.name()).toBe('Ada')
  })

  test('review codes are stored per key and can be cleared', async () => {
    const storage = await load()
    expect(storage.reviewCode('pk_1')).toBeNull()
    storage.setReviewCode('pk_1', 'abc')
    expect(storage.reviewCode('pk_1')).toBe('abc')
    expect(localStorage.getItem('stet:review:pk_1')).toBe('abc')
    expect(storage.reviewCode('pk_2')).toBeNull()
    storage.clearReviewCode('pk_1')
    expect(storage.reviewCode('pk_1')).toBeNull()
  })

  test('seen records thread activity per key', async () => {
    const storage = await load()
    expect(storage.seen('pk_1')).toEqual({})
    storage.markSeen('pk_1', 't1', 50)
    storage.markSeen('pk_1', 't2', 60)
    expect(storage.seen('pk_1')).toEqual({ t1: 50, t2: 60 })
    expect(storage.seen('pk_2')).toEqual({})
  })

  test('seen is empty for corrupt json', async () => {
    localStorage.setItem('stet:seen:pk_1', '{nope')
    const storage = await load()
    expect(storage.seen('pk_1')).toEqual({})
    storage.markSeen('pk_1', 't1', 5)
    expect(storage.seen('pk_1')).toEqual({ t1: 5 })
  })

  test('every function still works when localStorage throws', async () => {
    const storage = await load()
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const id = storage.deviceId()
    expect(id).toMatch(UUID)
    expect(storage.deviceId()).toBe(id)
    expect(storage.name()).toBeNull()
    storage.setName(' Bo ')
    expect(storage.name()).toBe('Bo')
    storage.setReviewCode('pk_1', 'abc')
    expect(storage.reviewCode('pk_1')).toBe('abc')
    storage.clearReviewCode('pk_1')
    expect(storage.reviewCode('pk_1')).toBeNull()
    expect(storage.seen('pk_1')).toEqual({})
    storage.markSeen('pk_1', 't1', 9)
    expect(storage.seen('pk_1')).toEqual({ t1: 9 })
  })
})
