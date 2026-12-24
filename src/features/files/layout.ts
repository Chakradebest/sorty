/** A stretch of rows under one header. */
export interface Section {
  readonly key: string;
  readonly kind: 'folder' | 'file';
  /** Null for rows without a header above them. */
  readonly label: string | null;
  readonly count: number;
  /** Undefined while folders are still being measured. */
  readonly bytes: number | undefined;
}

export type Row =
  | { readonly kind: 'header'; readonly section: Section }
  /** `index` counts within all folders or all files. */
  | { readonly kind: 'folder' | 'file'; readonly index: number };

export interface Layout {
  readonly count: number;
  readonly at: (row: number) => Row | undefined;
}

/**
 * Works out what each row of a grouped list shows, without an entry per row: lists
 * can have hundreds of thousands. Closed sections keep only their header.
 */
export function layOut(sections: readonly Section[], closed: ReadonlySet<string>): Layout {
  let count = 0;
  const next = { folder: 0, file: 0 };
  const parts = sections.map((section) => {
    const part = { section, start: count, first: next[section.kind] };
    const isClosed = section.label !== null && closed.has(section.key);
    count += (section.label === null ? 0 : 1) + (isClosed ? 0 : section.count);
    next[section.kind] += section.count;
    return part;
  });
  return {
    count,
    at: (row) => {
      if (row < 0 || row >= count) return undefined;
      let [low, high] = [0, parts.length - 1];
      while (low < high) {
        const middle = Math.ceil((low + high) / 2);
        if ((parts[middle]?.start ?? 0) <= row) low = middle;
        else high = middle - 1;
      }
      const part = parts[low];
      if (!part) return undefined;
      const { section, start, first } = part;
      const inside = row - start - (section.label === null ? 0 : 1);
      if (inside < 0) return { kind: 'header', section };
      return { kind: section.kind, index: first + inside };
    },
  };
}
