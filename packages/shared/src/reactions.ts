import { z } from 'zod'

export const REACTIONS = ['👍', '❤️', '😂', '🎉', '👀', '✅', '🤔', '🔥'] as const

export const ReactionEmoji = z.enum(REACTIONS)
export type ReactionEmoji = z.infer<typeof ReactionEmoji>

export const ReactionInput = z.object({
  emoji: ReactionEmoji,
  authorName: z.string().trim().min(1).max(60).optional(),
})
export type ReactionInput = z.infer<typeof ReactionInput>

export const RemoveReactionInput = z.object({ emoji: ReactionEmoji })
export type RemoveReactionInput = z.infer<typeof RemoveReactionInput>

export const ReactionSummary = z.object({
  emoji: ReactionEmoji,
  count: z.number(),
  mine: z.boolean(),
  names: z.array(z.string()),
})
export type ReactionSummary = z.infer<typeof ReactionSummary>
