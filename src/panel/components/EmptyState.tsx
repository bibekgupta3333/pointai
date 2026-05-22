interface EmptyStateProps {
  drawerPath?: string;
}

export function EmptyState({ drawerPath }: EmptyStateProps) {
  return (
    <div className="empty-state">
      <div className="empty-state__eyebrow">Pointer</div>
      <h1>Waiting for context</h1>
      <p>
        Select text and press <kbd>&#8997; Space</kbd>, or press <kbd>&#8997; R</kbd> to capture a region.
      </p>
      {drawerPath ? <small>Watching {drawerPath}</small> : null}
    </div>
  );
}
