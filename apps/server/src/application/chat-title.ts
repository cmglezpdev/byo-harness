import type { UIMessage } from "ai";

export type TitleGenerator = (input: { transcript: string; abortSignal: AbortSignal }) => Promise<string>;

const MAX_CHARS = { user: 500, assistant: 200 } as const;
const MAX_TRANSCRIPT_CHARS = 4_000;

export function titleTranscript(history: readonly UIMessage[]): string {
  const lines = history.flatMap(({ role, parts }) => {
    if (role !== "user" && role !== "assistant") return [];
    const text = parts.flatMap((part) => (part.type === "text" ? [part.text] : [])).join(" ").replace(/\s+/g, " ").trim();
    if (!text) return [];
    const max = MAX_CHARS[role];
    return [`${role}: ${text.length > max ? `${text.slice(0, max)}…` : text}`];
  });

  const kept: string[] = [];
  let length = 0;
  for (const line of lines.toReversed()) {
    if (kept.length > 0 && length + line.length > MAX_TRANSCRIPT_CHARS) break;
    kept.unshift(line);
    length += line.length;
  }
  return kept.join("\n");
}
