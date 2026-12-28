// Keep the search terms for each member of a role together. One atom must
// satisfy all atom terms, even when the selectable target is a whole role.
export interface SearchAtom {
  readonly text: string;
  readonly name: string;
  readonly analysis?: number;
  readonly source?: number;
  readonly topology?: number;
  readonly deposited?: number;
  readonly depositedId?: string;
  readonly isotope?: number;
  readonly map?: number;
}

const fields = {
  analysis: "analysis",
  source: "source",
  topology: "topology",
  prepared: "topology",
  deposited: "deposited",
  map: "map",
  isotope: "isotope",
} as const;
type Field = (typeof fields)[keyof typeof fields] | "depositedId";

interface Match {
  readonly label?: string;
  readonly byIndex?: boolean;
  readonly byId?: boolean;
}

export const normalizeSearch = (text: string) =>
  text.normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");

/** Compile once per edit. Numeric qualifiers compare the declared axis,
 * never a number appearing somewhere in the description. IDs are opaque. */
export function inspectorSearch(query: string) {
  const tests: Array<(text: string, atom?: SearchAtom) => boolean> = [];
  const tokens = query ? query.split(" ") : [];
  const words = tokens.map(normalizeSearch);
  const qualifiers = new Set<Field>();
  const numbers = new Set<string>();
  for (let i = 0; i < words.length; i++) {
    const word = words[i]!;
    let field: Field | undefined = Object.hasOwn(fields, word)
      ? fields[word as keyof typeof fields]
      : undefined;
    let j = i + 1;
    if (field && words[j] === "atom") j++;
    if (field === "deposited" && words[j] === "id") {
      field = "depositedId";
      j++;
    } else if (field && words[j] === "index") j++;
    const value = words[j];
    if (field && value && (field === "depositedId" || /^\d+$/.test(value))) {
      const key = field;
      const expected = key === "depositedId" ? tokens[j] : value;
      tests.push((_, atom) => {
        const actual = atom?.[key];
        return actual !== undefined && String(actual) === expected;
      });
      qualifiers.add(key);
      i = j;
    } else if (/^\d+$/.test(word)) {
      const whole = new RegExp(`(?<!\\d)${word}(?!\\d)`);
      tests.push((text) => whole.test(text));
      numbers.add(word);
    } else tests.push((text) => text.includes(word));
  }

  return {
    needsChoice: !!(numbers.size || qualifiers.size),
    match(text: string, atoms?: readonly SearchAtom[]): Match | null {
      if (!query) return {};
      if (!atoms?.length) return tests.every((test) => test(text)) ? {} : null;
      const hits = atoms.filter((atom) => {
        const candidate = text + " " + atom.text;
        return tests.every((test) => test(candidate, atom));
      });
      if (hits.length !== 1) return hits.length ? {} : null;
      const atom = hits[0]!;
      // Show the fields that actually matched, in a fixed order. A number
      // qualified as a topology index cannot explain a deposited ID hit.
      const byIndex =
        qualifiers.has("deposited") || numbers.has(String(atom.deposited));
      const byId =
        qualifiers.has("depositedId") || numbers.has(String(atom.depositedId));
      if (!byIndex && !byId && atoms.length === 1) return {};
      const labels = [atom.name];
      if (byIndex) labels.push("deposited index " + atom.deposited);
      if (byId) labels.push("deposited ID " + atom.depositedId);
      return { label: labels.join(" · "), byIndex, byId };
    },
  };
}
