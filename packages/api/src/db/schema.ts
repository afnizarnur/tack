import type { Anchor, Change, ElementRecord } from '@stet/shared'
import { index, integer, sqliteTable, text, unique } from 'drizzle-orm/sqlite-core'

export const workspaces = sqliteTable('workspaces', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  createdAt: integer('created_at').notNull(),
})

export const projects = sqliteTable('projects', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  name: text('name').notNull(),
  key: text('key').notNull().unique(),
  reviewCode: text('review_code').notNull(),
  allowedOrigins: text('allowed_origins', { mode: 'json' }).$type<string[]>().notNull(),
  createdAt: integer('created_at').notNull(),
})

export const tokens = sqliteTable('tokens', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  ownerName: text('owner_name').notNull(),
  hash: text('hash').notNull().unique(),
  createdAt: integer('created_at').notNull(),
  revokedAt: integer('revoked_at'),
})

export const authors = sqliteTable(
  'authors',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id').notNull(),
    name: text('name').notNull(),
    deviceId: text('device_id'),
    tokenId: text('token_id'),
    userId: text('user_id'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [
    unique('authors_project_device').on(t.projectId, t.deviceId),
    unique('authors_project_token').on(t.projectId, t.tokenId),
  ],
)

export const threads = sqliteTable(
  'threads',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id').notNull(),
    pagePath: text('page_path').notNull(),
    pageUrl: text('page_url').notNull(),
    anchor: text('anchor', { mode: 'json' }).$type<Anchor>().notNull(),
    element: text('element', { mode: 'json' }).$type<ElementRecord>().notNull(),
    viewportWidth: integer('viewport_width').notNull(),
    viewportHeight: integer('viewport_height').notNull(),
    theme: text('theme').notNull(),
    userAgent: text('user_agent').notNull(),
    deployVersion: text('deploy_version'),
    kind: text('kind'),
    status: text('status').notNull(),
    createdBy: text('created_by').notNull(),
    createdAt: integer('created_at').notNull(),
    lastActivityAt: integer('last_activity_at').notNull(),
    resolvedBy: text('resolved_by'),
    resolvedAt: integer('resolved_at'),
    resolvedVersion: text('resolved_version'),
    resolvedChanges: text('resolved_changes', { mode: 'json' }).$type<Change[]>(),
    deletedAt: integer('deleted_at'),
  },
  (t) => [index('threads_project_status_page').on(t.projectId, t.status, t.pagePath)],
)

export const comments = sqliteTable(
  'comments',
  {
    id: text('id').primaryKey(),
    threadId: text('thread_id').notNull(),
    authorId: text('author_id').notNull(),
    body: text('body').notNull(),
    createdAt: integer('created_at').notNull(),
    editedAt: integer('edited_at'),
    deletedAt: integer('deleted_at'),
  },
  (t) => [index('comments_thread').on(t.threadId)],
)

export const events = sqliteTable(
  'events',
  {
    id: text('id').primaryKey(),
    threadId: text('thread_id').notNull(),
    actorId: text('actor_id').notNull(),
    type: text('type').notNull(),
    meta: text('meta', { mode: 'json' }).$type<Record<string, unknown>>(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('events_thread').on(t.threadId)],
)

export const reactions = sqliteTable(
  'reactions',
  {
    id: text('id').primaryKey(),
    commentId: text('comment_id').notNull(),
    authorId: text('author_id').notNull(),
    emoji: text('emoji').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [
    unique('reactions_comment_author_emoji').on(t.commentId, t.authorId, t.emoji),
    index('reactions_comment').on(t.commentId),
  ],
)
