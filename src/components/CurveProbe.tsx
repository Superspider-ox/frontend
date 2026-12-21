export function CurveProbe({ active, x, y, left, right, top, bottom, labels }: {
  active: boolean; x: number; y: number; left: number; right: number; top: number; bottom: number; labels: [string, string];
}) {
  const width = (right - left) * .47;
  const height = width * .36;
  const gap = width * .06;
  const boxX = x + width + gap <= right ? x + gap : x - width - gap;
  const boxY = Math.max(top, Math.min(y - height / 2, bottom - height));
  return (
    <g className={active ? "pearl-probe-layer is-visible" : "pearl-probe-layer"} aria-hidden="true">
      <path className="pearl-probe-line" d={"M" + left + " " + y + "H" + right + " M" + x + " " + top + "V" + bottom} />
      <circle className="pearl-probe-halo" cx={x} cy={y} r={9} />
      <circle className="pearl-probe-dot" cx={x} cy={y} r={4} />
      <rect className="pearl-probe-box" x={boxX} y={boxY} width={width} height={height} rx={7} />
      {labels.map((label, index) => <text className="pearl-probe-value" key={index} x={boxX + gap} y={boxY + height * (.40 + index * .37)}>{label}</text>)}
    </g>
  );
}
