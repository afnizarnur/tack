import { z } from 'zod'
import { ReactionSummary } from './reactions'

export const Kind = z.enum(['copy', 'layout', 'visual', 'motion', 'question', 'keep'])
export type Kind = z.infer<typeof Kind>

export const Theme = z.enum(['light', 'dark'])
export type Theme = z.infer<typeof Theme>

export const Person = z.object({
  id: z.string(),
  name: z.string(),
  isAgent: z.boolean(),
  picture: z.string().nullable(),
  /** Has a checked account. */
  signedIn: z.boolean(),
  /** Typed the name, and nobody checked it. */
  guest: z.boolean(),
})
export type Person = z.infer<typeof Person>

export const Me = z.object({
  id: z.string(),
  name: z.string(),
  picture: z.string().nullable(),
  isOwner: z.boolean(),
  isBlocked: z.boolean(),
  guest: z.boolean(),
})
export type Me = z.infer<typeof Me>

export const SessionInput = z.object({
  code: z.string().min(1).max(200),
  secret: z.string().min(1).max(200),
})
export type SessionInput = z.infer<typeof SessionInput>

export const GuestInput = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .regex(/^\P{Cc}+$/u)
    .regex(/[^\p{C}\p{Z}]/u),
})
export type GuestInput = z.infer<typeof GuestInput>

const Viewport = z.object({
  width: z.number().int().min(1).max(20000),
  height: z.number().int().min(1).max(20000),
})
const Size = z.enum(['phone', 'tablet', 'desktop'])
const percent = z.number().min(0).max(100)

export const Spot = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1_000_000),
})
export type Spot = z.infer<typeof Spot>

export const Anchor = z.object({
  selector: z.string().max(2000),
  stableId: z.string().max(200).optional(),
  text: z.string().max(500),
  index: z.number().int().min(0).optional(),
  offsetX: percent,
  offsetY: percent,
  spot: Spot.optional(),
})
export type Anchor = z.infer<typeof Anchor>

export const ElementRecord = z.object({
  text: z.string().max(20000),
  values: z
    .record(
      z.string().max(60),
      z.object({ value: z.string().max(300), token: z.string().max(120).optional() }),
    )
    .refine((values) => Object.keys(values).length <= 60),
  markup: z.string().max(20000),
})
export type ElementRecord = z.infer<typeof ElementRecord>

export const Change = z.object({ property: z.string(), before: z.string(), after: z.string() })
export type Change = z.infer<typeof Change>

export const NewThreadInput = z.object({
  pageUrl: z.url({ protocol: /^https?$/ }).max(2000),
  anchor: Anchor,
  element: ElementRecord,
  viewport: Viewport,
  theme: Theme,
  userAgent: z.string().max(512),
  deployVersion: z.string().max(200).optional(),
  kind: Kind.nullish(),
  body: z.string().trim().min(1).max(5000),
})
export type NewThreadInput = z.infer<typeof NewThreadInput>

export const NewCommentInput = z.object({
  body: z.string().trim().min(1).max(5000),
})
export type NewCommentInput = z.infer<typeof NewCommentInput>

export const BlockInput = z.object({ authorId: z.string().min(1).max(100) })
export type BlockInput = z.infer<typeof BlockInput>

export const EditCommentInput = z.object({ body: z.string().trim().min(1).max(5000) })
export type EditCommentInput = z.infer<typeof EditCommentInput>

export const MoveThreadInput = z.object({
  pageUrl: z.url({ protocol: /^https?$/ }).max(2000),
  anchor: Anchor.required({ spot: true }),
  element: ElementRecord,
  viewport: Viewport,
})
export type MoveThreadInput = z.infer<typeof MoveThreadInput>

export const RefreshSpotInput = z.object({
  spot: Spot,
  was: Anchor.pick({ selector: true, offsetX: true, offsetY: true }),
})
export type RefreshSpotInput = z.infer<typeof RefreshSpotInput>

const ChangeList = z
  .array(
    z.object({
      property: z.string().max(100),
      before: z.string().max(2000),
      after: z.string().max(2000),
    }),
  )
  .max(50)

export const ResolveThreadInput = z.object({
  changes: ChangeList.optional(),
  deployVersion: z.string().max(200).optional(),
})
export type ResolveThreadInput = z.infer<typeof ResolveThreadInput>

export const SaveChangesInput = z.object({ changes: ChangeList })
export type SaveChangesInput = z.infer<typeof SaveChangesInput>

export const Thread = z.object({
  id: z.string(),
  pagePath: z.string(),
  pageUrl: z.string(),
  anchor: Anchor,
  element: ElementRecord,
  viewport: Viewport,
  size: Size,
  theme: Theme,
  deployVersion: z.string().nullable(),
  kind: Kind.nullable(),
  status: z.enum(['open', 'resolved']),
  createdBy: Person,
  createdAt: z.number(),
  resolvedBy: Person.nullable(),
  resolvedAt: z.number().nullable(),
  resolvedVersion: z.string().nullable(),
  resolvedChanges: z.array(Change).nullable(),
  commentCount: z.number(),
  lastActivityAt: z.number(),
})
export type Thread = z.infer<typeof Thread>

export const CommentPreview = z.object({
  author: Person,
  body: z.string(),
  createdAt: z.number(),
})
export type CommentPreview = z.infer<typeof CommentPreview>

export const ThreadSummary = Thread.extend({
  element: ElementRecord.omit({ markup: true }),
  firstComment: CommentPreview.nullable(),
  latestComment: CommentPreview.nullable(),
})
export type ThreadSummary = z.infer<typeof ThreadSummary>

export const Comment = z.object({
  id: z.string(),
  threadId: z.string(),
  author: Person,
  body: z.string(),
  createdAt: z.number(),
  editedAt: z.number().nullable(),
  mine: z.boolean(),
  reactions: z.array(ReactionSummary),
})
export type Comment = z.infer<typeof Comment>

export const ThreadEvent = z.object({
  id: z.string(),
  type: z.enum(['created', 'replied', 'resolved', 'reopened', 'edited', 'deleted']),
  actor: Person,
  createdAt: z.number(),
})
export type ThreadEvent = z.infer<typeof ThreadEvent>

export const ThreadDetail = Thread.extend({
  comments: z.array(Comment),
  events: z.array(ThreadEvent),
})
export type ThreadDetail = z.infer<typeof ThreadDetail>
