/** Placeholder shown instantly while a page's data loads, so a tap never feels frozen. */
export function PageLoading() {
  return (
    <div className="page-loading" role="status" aria-live="polite" aria-label="Loading">
      <div className="sk sk-title" />
      <div className="sk sk-hero" />
      <div className="sk sk-row" />
      <div className="sk sk-row" />
      <div className="sk sk-row" />
    </div>
  );
}
