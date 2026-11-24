import { isToolUIPart, type TextUIPart, type UIMessage } from "ai";
import { AppError } from "./errors.ts";

export type ApprovalAnswer = { approvalId: string; approved: boolean; reason?: string };

export type ChatAction =
  | { type: "user-message"; message: { id: string; parts: Pick<TextUIPart, "type" | "text">[] } }
  | { type: "tool-approvals"; approvals: ApprovalAnswer[] };

export type ChatTurn = { messages: UIMessage[]; changed: UIMessage };

export function pendingApprovalIds(messages: UIMessage[]): string[] {
  const last = messages.at(-1);
  if (last?.role !== "assistant") return [];
  return last.parts.flatMap((part) =>
    isToolUIPart(part) && part.state === "approval-requested" ? [part.approval.id] : [],
  );
}

export function applyChatAction(history: UIMessage[], action: ChatAction): ChatTurn {
  return action.type === "user-message"
    ? appendUserMessage(history, action.message)
    : answerApprovals(history, action.approvals);
}

function appendUserMessage(history: UIMessage[], { id, parts }: Extract<ChatAction, { type: "user-message" }>["message"]): ChatTurn {
  if (pendingApprovalIds(history).length > 0) {
    throw new AppError("conflict", "Answer the pending tool approvals before sending a message.");
  }
  if (history.some((message) => message.id === id)) {
    throw new AppError("conflict", `Message ${id} already exists in this chat.`);
  }
  const message: UIMessage = { id, role: "user", parts };
  return { messages: [...history, message], changed: message };
}

function answerApprovals(history: UIMessage[], approvals: ApprovalAnswer[]): ChatTurn {
  const pending = pendingApprovalIds(history);
  if (pending.length === 0) throw new AppError("conflict", "No tool approvals are pending in this chat.");

  const answers = new Map(approvals.map((answer) => [answer.approvalId, answer]));
  if (answers.size !== approvals.length) throw new AppError("invalid", "An approval was answered more than once.");

  const unknown = [...answers.keys()].filter((id) => !pending.includes(id));
  if (unknown.length > 0) throw new AppError("conflict", `Not waiting for approval: ${unknown.join(", ")}.`);

  const missing = pending.filter((id) => !answers.has(id));
  if (missing.length > 0) throw new AppError("invalid", `Answer every pending approval; missing ${missing.join(", ")}.`);

  const last = history.at(-1)!;
  const answered: UIMessage = {
    ...last,
    parts: last.parts.map((part) => {
      if (!isToolUIPart(part) || part.state !== "approval-requested") return part;
      const { approved, reason } = answers.get(part.approval.id)!;
      return { ...part, state: "approval-responded", approval: { ...part.approval, approved, reason } };
    }),
  };
  return { messages: [...history.slice(0, -1), answered], changed: answered };
}
