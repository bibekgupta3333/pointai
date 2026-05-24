import { useCursorPosition } from "../hooks/useCursorPosition";

interface CursorHaloProps {
  visible: boolean;
}

export function CursorHalo({ visible }: CursorHaloProps) {
  const { pos, positions } = useCursorPosition();

  if (!visible) return null;

  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (prefersReduced) {
    return (
      <div
        className="cursor-halo cursor-halo--reduced"
        style={{
          left: pos.x - 3,
          top: pos.y - 3,
        }}
      />
    );
  }

  return (
    <div className="cursor-halo-container" data-testid="cursor-halo">
      {/* Comet trail */}
      {positions.map((p, i) => (
        <div
          key={i}
          className="cursor-halo__trail"
          style={{
            left: p.x - 2,
            top: p.y - 2,
            width: 4,
            height: 4,
            opacity: (i / positions.length) * 0.4,
          }}
        />
      ))}
      {/* Outer ring */}
      <div className="cursor-halo__ring cursor-halo__ring--outer" style={{ left: pos.x - 24, top: pos.y - 24 }} />
      {/* Middle ring */}
      <div className="cursor-halo__ring cursor-halo__ring--middle" style={{ left: pos.x - 16, top: pos.y - 16 }} />
      {/* Inner ring */}
      <div className="cursor-halo__ring cursor-halo__ring--inner" style={{ left: pos.x - 8, top: pos.y - 8 }} />
    </div>
  );
}
