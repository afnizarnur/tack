import { env } from 'cloudflare:workers'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { db } from '../src/db/client'
import { authors, identities, members, users } from '../src/db/schema'
import type { Env } from '../src/env'
import { newId } from '../src/lib/ids'
import { getThread } from '../src/services/threads'
import { type GoogleProfile, isOwner, signInUser } from '../src/services/users'
import { call, seedProject, signIn, validInput } from './helpers'

const PHOTO = 'https://lh3.googleusercontent.com/a/x'

const profile = (overrides: Partial<GoogleProfile> = {}): GoogleProfile => ({
  subject: 'google-1',
  email: 'nico@example.com',
  name: 'Nico',
  picture: PHOTO,
  ...overrides,
})

const withOwner = (email: string): Env => ({ ...env, OWNER_EMAIL: email })

describe('signInUser', () => {
  it('creates a person with a Google identity', async () => {
    const user = await signInUser(env, profile())
    expect(user).toEqual({ id: expect.any(String), name: 'Nico', picture: PHOTO, guest: false })
    const [identity] = await db(env).select().from(identities)
    expect(identity).toMatchObject({ provider: 'google', subject: 'google-1', userId: user.id })
  })

  it('keeps one person when their email and name change', async () => {
    const first = await signInUser(env, profile())
    const second = await signInUser(env, profile({ email: 'new@example.com', name: 'Nico N' }))
    expect(second.id).toBe(first.id)
    const rows = await db(env).select().from(users)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ email: 'new@example.com', name: 'Nico N' })
  })

  it('does not match people by email', async () => {
    const first = await signInUser(env, profile())
    const second = await signInUser(env, profile({ subject: 'google-2' }))
    expect(second.id).not.toBe(first.id)
  })

  it('creates one person when the same account signs in twice at once', async () => {
    const [a, b] = await Promise.all([signInUser(env, profile()), signInUser(env, profile())])
    expect(a.id).toBe(b.id)
    expect(await db(env).select().from(users)).toHaveLength(1)
  })

  it('shows a new name and photo on old comments', async () => {
    const p = await seedProject({ allowedOrigins: ['https://proto.pages.dev'] })
    const res = await call('/v1/threads', {
      method: 'POST',
      headers: (await signIn(p)).headers,
      body: JSON.stringify(validInput()),
    })
    const thread = (await res.json()) as { id: string; createdBy: { id: string } }
    const user = await signInUser(env, profile())
    await db(env)
      .update(authors)
      .set({ userId: user.id })
      .where(eq(authors.id, thread.createdBy.id))

    await signInUser(env, profile({ name: 'Nico N' }))

    const detail = await getThread(env, p.id, thread.id)
    const person = { id: thread.createdBy.id, name: 'Nico N', isAgent: false }
    const expected = { ...person, picture: PHOTO, signedIn: true, guest: false }
    expect(detail?.createdBy).toEqual(expected)
    expect(detail?.comments[0].author).toEqual(expected)
    expect(detail?.events[0].actor).toEqual(expected)
  })

  it.each(['', '   '])('calls a person without a name Someone (%j)', async (name) => {
    expect((await signInUser(env, profile({ name }))).name).toBe('Someone')
  })

  it('cuts a long name without splitting a character', async () => {
    const { name } = await signInUser(env, profile({ name: '👩‍🎨'.repeat(80) }))
    expect(name.length).toBeLessThanOrEqual(60)
    expect(name).toBe('👩‍🎨'.repeat(12))
  })

  it.each([
    null,
    'http://lh3.googleusercontent.com/a/x',
    'https://googleusercontent.com.evil.test/x',
    'https://evilgoogleusercontent.com/x',
    'javascript:alert(1)',
    'not a url',
  ])('drops a photo that is not from Google (%s)', async (picture) => {
    expect((await signInUser(env, profile({ picture }))).picture).toBeNull()
  })
})

describe('first owner', () => {
  it('is the first person to sign in with the owner email, in any case', async () => {
    const user = await signInUser(
      withOwner(' Owner@Example.com '),
      profile({ email: 'owner@example.com' }),
    )
    expect(await isOwner(env, 'default', user.id)).toBe(true)
    expect(await isOwner(env, 'other', user.id)).toBe(false)
  })

  it('is not anyone else', async () => {
    const user = await signInUser(withOwner('owner@example.com'), profile())
    expect(await isOwner(env, 'default', user.id)).toBe(false)
  })

  it('stays the same when the setting changes later', async () => {
    await signInUser(withOwner('owner@example.com'), profile({ email: 'owner@example.com' }))
    const late = await signInUser(
      withOwner('late@example.com'),
      profile({ subject: 'google-2', email: 'late@example.com' }),
    )
    expect(await isOwner(env, 'default', late.id)).toBe(false)
    expect(await db(env).select().from(members)).toHaveLength(1)
  })

  it('is nobody when the setting is empty', async () => {
    await signInUser(withOwner(''), profile({ email: '' }))
    expect(await db(env).select().from(members)).toHaveLength(0)
  })
})

describe('authors', () => {
  it('allows one author per person in a project', async () => {
    const row = { projectId: 'p1', name: 'Nico', userId: 'u1', createdAt: 0 }
    await db(env)
      .insert(authors)
      .values({ ...row, id: newId() })
    await expect(
      db(env)
        .insert(authors)
        .values({ ...row, id: newId() }),
    ).rejects.toThrow()
  })
})
