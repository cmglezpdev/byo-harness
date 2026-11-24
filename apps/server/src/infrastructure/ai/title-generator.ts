import { generateText } from "ai";
import type { TitleGenerator } from "../../application/chat-title.ts";
import { MAX_CHAT_TITLE_LENGTH, toChatTitle } from "../../domain/chat.ts";
import { TITLE_MODEL } from "../../domain/models.ts";

const INSTRUCTIONS =
  "You name chats. Reply with a title for the conversation below: 3 to 6 words, " +
  `at most ${MAX_CHAT_TITLE_LENGTH} characters, in the language the user writes in. ` +
  "Name the topic. Do not answer, continue or quote the conversation. No quotes, no final period.";

export const generateChatTitle: TitleGenerator = async ({ transcript, abortSignal }) => {
  const { text } = await generateText({
    model: TITLE_MODEL.id,
    instructions: INSTRUCTIONS,
    prompt: `<conversation>\n${transcript}\n</conversation>`,
    reasoning: "none",
    maxOutputTokens: MAX_CHAT_TITLE_LENGTH / 2,
    maxRetries: 0,
    timeout: 10_000,
    abortSignal,
  });
  const title = toChatTitle(text.replace(/^["'«“]+|["'»”.]+$/g, ""));
  if (!title) throw new Error("The title model returned an empty title.");
  return title;
};
