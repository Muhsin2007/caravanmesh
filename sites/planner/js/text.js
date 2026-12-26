// The page's own words, from i18n/en.json. A new language is a new file there.
const words = await (await fetch(new URL("../i18n/en.json", import.meta.url))).json();

/** The text for a key, with {name} replaced from `values`. A missing key or value is a mistake in the code. */
export function t(key, values = {}) {
  const text = key.split(".").reduce((part, name) => part?.[name], words);
  if (typeof text !== "string") throw new Error(`No text for "${key}" in i18n/en.json.`);
  return text.replace(/\{(\w+)\}/g, (_, name) => {
    if (values[name] === undefined) throw new Error(`The text "${key}" needs a value for {${name}}.`);
    return String(values[name]);
  });
}

/** The text for a number: the key has "one" and "other". */
export const plural = (key, count, values = {}) => t(`${key}.${count === 1 ? "one" : "other"}`, { count, ...values });

/** Fill the markup. index.html carries the same English words, so it also reads well without scripts. */
export function fillMarkup(root = document) {
  for (const node of root.querySelectorAll("[data-text]")) node.textContent = t(node.dataset.text);
}
