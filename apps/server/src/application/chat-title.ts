import { generateText, type UIMessage } from "ai";
import { MAX_CHAT_TITLE_LENGTH, toChatTitle } from "../domain/chat.ts";
import { TITLE_MODEL } from "../domain/models.ts";

const MAX_USER_CHARS = 500;
const MAX_ASSISTANT_CHARS = 200;
const MAX_TRANSCRIPT_CHARS = 4_000;
const MAX_OUTPUT_TOKENS = MAX_CHAT_TITLE_LENGTH / 2;
const TIMEOUT_MS = 10_000;

const INSTRUCTIONS =
  "You name chats. Reply with a title for the conversation below: 3 to 6 words, " +
  `at most ${MAX_CHAT_TITLE_LENGTH} characters, in the language the user writes in. ` +
  "Name the topic. Do not answer, continue or quote the conversation. No quotes, no final period.";

export function titleTranscript(history: readonly UIMessage[]): string {
  const lines = history.flatMap(({ role, parts }) => {
    if (role !== "user" && role !== "assistant") return [];
    const text = parts.flatMap((part) => (part.type === "text" ? [part.text] : [])).join(" ").replace(/\s+/g, " ").trim();
    if (!text) return [];
    const max = role === "user" ? MAX_USER_CHARS : MAX_ASSISTANT_CHARS;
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

export async function generateChatTitle({ transcript, abortSignal }: { transcript: string; abortSignal: AbortSignal }) {
  const { text } = await generateText({
    model: TITLE_MODEL.id,
    instructions: INSTRUCTIONS,
    // Given the chat as turns, the model replies to the last one instead of naming it.
    prompt: `<conversation>\n${transcript}\n</conversation>`,
    reasoning: "none",
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    maxRetries: 0,
    timeout: TIMEOUT_MS,
    abortSignal,
  });
  const title = toChatTitle(text.replace(/^["'«“]+|["'»”.]+$/g, ""));
  if (!title) throw new Error("The title model returned an empty title.");
  return title;
}
