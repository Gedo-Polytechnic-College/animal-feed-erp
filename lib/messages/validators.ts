import { z } from "zod";

/** C9: Users 1-4 may only start a root message to Main Admin alone; the
 * compose UI enforces that by never showing a recipient picker to them
 * and never setting parent_message_id, but send_message (0083) is the
 * real enforcement -- this schema only shapes the request. */
export const sendMessageSchema = z.object({
  body: z.string().trim().min(1, "A message body is required.").max(4000),
  recipient_ids: z.array(z.string().uuid()).min(1, "At least one recipient is required."),
  parent_message_id: z.string().uuid().optional().nullable(),
});

export type SendMessageFormValues = z.infer<typeof sendMessageSchema>;

export const markMessageReadSchema = z.object({
  message_id: z.string().uuid(),
});

export type MarkMessageReadFormValues = z.infer<typeof markMessageReadSchema>;
