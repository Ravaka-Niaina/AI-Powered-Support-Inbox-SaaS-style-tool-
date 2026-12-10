import { z } from "zod";

export const publicTicketInputSchema = z.object({
  tenantId: z.string().uuid("A valid tenant identifier is required."),
  customerName: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters.")
    .max(100, "Name must be 100 characters or fewer."),
  customerEmail: z
    .string()
    .trim()
    .email("Enter a valid email address.")
    .max(254, "Email must be 254 characters or fewer."),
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
export const submitTicketInputSchema = publicTicketInputSchema;
export const ticketSubmissionSchema = publicTicketInputSchema;
export const ticketIntakeSchema = publicTicketInputSchema;

export type PublicTicketInput = z.infer<typeof publicTicketInputSchema>;
export type SubmitTicketInput = PublicTicketInput;
