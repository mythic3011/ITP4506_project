export function walk(node, visit) {
  if (!node || typeof node.type !== "string") return;
  visit(node);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) {
      for (const item of value) walk(item, visit);
    } else {
      walk(value, visit);
    }
  }
}

export function sliceFunction(source, name) {
  const token = `function ${name}`;
  const start = source.indexOf(token);
  if (start < 0) throw new Error(`missing function ${name}`);
  const open = source.indexOf("{", start);
  if (open < 0) throw new Error(`missing body for ${name}`);
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`unclosed function ${name}`);
}

export function keyLike(sample, pattern) {
  const keys = Object.keys(sample);
  const hits = keys.filter((key) => pattern.test(key));
  if (hits.length !== 1) {
    throw new Error(
      `expected one key matching ${pattern}, found ${hits.join(", ") || "none"} in ${keys.join(", ")}`,
    );
  }
  return hits[0];
}
