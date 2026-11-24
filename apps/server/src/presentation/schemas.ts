import { validator } from "hono/validator";
import { z } from "zod";
import { MAX_CHAT_TITLE_LENGTH } from "../domain/chat.ts";
import { AppError } from "../domain/errors.ts";
import { EFFORTS } from "../domain/models.ts";
import { PERMISSION_MODES } from "../domain/permissions.ts";

export const chatActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("user-message"),
    message: z.object({
      id: z.string().min(1),
      parts: z.array(z.object({ type: z.literal("text"), text: z.string().min(1) })).min(1),
    }),
  }),
  z.object({
    type: z.literal("tool-approvals"),
    approvals: z
      .array(z.object({ approvalId: z.string().min(1), approved: z.boolean(), reason: z.string().optional() }))
      .min(1),
  }),
]);

export const turnRequestSchema = z
  .object({
    chatId: z.string().min(1),
    model: z.string(),
    effort: z.enum(EFFORTS),
    permissionMode: z.enum(PERMISSION_MODES),
  })
  .and(chatActionSchema)
  .transform(({ chatId, model, effort, permissionMode, ...action }) => ({ chatId, model, effort, permissionMode, action }));

export const chatUpdateSchema = z
  .strictObject({
    title: z.string().trim().min(1).max(MAX_CHAT_TITLE_LENGTH).optional(),
    archived: z.boolean().optional(),
  })
  .refine(({ title, archived }) => title !== undefined || archived !== undefined, {
    message: "Provide a title or an archived state.",
  });

export const jsonBody = <Schema extends z.ZodType>(schema: Schema) =>
  validator("json", (value): z.output<Schema> => {
    const parsed = schema.safeParse(value);
    if (!parsed.success) throw new AppError("invalid", parsed.error.issues.map((issue) => issue.message).join(" "));
    return parsed.data;
  });
