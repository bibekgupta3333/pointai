export function EmptyState() {
  return (
    <div className="chat-empty">
      <div className="chat-empty__icon">
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <path d="M12 2L2 7l10 5 10-5-10-5z" />
          <path d="M2 17l10 5 10-5" />
          <path d="M2 12l10 5 10-5" />
        </svg>
      </div>
      <h2 className="chat-empty__title">Pointer</h2>
      <p className="chat-empty__hint">
        Select text and press <kbd>&#8997; Space</kbd>, or press <kbd>&#8997; R</kbd> for a region.
      </p>
    </div>
  );
}
