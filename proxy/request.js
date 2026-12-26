// Checks one chat request and writes it again from the fields the runtime uses. Nothing
// else from the visitor's browser reaches the provider: not the model, not the length of
// the answer, not a header.
export const MAX_BODY = 150_000;
export const MAX_TOKENS = 4096;
const MAX_MESSAGES = 200;
const MAX_TOOLS = 40;

/** A refusal. The runtime shows its text to the visitor as it is, so it says what to do. */
export class Refusal extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value) => typeof value === "string";
const wrong = (what) => new Refusal(400, `The free assistant could not read this request: ${what}.`);

/** The body as text. It stops reading at the limit, whatever Content-Length says. */
export async function readBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_BODY) {
      throw new Refusal(413, "This conversation is too long for the free assistant. Press New chat to start again (your trip stays), or add your own key in ⚙ AI model settings.");
    }
    chunks.push(chunk);
  }
  return new Blob(chunks).text();
}

function cleanCall(call) {
  const { id, function: target } = isObject(call) ? call : {};
  if (!isText(id) || !isText(target?.name) || !isText(target?.arguments)) throw wrong("a tool call is not complete");
  return { id, type: "function", function: { name: target.name, arguments: target.arguments } };
}

function cleanMessage(message) {
  const { role, content, tool_calls: calls, tool_call_id: callId, name } = isObject(message) ? message : {};
  if (role === "assistant" && Array.isArray(calls) && calls.length) {
    if (content != null && !isText(content)) throw wrong("a message is not text");
    return { role, content: content ?? null, tool_calls: calls.map(cleanCall) };
  }
  if (!isText(content)) throw wrong("a message is not text");
  if (role === "system" || role === "user" || role === "assistant") return { role, content };
  if (role === "tool" && isText(callId)) return { role, tool_call_id: callId, ...(isText(name) && { name }), content };
  throw wrong("a message has an unknown role");
}

function cleanTool(tool) {
  const { name, description, parameters } = isObject(tool?.function) ? tool.function : {};
  if (tool?.type !== "function" || !isText(name)) throw wrong("a tool is not a function");
  return {
    type: "function",
    function: { name, ...(isText(description) && { description }), ...(isObject(parameters) && { parameters }) },
  };
}

/** The request to send to the provider. */
export function cleanRequest(text, model) {
  let body;
  try { body = JSON.parse(text); } catch { throw wrong("it is not JSON"); }
  if (!isObject(body)) throw wrong("it is not an object");
  if (body.model !== model) {
    throw new Refusal(400, "The free assistant has one model only. To use another, add your own key in ⚙ AI model settings.");
  }
  const { messages, tools = [] } = body;
  if (!Array.isArray(messages) || !messages.length || messages.length > MAX_MESSAGES) throw wrong("the list of messages is empty or too long");
  if (!Array.isArray(tools) || tools.length > MAX_TOOLS) throw wrong("the list of tools is too long");
  return {
    model,
    messages: messages.map(cleanMessage),
    stream: true,
    max_tokens: MAX_TOKENS,
    ...(tools.length && { tools: tools.map(cleanTool), tool_choice: "auto" }),
  };
}
