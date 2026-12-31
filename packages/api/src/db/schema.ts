import type { Anchor, Change, ElementRecord } from '@tack/shared'
import { index, integer, sqliteTable, text, unique, uniqueIndex } from 'drizzle-orm/sqlite-core'

export const workspaces = sqliteTable('workspaces', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  createdAt: integer('created_at').notNull(),
  ownerEmail: text('owner_email'),
  pausedAt: integer('paused_at'),
})

export const invites = sqliteTable(
  'invites',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    codeHash: text('code_hash').notNull(),
    createdAt: integer('created_at').notNull(),
    expiresAt: integer('expires_at').notNull(),
    acceptedAt: integer('accepted_at'),
    revokedAt: integer('revoked_at'),
    workspaceId: text('workspace_id'),
    // Set on a token link: the space that gets a new token.
    forWorkspaceId: text('for_workspace_id'),
    tokenId: text('token_id'),
  },
  (t) => [uniqueIndex('invites_code').on(t.codeHash)],
)

export const projects = sqliteTable('projects', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  name: text('name').notNull(),
  key: text('key').notNull().unique(),
  reviewCode: text('review_code').notNull(),
  allowedOrigins: text('allowed_origins', { mode: 'json' }).$type<string[]>().notNull(),
  createdAt: integer('created_at').notNull(),
  // The page the review link opens. Allowed origins have no path, so they cannot say it.
  address: text('address'),
  // Works like a password for one Slack channel. Never return it, see withSetup.
  slackUrl: text('slack_url'),
  // The newest comment that Slack has, or when it was connected.
  slackSentAt: integer('slack_sent_at'),
  // Since when a comment waits to be sent. Empty when nothing does.
  slackWaitingSince: integer('slack_waiting_since'),
  slackError: text('slack_error'),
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
    picture: text('picture'),
    createdAt: integer('created_at').notNull(),
    guest: integer('guest', { mode: 'boolean' }).notNull().default(false),
  },
  (t) => [
    unique('authors_project_device').on(t.projectId, t.deviceId),
    unique('authors_project_token').on(t.projectId, t.tokenId),
    uniqueIndex('authors_user_project').on(t.userId, t.projectId),
  ],
)

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  picture: text('picture'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  // Typed a name instead of signing in. Has no email and no row in identities.
  guest: integer('guest', { mode: 'boolean' }).notNull().default(false),
})

export const identities = sqliteTable(
  'identities',
  {
    id: text('id').primaryKey(),
    provider: text('provider').notNull(),
    subject: text('subject').notNull(),
    userId: text('user_id').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [uniqueIndex('identities_provider_subject').on(t.provider, t.subject)],
)

export const members = sqliteTable(
  'members',
  {
    workspaceId: text('workspace_id').notNull(),
    userId: text('user_id').notNull(),
    role: text('role').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [uniqueIndex('members_workspace_user').on(t.workspaceId, t.userId)],
)

export const blocks = sqliteTable(
  'blocks',
  {
    workspaceId: text('workspace_id').notNull(),
    userId: text('user_id').notNull(),
    blockedBy: text('blocked_by').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [uniqueIndex('blocks_workspace_user').on(t.workspaceId, t.userId)],
)

export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    hash: text('hash').notNull(),
    userId: text('user_id').notNull(),
    projectId: text('project_id').notNull(),
    origin: text('origin').notNull(),
    createdAt: integer('created_at').notNull(),
    lastUsedAt: integer('last_used_at').notNull(),
    expiresAt: integer('expires_at').notNull(),
  },
  (t) => [uniqueIndex('sessions_hash').on(t.hash), index('sessions_expires').on(t.expiresAt)],
)

export const authRequests = sqliteTable(
  'auth_requests',
  {
    id: text('id').primaryKey(),
    stateHash: text('state_hash').notNull(),
    cookieHash: text('cookie_hash').notNull(),
    projectId: text('project_id').notNull(),
    origin: text('origin').notNull(),
    challenge: text('challenge').notNull(),
    nonce: text('nonce').notNull(),
    createdAt: integer('created_at').notNull(),
    expiresAt: integer('expires_at').notNull(),
    usedAt: integer('used_at'),
    userId: text('user_id'),
    codeHash: text('code_hash'),
    codeExpiresAt: integer('code_expires_at'),
  },
  (t) => [
    uniqueIndex('auth_requests_state').on(t.stateHash),
    uniqueIndex('auth_requests_code').on(t.codeHash),
    index('auth_requests_expires').on(t.expiresAt),
  ],
)

export const adminLinks = sqliteTable(
  'admin_links',
  {
    id: text('id').primaryKey(),
    codeHash: text('code_hash').notNull(),
    createdAt: integer('created_at').notNull(),
    expiresAt: integer('expires_at').notNull(),
    usedAt: integer('used_at'),
  },
  (t) => [uniqueIndex('admin_links_code').on(t.codeHash)],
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
