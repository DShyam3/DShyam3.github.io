/** Recharts drawn in the same cells as `CellColumn`. */

/** The ground under a line, in cells of its ink. Put it in the chart and fill the area with `url(#id)`. */
export const cellGround = (id: string, colour: string) => (
  <defs key={id}>
    <pattern id={id} width="8" height="8" patternUnits="userSpaceOnUse">
      <rect x="2" y="2" width="4" height="4" rx="1" fill={colour} fillOpacity={0.45} />
    </pattern>
  </defs>
);

/** A bar as whole cells, one path however many there are: `<Bar shape={<CellBar />} />`. */
export function CellBar({ x = 0, y = 0, width = 0, height = 0, fill }: { x?: number; y?: number; width?: number; height?: number; fill?: string }) {
  if (!(width > 0 && height > 0)) return null;
  const [across, up] = [width, height].map(length => Math.max(1, Math.round(length / 8))) as [number, number];
  const [w, h] = [width / across, height / up];
  let d = '';
  for (let i = 0; i < across; i++) for (let j = 0; j < up; j++) d += `M${x + i * w + w / 8} ${y + j * h + h / 8}h${w * 0.75}v${h * 0.75}h${-w * 0.75}z`;
  return <path d={d} fill={fill} />;
}
