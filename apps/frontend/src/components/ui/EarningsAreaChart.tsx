// Hand-rolled SVG area chart — no charting library is installed anywhere in
// this frontend; matches the existing hand-rolled-SVG precedent already set
// by dashboardsubscriptionuser's ProgressRing/SkillRow rather than adding a
// new dependency for one chart.

export interface EarningsAreaChartPoint {
  month: string;
  totalEarnedInr: number;
}

const WIDTH = 800;
const HEIGHT = 280;
const PADDING_LEFT = 48;
const PADDING_RIGHT = 16;
const PADDING_TOP = 16;
const PADDING_BOTTOM = 32;
const LINE_COLOR = 'var(--color-dash-link-teal)';

function niceMax(max: number): number {
  if (max <= 0) return 100;
  const magnitude = 10 ** Math.floor(Math.log10(max));
  return Math.ceil(max / magnitude) * magnitude;
}

/** Smooth curve through the points via a simple Catmull-Rom-to-cubic-Bezier
 * conversion — matches the Figma export's curved (not straight-segment) line.
 * Control points are clamped to the plot's own y-range: naive Catmull-Rom
 * tangents can overshoot past the flat baseline right before a sharp rise
 * (e.g. several zero months followed by a spike), which would otherwise dip
 * the curve visibly below the 0 gridline. */
function smoothPath(points: { x: number; y: number }[], yMin: number, yMax: number): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0]!.x} ${points[0]!.y}`;

  const clampY = (y: number) => Math.min(yMax, Math.max(yMin, y));

  let path = `M ${points[0]!.x} ${points[0]!.y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[i + 2] ?? p2;

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = clampY(p1.y + (p2.y - p0.y) / 6);
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = clampY(p2.y - (p3.y - p1.y) / 6);

    path += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
  }
  return path;
}

export function EarningsAreaChart({ data }: { data: EarningsAreaChartPoint[] }) {
  const plotWidth = WIDTH - PADDING_LEFT - PADDING_RIGHT;
  const plotHeight = HEIGHT - PADDING_TOP - PADDING_BOTTOM;
  const maxValue = niceMax(Math.max(...data.map((d) => d.totalEarnedInr), 0));
  const stepX = data.length > 1 ? plotWidth / (data.length - 1) : 0;

  const points = data.map((d, i) => ({
    x: PADDING_LEFT + i * stepX,
    y: PADDING_TOP + plotHeight * (1 - d.totalEarnedInr / maxValue),
    ...d,
  }));

  const linePath = smoothPath(points, PADDING_TOP, PADDING_TOP + plotHeight);
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1]!.x} ${PADDING_TOP + plotHeight} L ${points[0]!.x} ${PADDING_TOP + plotHeight} Z`
      : '';

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(maxValue * f));

  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="h-auto w-full" role="img" aria-label="Earning snapshot over time">
      {yTicks.map((tick) => {
        const y = PADDING_TOP + plotHeight * (1 - tick / maxValue);
        return (
          <g key={tick}>
            <line
              x1={PADDING_LEFT}
              x2={WIDTH - PADDING_RIGHT}
              y1={y}
              y2={y}
              stroke="rgba(255,255,255,0.1)"
              strokeWidth={1}
              strokeDasharray="4 4"
            />
            <text x={PADDING_LEFT - 8} y={y} textAnchor="end" dominantBaseline="middle" className="fill-dash-insight-body font-outfit text-[11px]">
              {tick}
            </text>
          </g>
        );
      })}
      {points.map((p) => (
        <line
          key={`grid-${p.month}`}
          x1={p.x}
          x2={p.x}
          y1={PADDING_TOP}
          y2={PADDING_TOP + plotHeight}
          stroke="rgba(255,255,255,0.1)"
          strokeWidth={1}
          strokeDasharray="4 4"
        />
      ))}

      <defs>
        <linearGradient id="earnings-area-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={LINE_COLOR} stopOpacity={0.45} />
          <stop offset="100%" stopColor={LINE_COLOR} stopOpacity={0} />
        </linearGradient>
      </defs>

      {areaPath && <path d={areaPath} fill="url(#earnings-area-fill)" />}
      {linePath && <path d={linePath} fill="none" stroke={LINE_COLOR} strokeWidth={1.5} />}

      {points.map((p) => (
        <text key={p.month} x={p.x} y={HEIGHT - 8} textAnchor="middle" className="fill-dash-insight-body font-outfit text-[12px]">
          {p.month}
        </text>
      ))}
    </svg>
  );
}
