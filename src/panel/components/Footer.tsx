interface FooterProps {
  onReplay?: () => void;
}

export function Footer({ onReplay }: FooterProps) {
  return (
    <div className="panel-footer">
      <span className="panel-footer__left">Stored locally in ~/.pointer</span>
      {onReplay ? (
        <span className="panel-footer__right">
          <button className="panel-footer__link" onClick={onReplay} type="button">
            Replay last session
          </button>
        </span>
      ) : null}
    </div>
  );
}
