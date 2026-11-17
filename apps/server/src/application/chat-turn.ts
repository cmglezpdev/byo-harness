import { isToolUIPart, type UIMessage } from "ai";
import { z } from "zod";

// What the client may change in a chat. It never sends the history: the server loads it and applies
// one of these. Anything else in a message (roles, tool inputs, assistant text) is the server's to write.
export const chatActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("user-message"),
    message: z.object({
      id: z.string().min(1),
      // Text only for now. z.object strips any other field the client adds to a part.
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
export type ChatAction = z.infer<typeof chatActionSchema>;

export type ChatTurn =
  | {
      ok: true;
      /** The history to run the agent on. */
      messages: UIMessage[];
      /** The new or updated message: save it before streaming. */
      changed: UIMessage;
    }
  | { ok: false; status: 400 | 409; error: string };

/** A chat's title: the start of its first message, on one line. */
export function chatTitle(parts: { text: string }[]): string {
  const text = parts.map((part) => part.text).join(" ").replace(/\s+/g, " ").trim();
  return text.length > 60 ? `${text.slice(0, 59).trimEnd()}…` : text;
}

/** Approval ids waiting for an answer. Only the last message can have any: the agent stops there. */
export function pendingApprovalIds(messages: UIMessage[]): string[] {
  const last = messages.at(-1);
  if (last?.role !== "assistant") return [];
  return last.parts.flatMap((part) =>
    isToolUIPart(part) && part.state === "approval-requested" ? [part.approval.id] : [],
  );
}

/** Applies the client's action to the stored history, or says why it can't. */
export function applyChatAction(history: UIMessage[], action: ChatAction): ChatTurn {
  const pending = pendingApprovalIds(history);

  if (action.type === "user-message") {
    // Rejected rather than auto-denied: the UI blocks typing until the approvals are answered.
    if (pending.length > 0) {
      return { ok: false, status: 409, error: "Answer the pending tool approvals before sending a message." };
    }
    if (history.some((message) => message.id === action.message.id)) {
      return { ok: false, status: 409, error: `Message ${action.message.id} already exists in this chat.` };
    }
    const message: UIMessage = { id: action.message.id, role: "user", parts: action.message.parts };
    return { ok: true, messages: [...history, message], changed: message };
  }

  if (pending.length === 0) {
    return { ok: false, status: 409, error: "No tool approvals are pending in this chat." };
  }
  const answers = new Map(action.approvals.map((answer) => [answer.approvalId, answer]));
  if (answers.size !== action.approvals.length) {
    return { ok: false, status: 400, error: "An approval was answered more than once." };
  }
  const unknown = [...answers.keys()].filter((id) => !pending.includes(id));
  if (unknown.length > 0) {
    return { ok: false, status: 409, error: `Not waiting for approval: ${unknown.join(", ")}.` };
  }
  const missing = pending.filter((id) => !answers.has(id));
  if (missing.length > 0) {
    return { ok: false, status: 400, error: `Answer every pending approval; missing ${missing.join(", ")}.` };
  }

  const last = history.at(-1)!;
  const answered: UIMessage = {
    ...last,
    parts: last.parts.map((part) => {
      if (!isToolUIPart(part) || part.state !== "approval-requested") return part;
      const { approved, reason } = answers.get(part.approval.id)!;
      return { ...part, state: "approval-responded", approval: { ...part.approval, approved, reason } };
    }),
  };
  return { ok: true, messages: [...history.slice(0, -1), answered], changed: answered };
}
