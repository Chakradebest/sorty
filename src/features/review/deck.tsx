/** The edges of the next files, so there's a pile to work through. */
export function Deck({ count }: { count: number }) {
  return (
    <div aria-hidden>
      {count > 1 && (
        <div className="absolute inset-x-6 -bottom-3 h-12 rounded-card bg-raised opacity-60 shadow-card outline outline-line" />
      )}
      {count > 0 && (
        <div className="absolute inset-x-3 -bottom-1.5 h-12 rounded-card bg-raised opacity-80 shadow-card outline outline-line" />
      )}
    </div>
  );
}
