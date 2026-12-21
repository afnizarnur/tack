import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import { createProject, listProjects, projectSetup, updateProject } from '../src/services/projects'
import { call, headersFor, validInput } from './helpers'

describe('project services', () => {
  it('creates a project, rotates the review code and keeps the key', async () => {
    const p = await createProject(env, {
      name: 'Profile',
      allowedOrigins: ['https://profile-*.vercel.app'],
    })
    expect(p.key).toMatch(/^pk_/)
    const old = { id: p.id, key: p.key, reviewCode: p.reviewCode }
    const rotated = await updateProject(env, p.id, { rotateReviewCode: true })
    expect(rotated.reviewCode).not.toBe(old.reviewCode)
    expect(rotated.key).toBe(old.key)
    const origin = 'https://profile-abc.vercel.app'
    expect((await call('/v1/boot', { headers: headersFor(old, { origin }) })).status).toBe(401)
    expect(
      (
        await call('/v1/threads', {
          method: 'POST',
          headers: headersFor(old, { origin }),
          body: JSON.stringify(validInput({ pageUrl: `${origin}/home` })),
        })
      ).status,
    ).toBe(401)
    expect((await call('/v1/boot', { headers: headersFor(rotated, { origin }) })).status).toBe(200)
    expect(projectSetup(rotated, 'https://stet.example.workers.dev')).toEqual({
      snippet: `<script src="https://stet.example.workers.dev/loader.js" data-stet-key="${rotated.key}" defer></script>`,
      reviewParam: `?review=${rotated.reviewCode}`,
    })
  })

  it('rotating the key makes the old key unknown', async () => {
    const p = await createProject(env, { name: 'Keys' })
    const rotated = await updateProject(env, p.id, { rotateKey: true })
    expect(rotated.key).not.toBe(p.key)
    expect(rotated.reviewCode).toBe(p.reviewCode)
    const res = await call('/v1/boot', { headers: headersFor(p) })
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'unknown_project' })
    expect((await call('/v1/boot', { headers: headersFor(rotated) })).status).toBe(200)
  })

  it('updates the name and origins, and lists projects', async () => {
    const p = await createProject(env, { name: '  Spaced  ' })
    expect(p.name).toBe('Spaced')
    expect(p.allowedOrigins).toEqual([])
    const updated = await updateProject(env, p.id, {
      name: 'Renamed',
      allowedOrigins: ['http://localhost:3000'],
    })
    expect(updated).toMatchObject({
      name: 'Renamed',
      allowedOrigins: ['http://localhost:3000'],
      key: p.key,
    })
    expect((await listProjects(env)).map((x) => x.id)).toContain(p.id)
  })

  it('rejects invalid input', async () => {
    const bad = { code: 'invalid_input', status: 400 }
    await expect(createProject(env, { name: '   ' })).rejects.toMatchObject(bad)
    await expect(createProject(env, { name: 'x'.repeat(81) })).rejects.toMatchObject(bad)
    for (const origin of [
      'https://a.com/path',
      'https://a.com/',
      'ftp://a.com',
      'a.com',
      'https://a.com?x=1',
      'https://',
      `https://${'a'.repeat(200)}.com`,
      'https://*.com',
      'https://*.*',
      'https://a.*.dev',
      'https://**.pages.dev',
      'https://*',
    ]) {
      await expect(
        createProject(env, { name: 'Ok', allowedOrigins: [origin] }),
      ).rejects.toMatchObject(bad)
    }
    const many = Array.from({ length: 21 }, (_, i) => `https://a${i}.com`)
    await expect(createProject(env, { name: 'Ok', allowedOrigins: many })).rejects.toMatchObject(
      bad,
    )
    for (const origin of [
      'https://a.com',
      'http://localhost:5173',
      'https://*.pages.dev',
      'https://p-*.vercel.app:8443',
    ]) {
      await expect(
        createProject(env, { name: 'Ok', allowedOrigins: [origin] }),
      ).resolves.toBeTruthy()
    }
    const lowered = await createProject(env, {
      name: 'Case',
      allowedOrigins: ['HTTPS://Proto-*.Vercel.App'],
    })
    expect(lowered.allowedOrigins).toEqual(['https://proto-*.vercel.app'])
    await expect(updateProject(env, crypto.randomUUID(), { name: 'Nope' })).rejects.toMatchObject({
      code: 'not_found',
      status: 404,
    })
    const p = await createProject(env, { name: 'Real' })
    await expect(
      updateProject(env, p.id, { allowedOrigins: ['https://a.com/x'] }),
    ).rejects.toMatchObject(bad)
  })
})
