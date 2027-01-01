import { z } from "zod";

export const ticketCreationInputSchema = z.strictObject({
  tenantId: z.string().uuid("A valid tenant identifier is required."),
  subject: z
    .string()
    .trim()
    .min(3, "Subject must be at least 3 characters.")
    .max(200, "Subject must be 200 characters or fewer."),
  body: z
    .string()
    .trim()
    .min(10, "Please provide at least 10 characters of detail.")
    .max(5000, "Details must be 5,000 characters or fewer."),
});

export const publicTicketIdempotencyKeySchema = z.string().trim().min(1).max(255);
const ticketStatusSchema = z.enum(["new", "in_progress", "resolved"]);
const ticketCategorySchema = z.enum([
  "billing",
  "bug",
  "feature_request",
  "other",
]);
const ticketPrioritySchema = z.enum(["low", "normal", "high", "urgent"]);

export const ticketDashboardQuerySchema = z.object({
  status: ticketStatusSchema.optional(),
  category: z.union([ticketCategorySchema, z.literal("uncategorized")]).optional(),
  priority: ticketPrioritySchema.optional(),
  search: z.string().trim().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(25),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
});

export const ticketMutationSchema = z
  .object({
    status: ticketStatusSchema.optional(),
    categoryOverride: ticketCategorySchema.nullable().optional(),
    priorityOverride: ticketPrioritySchema.nullable().optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.status !== undefined ||
      value.categoryOverride !== undefined ||
      value.priorityOverride !== undefined,
    "At least one ticket field must be provided.",
  );

export const ticketReplyInputSchema = z.strictObject({
  tenantId: z.string().uuid(),
  body: z.string().trim().min(1).max(10_000),
  action: z.enum(["save", "send"]),
});

export const ticketReplyRetrySchema = z.strictObject({
  tenantId: z.string().uuid(),
  action: z.literal("retry"),
  replyId: z.string().uuid(),
});

export const submitTicketInputSchema = ticketCreationInputSchema;
export const ticketSubmissionSchema = ticketCreationInputSchema;
export const ticketIntakeSchema = ticketCreationInputSchema;

export type TicketCreationInput = z.infer<typeof ticketCreationInputSchema>;
export type SubmitTicketInput = TicketCreationInput;
