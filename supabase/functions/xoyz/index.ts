import { makeHandler } from "./handler.js";

const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");

Deno.serve(makeHandler({
  url: Deno.env.get("SUPABASE_URL"),
  secret: keys.default ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
  keyUrl: "https://xoyz.6njggf4hmn.workers.dev/api/key",
}));
