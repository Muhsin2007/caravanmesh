// Checks data against the part of JSON Schema that schemas/offer.schema.json uses. A
// keyword it does not know is an error, so the schema cannot promise an unchecked rule.
const NOTES = new Set(["$schema", "$defs", "title", "description"]);
const TYPES = {
  object: (value) => value !== null && typeof value === "object" && !Array.isArray(value),
  array: Array.isArray,
  string: (value) => typeof value === "string",
  number: Number.isFinite,
  integer: Number.isInteger,
};

/** @returns {string[]} One line for each problem; empty when the value fits. */
export function schemaProblems(root, value, schema = root, at = "$") {
  const inside = (child, part, where) => schemaProblems(root, part, child, where);
  const problems = [];
  const need = (ok, text) => { if (!ok) problems.push(`${at}: ${text}`); };
  const isObject = TYPES.object(value);
  const rules = {
    type: (type) => need(TYPES[type](value), `is not ${type}`),
    const: (wanted) => need(value === wanted, `is not ${wanted}`),
    enum: (list) => need(list.includes(value), `${value} is not one of ${list}`),
    pattern: (pattern) => typeof value === "string" && need(new RegExp(pattern).test(value), `${value} does not match ${pattern}`),
    minLength: (min) => typeof value === "string" && need(value.length >= min, "is too short"),
    minimum: (min) => typeof value === "number" && need(value >= min, `is under ${min}`),
    minItems: (min) => Array.isArray(value) && need(value.length >= min, `has under ${min} items`),
    maxItems: (max) => Array.isArray(value) && need(value.length <= max, `has over ${max} items`),
    items: (child) => Array.isArray(value) && value.forEach((item, index) => problems.push(...inside(child, item, `${at}[${index}]`))),
    required: (keys) => isObject && keys.forEach((key) => need(Object.hasOwn(value, key), `has no ${key}`)),
    properties: (map) => isObject && Object.entries(map).forEach(([key, child]) => {
      if (Object.hasOwn(value, key)) problems.push(...inside(child, value[key], `${at}.${key}`));
    }),
    additionalProperties: (child) => isObject && Object.keys(value)
      .filter((key) => !Object.hasOwn(schema.properties ?? {}, key))
      .forEach((key) => (child === false ? need(false, `has an extra ${key}`) : problems.push(...inside(child, value[key], `${at}.${key}`)))),
    allOf: (list) => list.forEach((child) => problems.push(...inside(child, value, at))),
    if: (test) => { if (!inside(test, value, at).length) problems.push(...inside(schema.then, value, at)); },
    then: () => {},
    $ref: (ref) => problems.push(...inside(ref.slice(2).split("/").reduce((node, key) => node[key], root), value, at)),
  };
  for (const [keyword, wanted] of Object.entries(schema)) {
    if (NOTES.has(keyword)) continue;
    if (!rules[keyword]) throw new Error(`Unknown schema keyword: ${keyword}`);
    rules[keyword](wanted);
  }
  return problems;
}
