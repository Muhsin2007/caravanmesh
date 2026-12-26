// Counts the free model calls of one day (UTC): for each visitor and for everybody. It is a
// Durable Object, so there is one copy of the counts in the world and no two calls can
// both take the last place. An address is never stored: only its hash, made with a random
// value that is deleted together with the counts when the next day starts.

/** One home network usually has a whole IPv6 /64, so its first half is the visitor. */
export function visitorOf(address) {
  if (!address?.includes(":")) return address || "unknown";
  const [head, tail] = address.toLowerCase().split("%")[0].split("::");
  const groups = head ? head.split(":") : [];
  if (tail !== undefined) {
    const end = tail ? tail.split(":") : [];
    while (groups.length + end.length < 8) groups.push("0");
    groups.push(...end);
  }
  return groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "")).join(":");
}

async function hashOf(salt, visitor) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt} ${visitor}`));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export class Allowance {
  constructor(state, env, now = () => new Date()) {
    this.kv = state.storage.kv;
    this.env = env;
    this.now = now;
  }

  /** The random value of this day. A new day first deletes everything about the last one. */
  salt() {
    const day = this.now().toISOString().slice(0, 10);
    const today = this.kv.get("today");
    if (today?.day === day) return today.salt;
    for (const [key] of [...this.kv.list()]) this.kv.delete(key);
    const salt = crypto.randomUUID();
    this.kv.put("today", { day, salt });
    return salt;
  }

  /** Take one call. The answer is "ok", "visitor" or "everybody": whose allowance is used up. */
  async take(address) {
    const key = `visitor ${await hashOf(this.salt(), visitorOf(address))}`;
    // Nothing below waits, so no other call can come between reading a count and writing it.
    const visitor = this.kv.get(key) ?? 0;
    if (visitor >= Number(this.env.VISITOR_CALLS)) return "visitor";
    const everybody = this.kv.get("everybody") ?? 0;
    if (everybody >= Number(this.env.ALL_CALLS)) return "everybody";
    this.kv.put(key, visitor + 1);
    this.kv.put("everybody", everybody + 1);
    return "ok";
  }

  async fetch(request) {
    return new Response(await this.take(await request.text()));
  }
}
