export function createId(prefix) {
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${random}`;
}

export function nowIso() {
  return new Date().toISOString();
}

export function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function tokenize(text) {
  const normalized = String(text || "").toLowerCase();
  const baseTokens = normalized
    .split(/[\s,./:;!?()[\]{}"'\n\r\t，。；：、]+/)
    .map((token) => token.trim())
    .filter(Boolean);

  const cjkSegments = normalized.match(/[\p{Script=Han}]{2,}/gu) || [];
  const cjkBigrams = [];
  for (const segment of cjkSegments) {
    for (let index = 0; index < segment.length - 1; index += 1) {
      cjkBigrams.push(segment.slice(index, index + 2));
    }
  }

  return [...new Set([...baseTokens, ...cjkBigrams])];
}

export function pick(object, keys) {
  const result = {};
  for (const key of keys) {
    if (object[key] !== undefined) {
      result[key] = object[key];
    }
  }
  return result;
}

export function textPresent(value) {
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  return String(value || "").trim().length > 0;
}
