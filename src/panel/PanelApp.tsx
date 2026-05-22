import { useDrawerHtml } from "./useDrawerHtml";

function EmptyState({ drawerPath }: { drawerPath: string }) {
  return (
    <div className="empty-state">
      <div className="empty-state__eyebrow">Pointer</div>
      <h1>Waiting for context</h1>
      <p>Select text and press <kbd>⌥ Space</kbd>, or press <kbd>⌥ R</kbd> to capture a region.</p>
      {drawerPath ? <small>Watching {drawerPath}</small> : null}
    </div>
  );
}

function ErrorState({ error }: { error: string }) {
  return (
    <div className="error-state">
      <div className="error-state__title">Panel error</div>
      <p>{error}</p>
    </div>
  );
}

export function PanelApp() {
  const { html, visible, drawerPath, error } = useDrawerHtml();
  const isVisible = visible || Boolean(error) || !html;

  return (
    <main id="content" className={isVisible ? "visible" : ""} aria-live="polite">
      {error ? <ErrorState error={error} /> : null}
      {!error && html ? <div dangerouslySetInnerHTML={{ __html: html }} /> : null}
      {!error && !html ? <EmptyState drawerPath={drawerPath} /> : null}
    </main>
  );
}
