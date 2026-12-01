// Shared text matching for every "type to find it" box (#036): the dish
// search and the Inventory ingredient search behave the same way.

// Lowercase, letters/digits only, single spaces: "Chhole!!  " -> "chhole".
export function normaliseText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9ऀ-ॿ]+/g, ' ')
    .trim();
}

// Does any of the names (main name + other names) contain the query?
// An empty query matches everything.
export function namesMatch(names: string[], query: string): boolean {
  const q = normaliseText(query);
  if (!q) return true;
  return names.some((n) => normaliseText(n).includes(q));
}

// Is the query exactly one of the names (ignoring case and punctuation)?
export function namesMatchExactly(names: string[], query: string): boolean {
  const q = normaliseText(query);
  return q !== '' && names.some((n) => normaliseText(n) === q);
}
