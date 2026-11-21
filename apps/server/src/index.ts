import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { createChatAgent } from "./application/chat-agent.ts";
import { generateChatTitle } from "./application/chat-title.ts";
import { loadConfig } from "./infrastructure/config.ts";
import { openDatabase } from "./infrastructure/db/client.ts";
import { createChatRepository } from "./infrastructure/db/chat-repository.ts";
import { chatRoutes } from "./presentation/chat-routes.ts";
import { ChatRuns } from "./application/chat-runs.ts";

const config = loadConfig();
const agent = createChatAgent();
const chats = createChatRepository(openDatabase(config.databasePath));

const app = new Hono().route("/api", chatRoutes(agent, chats, generateChatTitle, new ChatRuns()));

// Bind to loopback only: this server will run bash on your machine later.
serve({ fetch: app.fetch, port: config.port, hostname: "127.0.0.1" }, (info) => {
  console.log(`server on http://127.0.0.1:${info.port}`);
});
