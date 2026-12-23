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
    expect(localStorage.getItem('tack:device')).toBe(id)
    const again = await load()
    expect(again.deviceId()).toBe(id)
  })

  test('deviceId falls back to getRandomValues when randomUUID is missing', async () => {
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) })
    const storage = await load()
    expect(storage.deviceId()).toMatch(UUID)
  })

  test('a session belongs to its project and can be removed', async () => {
    const storage = await load()
    expect(storage.sessionKey('pk_1')).toBeNull()
    storage.setSessionKey('pk_1', 'ts_1')
    storage.setSessionKey('pk_2', 'ts_2')
    expect(localStorage.getItem('tack:session:pk_1')).toBe('ts_1')
    storage.setSessionKey('pk_1', null)
    expect(storage.sessionKey('pk_1')).toBeNull()
    expect(storage.sessionKey('pk_2')).toBe('ts_2')
  })

  test('hears about this project changing in another tab', async () => {
    const storage = await load()
    const run = vi.fn()
    const stop = storage.onSessionChange('pk_1', run)
    window.dispatchEvent(new StorageEvent('storage', { key: 'tack:session:pk_2' }))
    expect(run).not.toHaveBeenCalled()
    window.dispatchEvent(new StorageEvent('storage', { key: 'tack:session:pk_1' }))
    expect(run).toHaveBeenCalledTimes(1)
    stop()
    window.dispatchEvent(new StorageEvent('storage', { key: 'tack:session:pk_1' }))
    expect(run).toHaveBeenCalledTimes(1)
  })

  test('a review code is cleared for its key only', async () => {
    localStorage.setItem('tack:review:pk_1', 'abc')
    localStorage.setItem('tack:review:pk_2', 'def')
    const storage = await load()
    storage.clearReviewCode('pk_1')
    expect(localStorage.getItem('tack:review:pk_1')).toBeNull()
    expect(localStorage.getItem('tack:review:pk_2')).toBe('def')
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
    localStorage.setItem('tack:seen:pk_1', '{nope')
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
    storage.setSessionKey('pk_1', 'ts_1')
    expect(storage.sessionKey('pk_1')).toBe('ts_1')
    storage.setSessionKey('pk_1', null)
    expect(storage.sessionKey('pk_1')).toBeNull()
    expect(() => storage.clearReviewCode('pk_1')).not.toThrow()
    expect(storage.seen('pk_1')).toEqual({})
    storage.markSeen('pk_1', 't1', 9)
    expect(storage.seen('pk_1')).toEqual({ t1: 9 })
  })
  test('deviceId replaces a stored value that is not a uuid', async () => {
    localStorage.setItem('tack:device', 'not-a-uuid<script>')
    const storage = await load()
    const id = storage.deviceId()
    expect(id).toMatch(UUID)
    expect(localStorage.getItem('tack:device')).toBe(id)
    expect(storage.deviceId()).toBe(id)
  })

  test('deviceId returns an uppercase uuid lowercased and keeps the same person', async () => {
    const upper = 'A1B2C3D4-E5F6-4A7B-8C9D-0E1F2A3B4C5D'
    localStorage.setItem('tack:device', upper)
    const storage = await load()
    expect(storage.deviceId()).toBe(upper.toLowerCase())
    expect(storage.deviceId()).toBe(upper.toLowerCase())
  })

  test('a value kept in memory after a failed write wins over the older stored one', async () => {
    const stored = new Map<string, string>()
    let full = false
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (full) throw new Error('full')
        stored.set(key, value)
      },
      removeItem: (key: string) => stored.delete(key),
    })
    const storage = await load()
    storage.markSeen('pk_1', 'old', 1)
    full = true
    storage.markSeen('pk_1', 't1', 7)
    expect(JSON.parse(stored.get('tack:seen:pk_1') ?? '{}')).toEqual({ old: 1 })
    expect(storage.seen('pk_1')).toEqual({ old: 1, t1: 7 })
    expect(storage.pruneSeen('pk_1', new Set(['t1']))).toEqual({ t1: 7 })
    expect(storage.seen('pk_1')).toEqual({ t1: 7 })
    full = false
    storage.markSeen('pk_1', 't2', 8)
    expect(storage.seen('pk_1')).toEqual({ t1: 7, t2: 8 })
    expect(JSON.parse(stored.get('tack:seen:pk_1') ?? '{}')).toEqual({ t1: 7, t2: 8 })
  })
})
