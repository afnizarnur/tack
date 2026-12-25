import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import {
  createProject,
  listProjects,
  projectSetup,
  updateProject,
  withSetup,
} from '../src/services/projects'
import { createToken } from '../src/services/tokens'
import { answerOf, call, headersFor, runTool, validInput } from './helpers'

describe('project services', () => {
  it('creates a project, rotates the review code and keeps the key', async () => {
    const p = await createProject(env, 'default', {
      name: 'Profile',
      allowedOrigins: ['https://profile-*.vercel.app'],
    })
    expect(p.key).toMatch(/^pk_/)
    const old = { id: p.id, key: p.key, reviewCode: p.reviewCode }
    const rotated = await updateProject(env, 'default', p.id, { rotateReviewCode: true })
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
    expect(projectSetup(rotated, 'https://tack.example.workers.dev')).toEqual({
      snippet: `<script src="https://tack.example.workers.dev/loader.js" data-tack-key="${rotated.key}" defer></script>`,
      reviewParam: `?review=${rotated.reviewCode}`,
    })
  })

  it('rotating the key makes the old key unknown', async () => {
    const p = await createProject(env, 'default', { name: 'Keys' })
    const rotated = await updateProject(env, 'default', p.id, { rotateKey: true })
    expect(rotated.key).not.toBe(p.key)
    expect(rotated.reviewCode).toBe(p.reviewCode)
    const res = await call('/v1/boot', { headers: headersFor(p) })
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'unknown_project' })
    expect((await call('/v1/boot', { headers: headersFor(rotated) })).status).toBe(200)
  })

  it('updates the name and origins, and lists projects', async () => {
    const p = await createProject(env, 'default', { name: '  Spaced  ' })
    expect(p.name).toBe('Spaced')
    expect(p.allowedOrigins).toEqual([])
    const updated = await updateProject(env, 'default', p.id, {
      name: 'Renamed',
      allowedOrigins: ['http://localhost:3000'],
    })
    expect(updated).toMatchObject({
      name: 'Renamed',
      allowedOrigins: ['http://localhost:3000'],
      key: p.key,
    })
    expect((await listProjects(env, 'default')).map((x) => x.id)).toContain(p.id)
  })

  it('rejects invalid input', async () => {
    const bad = { code: 'invalid_input', status: 400 }
    await expect(createProject(env, 'default', { name: '   ' })).rejects.toMatchObject(bad)
    await expect(createProject(env, 'default', { name: 'x'.repeat(81) })).rejects.toMatchObject(bad)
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
        createProject(env, 'default', { name: 'Ok', allowedOrigins: [origin] }),
      ).rejects.toMatchObject(bad)
    }
    const many = Array.from({ length: 21 }, (_, i) => `https://a${i}.com`)
    await expect(
      createProject(env, 'default', { name: 'Ok', allowedOrigins: many }),
    ).rejects.toMatchObject(bad)
    for (const origin of [
      'https://a.com',
      'http://localhost:5173',
      'https://*.pages.dev',
      'https://p-*.vercel.app:8443',
    ]) {
      await expect(
        createProject(env, 'default', { name: 'Ok', allowedOrigins: [origin] }),
      ).resolves.toBeTruthy()
    }
    const lowered = await createProject(env, 'default', {
      name: 'Case',
      allowedOrigins: ['HTTPS://Proto-*.Vercel.App'],
    })
    expect(lowered.allowedOrigins).toEqual(['https://proto-*.vercel.app'])
    await expect(
      updateProject(env, 'default', crypto.randomUUID(), { name: 'Nope' }),
    ).rejects.toMatchObject({
      code: 'not_found',
      status: 404,
    })
    const p = await createProject(env, 'default', { name: 'Real' })
    await expect(
      updateProject(env, 'default', p.id, { allowedOrigins: ['https://a.com/x'] }),
    ).rejects.toMatchObject(bad)
  })
})

describe('the saved address', () => {
  const BAD = { code: 'invalid_input', status: 400 }
  const SHOP = 'https://p.example.com/shop/'
  const make = (address?: string) =>
    createProject(env, 'default', {
      name: 'Shop',
      allowedOrigins: ['https://p.example.com'],
      address,
    })
  const linkOf = (project: Awaited<ReturnType<typeof make>>) =>
    withSetup(project, 'https://tack.test').reviewLink

  it('keeps the path, drops an old review code and makes a complete link', async () => {
    const p = await make(`${SHOP}?review=old`)
    expect(p.address).toBe(SHOP)
    expect(linkOf(p)).toBe(`${SHOP}?review=${p.reviewCode}`)
    const [saved] = (await listProjects(env, 'default')).filter((row) => row.id === p.id)
    expect(saved.address).toBe(SHOP)
  })

  it('is optional', async () => {
    const p = await make()
    expect(p.address).toBeNull()
    expect(linkOf(p)).toBeNull()
  })

  it.each([
    'https://other.com/',
    'http://localhost:3000/',
    'ftp://p.example.com/',
    'https://me:pw@p.example.com/',
    'nope',
    `https://p.example.com/${'a'.repeat(1979)}`,
  ])('refuses %s', async (address) => {
    await expect(make(address)).rejects.toMatchObject(BAD)
    const p = await make(SHOP)
    await expect(updateProject(env, 'default', p.id, { address })).rejects.toMatchObject(BAD)
  })

  it('can be added, changed with the allowed addresses, and cleared', async () => {
    const { id } = await make()
    const update = (patch: Parameters<typeof updateProject>[3]) =>
      updateProject(env, 'default', id, patch)
    expect((await update({ address: SHOP })).address).toBe(SHOP)
    const moved = {
      address: 'https://new.example.com/x',
      allowedOrigins: ['https://new.example.com'],
    }
    expect((await update(moved)).address).toBe('https://new.example.com/x')
    await expect(update({ address: SHOP })).rejects.toMatchObject(BAD)
    expect((await update({ name: 'Renamed' })).address).toBe('https://new.example.com/x')
    expect((await update({ address: null })).address).toBeNull()
  })

  it('gives no link once its address is no longer allowed', async () => {
    const { id } = await make(SHOP)
    const p = await updateProject(env, 'default', id, { allowedOrigins: ['https://b.example.com'] })
    expect(p.address).toBe(SHOP)
    expect(linkOf(p)).toBeNull()
  })

  it('goes through the assistant tools, and only in its own space', async () => {
    const { token } = await createToken(env, 'default', 'Afni')
    const made = answerOf(
      await runTool(token, 'create_project', {
        name: 'Tool',
        allowedOrigins: ['https://p.example.com'],
        address: SHOP,
      }),
    )
    expect(made.reviewLink).toBe(`${SHOP}?review=${made.reviewCode}`)
    const changed = answerOf(
      await runTool(token, 'update_project', {
        projectId: made.id,
        address: 'https://p.example.com/b/',
      }),
    )
    expect(changed.reviewLink).toBe(`https://p.example.com/b/?review=${made.reviewCode}`)
    const { projects } = answerOf(await runTool(token, 'list_projects'))
    expect(projects.find((p: { id: string }) => p.id === made.id)).toMatchObject({
      reviewLink: changed.reviewLink,
    })
    const cleared = answerOf(
      await runTool(token, 'update_project', { projectId: made.id, address: null }),
    )
    expect(cleared.reviewLink).toBeNull()

    const other = await createToken(env, 'elsewhere', 'Bo')
    const refused = await runTool(other.token, 'update_project', {
      projectId: made.id,
      address: SHOP,
    })
    expect(answerOf(refused)).toEqual({ error: 'not_found' })
  })
})
