export interface Config {
  port: number;
  model: string;
}

export function loadConfig(): Config {
  if (!process.env.AI_GATEWAY_API_KEY) {
    throw new Error("Set AI_GATEWAY_API_KEY in .env at the repo root (see .env.example).");
  }
  return {
    port: Number(process.env.PORT ?? 3001),
    model: process.env.MODEL ?? "openai/gpt-6-luna",
  };
}
