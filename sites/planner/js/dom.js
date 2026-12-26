// Small helpers for building the page. Text always becomes a text node, never markup.
const SVG = "http://www.w3.org/2000/svg";
const given = (parts) => [parts].flat().filter((part) => part !== null && part !== undefined && part !== false);

export function element(tag, content = [], props = {}, attributes = {}) {
  const node = Object.assign(document.createElement(tag), props);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...given(content));
  return node;
}

export function shape(tag, attributes = {}, content = []) {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...given(content));
  return node;
}

export function button(label, onClick, props = {}, attributes = {}) {
  const node = element("button", label, { type: "button", ...props }, attributes);
  node.addEventListener("click", onClick);
  return node;
}

/** One 24 x 24 drawing for each provider. The scene's marks use the same ones. */
export const GLYPHS = {
  airlink: "M3 13.5 21 4.5 16.5 20 12 15.5 9 19.5 8.6 14.4Z",
  staylocal: "M12 2v3M8 5h8l2 4v7l-2 3H8l-2-3V9ZM10 22h4M12 9.5v5",
  movearound: "M4 5h11c3.5 0 5 4 5 8v3H4ZM8 9h3M14 9h2M3 20h18",
  experiences: "M12 2.5 14.3 9.7 21.5 12 14.3 14.3 12 21.5 9.7 14.3 2.5 12 9.7 9.7Z",
};
export const glyph = (id) => shape("svg", { viewBox: "0 0 24 24", class: "glyph", "aria-hidden": "true" }, shape("path", { d: GLYPHS[id] }));
