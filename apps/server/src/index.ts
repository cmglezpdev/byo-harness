import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { ChatRuns } from "./application/chat-runs.ts";
import { createChatService } from "./application/chat-service.ts";
import { createChatTurns } from "./application/chat-turns.ts";
import { createChatAgent } from "./infrastructure/ai/agent.ts";
import { generateChatTitle } from "./infrastructure/ai/title-generator.ts";
import { loadConfig } from "./infrastructure/config.ts";
import { createChatRepository } from "./infrastructure/db/chat-repository.ts";
import { openDatabase } from "./infrastructure/db/client.ts";
import { chatRoutes } from "./presentation/chat-routes.ts";

const config = loadConfig();
const chats = createChatRepository(openDatabase(config.databasePath));
const runs = new ChatRuns();
const deps = { chats, runs, generateTitle: generateChatTitle };

const routes = chatRoutes({
  chats: createChatService(deps),
  turns: createChatTurns({ ...deps, agent: createChatAgent() }),
});

serve({ fetch: new Hono().route("/api", routes).fetch, port: config.port, hostname: "127.0.0.1" }, (info) => {
  console.log(`server on http://127.0.0.1:${info.port}`);
});
