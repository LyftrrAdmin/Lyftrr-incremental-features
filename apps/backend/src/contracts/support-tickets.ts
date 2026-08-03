import { z } from 'zod';

export const supportTicketStatusSchema = z.enum(['open', 'in_progress', 'resolved']);

export const supportTicketResponseSchema = z.object({
  id:            z.string(),
  title:         z.string(),
  description:   z.string(),
  status:        supportTicketStatusSchema,
  hasAttachment: z.boolean(),
  adminNotes:    z.string().nullable(),
  createdAt:     z.string(),
  updatedAt:     z.string(),
  resolvedAt:    z.string().nullable(),
});

export const supportTicketListResponseSchema = z.object({
  tickets:     z.array(supportTicketResponseSchema),
  total:       z.number().int().nonnegative(),
  page:        z.number().int().positive(),
  limit:       z.number().int().positive(),
  total_pages: z.number().int().nonnegative(),
});

// Admin views also see who raised the ticket.
export const adminSupportTicketResponseSchema = supportTicketResponseSchema.extend({
  raisedBy: z.object({
    id:    z.string(),
    name:  z.string(),
    email: z.string(),
  }),
});

export const adminSupportTicketListResponseSchema = z.object({
  tickets:     z.array(adminSupportTicketResponseSchema),
  total:       z.number().int().nonnegative(),
  page:        z.number().int().positive(),
  limit:       z.number().int().positive(),
  total_pages: z.number().int().nonnegative(),
});

export const attachmentUrlResponseSchema = z.object({
  url: z.string(),
});

// Multipart form fields (title/description) land in req.body as strings via multer —
// validated against this schema the same way a JSON body would be.
export const createSupportTicketRequestSchema = z
  .object({
    title:       z.string().trim().min(1).max(200),
    description: z.string().trim().min(1).max(5000),
  })
  .strict();

export const resolveSupportTicketRequestSchema = z
  .object({
    admin_notes: z.string().trim().min(1).max(2000),
  })
  .strict();

export type SupportTicketStatus = z.infer<typeof supportTicketStatusSchema>;
export type SupportTicketResponse = z.infer<typeof supportTicketResponseSchema>;
export type SupportTicketListResponse = z.infer<typeof supportTicketListResponseSchema>;
export type AdminSupportTicketResponse = z.infer<typeof adminSupportTicketResponseSchema>;
export type AdminSupportTicketListResponse = z.infer<typeof adminSupportTicketListResponseSchema>;
export type AttachmentUrlResponse = z.infer<typeof attachmentUrlResponseSchema>;
export type CreateSupportTicketRequest = z.infer<typeof createSupportTicketRequestSchema>;
export type ResolveSupportTicketRequest = z.infer<typeof resolveSupportTicketRequestSchema>;
