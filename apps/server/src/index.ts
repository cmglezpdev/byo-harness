import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { createChatAgent } from "./application/chat-agent.ts";
import { loadConfig } from "./infrastructure/config.ts";
import { chatRoutes } from "./presentation/chat-routes.ts";

const config = loadConfig();
const agent = createChatAgent(config.model);

const app = new Hono().route("/api", chatRoutes(agent));

// Bind to loopback only: this server will run bash on your machine later.
serve({ fetch: app.fetch, port: config.port, hostname: "127.0.0.1" }, (info) => {
  console.log(`server on http://127.0.0.1:${info.port} (model: ${config.model})`);
});
