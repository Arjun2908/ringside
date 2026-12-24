/** Shown while a page's data loads: the shape of what is coming, not a spinner. */
export default function Loading() {
  return (
    <div className="flex flex-col gap-3.5" aria-busy="true" aria-label="Loading">
      <div className="skeleton h-9 w-40" style={{ borderRadius: 12 }} />
      <div className="skeleton h-5 w-72 max-w-full" style={{ borderRadius: 8 }} />
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-24" style={{ borderRadius: 14 }} />
        ))}
      </div>
      <div className="skeleton h-72" />
      <div className="skeleton h-56" />
    </div>
  );
}
