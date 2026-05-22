import type { SessionStatus } from "../state";

interface HeaderProps {
  provider: string | null;
  status: SessionStatus;
  onReset?: () => void;
  onMenu?: () => void;
}

export function Header({ provider, status, onReset, onMenu }: HeaderProps) {
  return (
    <div className="panel-header">
      <div className="panel-header__left">
        <span className="panel-header__glyph" />
        <span className="panel-header__title">Pointer</span>
        {provider ? <span className="panel-header__provider">via {provider}</span> : null}
      </div>
      <div className="panel-header__right">
        {onMenu ? (
          <button className="panel-header__btn" onClick={onMenu} title="Menu" type="button" aria-label="Menu">
            &#8942;
          </button>
        ) : null}
        {onReset && status !== "idle" ? (
          <button className="panel-header__btn" onClick={onReset} title="Clear" type="button" aria-label="Clear conversation">
            &times;
          </button>
        ) : null}
      </div>
    </div>
  );
}
