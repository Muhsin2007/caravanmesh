// Pays for visitors' model calls, as "Paying for visitors' model calls" in the official
// skill describes. It adds the provider key, which is a secret of this Worker, and passes
// the provider's reply back unchanged. It keeps no messages and writes none to the log.
import config from "../config/sites.json" with { type: "json" };
import { Allowance } from "./allowance.js";
import { demoReply } from "./demo.js";
import { Refusal, cleanRequest, readBody } from "./request.js";

export { Allowance };

const PATH = "/v1/chat/completions";
// The runtime stops a message after 90 seconds, so nobody reads a later answer.
const TIMEOUT_MS = 90_000;
const OWN_KEY = "To keep going, add your own key in ⚙ AI model settings.";
const USED_UP = {
  visitor: `You've used today's free messages. They start again at midnight UTC. ${OWN_KEY}`,
  everybody: `Today's free messages on this site are used up. They start again at midnight UTC. ${OWN_KEY}`,
};
// Answers with which a provider says that the key or its account cannot pay for a call.
const CANNOT_PAY = [401, 402, 403];
const NOT_NOW = `The free assistant isn't available right now. ${OWN_KEY}`;

const addresses = (env) => Object.values(config.sites)
  .map((site) => (env.ADDRESSES === "local" ? site.local : site.production));

function crossOrigin(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
  };
}

async function takeCall(request, env) {
  const counter = env.ALLOWANCE.get(env.ALLOWANCE.idFromName("all"));
  const reply = await counter.fetch("https://allowance/", {
    method: "POST",
    body: request.headers.get("CF-Connecting-IP") ?? "",
  });
  const answer = await reply.text();
  if (answer in USED_UP) throw new Refusal(429, USED_UP[answer]);
  if (!reply.ok || answer !== "ok") throw new Error("The counter did not answer.");
}

async function askProvider(request, env, body) {
  const demo = env.DEMO_REPLIES === "on";
  if (demo && !env.PROVIDER_KEY) return demoReply(body);
  const reply = await fetch(env.PROVIDER_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.PROVIDER_KEY}` },
    body: JSON.stringify(body),
    redirect: "manual",
    signal: AbortSignal.any([request.signal, AbortSignal.timeout(TIMEOUT_MS)]),
  });
  if (reply.ok && reply.headers.get("Content-Type")?.startsWith("text/event-stream")) return reply;
  // The provider's own words can name the account, so the visitor does not get them.
  await reply.body?.cancel();
  console.log(JSON.stringify({ provider_status: reply.status }));
  if (demo && CANNOT_PAY.includes(reply.status)) return demoReply(body);
  // 402 is a used-up budget on the key, which no new day brings back. A 429 is the provider's own limit.
  if (reply.status === 402) throw new Refusal(429, `The free messages on this site are used up. ${OWN_KEY}`);
  if (reply.status === 429) throw new Refusal(429, `The free assistant is busy. Try again in a minute. ${OWN_KEY}`);
  throw new Refusal(503, NOT_NOW);
}

async function answer(request, env) {
  if (request.method !== "POST") throw new Refusal(405, "Only POST is supported here.");
  if (!request.headers.get("Content-Type")?.startsWith("application/json")) throw new Refusal(415, "Only JSON is supported here.");
  if (!env.PROVIDER_KEY && env.DEMO_REPLIES !== "on") throw new Refusal(503, NOT_NOW);
  const body = cleanRequest(await readBody(request), env.MODEL);
  await takeCall(request, env);
  return askProvider(request, env, body);
}

export default {
  async fetch(request, env) {
    const text = (status, message, headers = {}) => new Response(message, {
      status,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", Vary: "Origin", ...headers },
    });
    if (new URL(request.url).pathname !== PATH) return text(404, "Not found.");
    const origin = request.headers.get("Origin");
    if (!addresses(env).includes(origin)) return text(403, "This address answers the CaravanMesh sites only.");
    const headers = crossOrigin(origin);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...headers, Vary: "Origin" } });
    try {
      const reply = await answer(request, env);
      return new Response(reply.body, {
        headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store", Vary: "Origin", ...headers },
      });
    } catch (error) {
      if (error instanceof Refusal) return text(error.status, error.message, headers);
      console.log(JSON.stringify({ failed: error.name }));
      return text(503, NOT_NOW, headers);
    }
  },
};
