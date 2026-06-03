export type LineChartSeriesInput = {
  key: string;
  label: string;
  color: string;
  fill?: string;
  /** One value per x-axis point; use `null` to break the line. */
  values: Array<number | null>;
};

export type BuildLineChartSvgOptions = {
  width?: number;
  height?: number;
  padL?: number;
  padR?: number;
  padT?: number;
  padB?: number;
  /** X-axis labels (one per point). */
  xLabels: string[];
  series: LineChartSeriesInput[];
  yMax?: number;
  yTickSuffix?: string;
  title?: string;
};

const DEFAULT_W = 720;
const DEFAULT_H = 220;

export function buildLineChartSvg(options: BuildLineChartSvgOptions): string {
  const W = options.width ?? DEFAULT_W;
  const H = options.height ?? DEFAULT_H;
  const PAD_L = options.padL ?? 44;
  const PAD_R = options.padR ?? 32;
  const PAD_T = options.padT ?? 16;
  const PAD_B = options.padB ?? 40;
  const { xLabels, series } = options;

  if (xLabels.length === 0 || series.length === 0) {
    return `<p class="muted">No trend data in range.</p>`;
  }

  const innerW = W - PAD_L - PAD_R;
  const innerH = H - PAD_T - PAD_B;
  const n = xLabels.length;

  let maxY = 1;
  if (options.yMax != null) {
    maxY = options.yMax;
  } else {
    for (const s of series) {
      for (const v of s.values) {
        if (v != null) maxY = Math.max(maxY, v);
      }
    }
  }
  const maxTick = niceCeil(maxY);
  const suffix = options.yTickSuffix ?? "";

  const xAt = (i: number) =>
    PAD_L + (n <= 1 ? innerW / 2 : (i / (n - 1)) * innerW);
  const yAt = (v: number) => PAD_T + innerH - (v / maxTick) * innerH;

  const yTicks = pickYTicks(maxTick);
  const xLabelIndices = pickXLabelIndices(n);

  const gridLines = yTicks
    .map((t) => {
      const y = yAt(t);
      return `<line x1="${PAD_L}" y1="${y}" x2="${PAD_L + innerW}" y2="${y}" stroke="#d1d5db" stroke-width="1" />`;
    })
    .join("");

  const yLabels = yTicks
    .map((t) => {
      const y = yAt(t);
      return `<text x="${PAD_L - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="#6b7280">${t}${suffix}</text>`;
    })
    .join("");

  const xAxisLabels = xLabelIndices
    .map((i) => {
      const anchor = i === 0 ? "start" : i === n - 1 ? "end" : "middle";
      const x =
        i === 0 ? PAD_L : i === n - 1 ? PAD_L + innerW : xAt(i);
      return `<text x="${x}" y="${H - 8}" text-anchor="${anchor}" font-size="10" fill="#6b7280">${escapeSvgText(xLabels[i] ?? "")}</text>`;
    })
    .join("");

  const seriesSvg = series
    .map((s) => {
      const segments = splitNullablePolyline(s.values, xAt, yAt);
      const areas = segments
        .map((seg) => areaUnderPoints(seg, PAD_T + innerH))
        .join("");
      const lines = segments
        .map(
          (seg) =>
            `<polyline fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${seg.map((p) => `${p.x},${p.y}`).join(" ")}" />`,
        )
        .join("");
      const dots = s.values
        .map((v, i) => {
          if (v == null) return "";
          return `<circle cx="${xAt(i)}" cy="${yAt(v)}" r="3" fill="#fff" stroke="${s.color}" stroke-width="1.5"><title>${escapeSvgText(xLabels[i] ?? "")}: ${v}${suffix}</title></circle>`;
        })
        .join("");
      return `${areas ? `<path d="${areas}" fill="${s.fill ?? s.color}" fill-opacity="0.12" stroke="none" />` : ""}${lines}${dots}`;
    })
    .join("");

  const legend = series
    .map(
      (s) =>
        `<span class="legend-item"><span class="legend-swatch" style="background-color:${s.color}"></span><span class="legend-label">${escapeSvgText(s.label)}</span></span>`,
    )
    .join("");

  const title = options.title
    ? `<text x="${PAD_L}" y="12" font-size="11" fill="#374151" font-weight="600">${escapeSvgText(options.title)}</text>`
    : "";

  return `<figure class="line-chart print-colors">
  <svg viewBox="0 0 ${W} ${H}" role="img" aria-hidden="true" class="print-colors">
    ${title}
    ${gridLines}
    ${yLabels}
    ${seriesSvg}
    <line x1="${PAD_L}" y1="${PAD_T + innerH}" x2="${PAD_L + innerW}" y2="${PAD_T + innerH}" stroke="#9ca3af" stroke-width="1" />
    ${xAxisLabels}
  </svg>
  <div class="chart-legend">${legend}</div>
</figure>`;
}

function escapeSvgText(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function niceCeil(n: number): number {
  if (n <= 1) return 1;
  const exp = Math.floor(Math.log10(n));
  const f = n / 10 ** exp;
  let nf = 10;
  if (f <= 1) nf = 1;
  else if (f <= 2) nf = 2;
  else if (f <= 5) nf = 5;
  else nf = 10;
  return nf * 10 ** exp;
}

function pickYTicks(max: number): number[] {
  const step = max <= 5 ? 1 : Math.max(1, Math.round(max / 4));
  const ticks: number[] = [];
  for (let v = 0; v <= max; v += step) ticks.push(v);
  if (ticks.length === 0 || ticks[ticks.length - 1] !== max) ticks.push(max);
  return ticks;
}

function pickXLabelIndices(n: number): number[] {
  if (n <= 8) return [...Array(n).keys()];
  const out = new Set<number>();
  out.add(0);
  out.add(n - 1);
  const step = Math.ceil(n / 6);
  for (let i = 0; i < n; i += step) out.add(i);
  out.add(n - 1);
  return [...out].sort((a, b) => a - b);
}

function splitNullablePolyline(
  values: Array<number | null>,
  xAt: (i: number) => number,
  yAt: (v: number) => number,
): Array<Array<{ x: number; y: number }>> {
  const segments: Array<Array<{ x: number; y: number }>> = [];
  let current: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < values.length; i += 1) {
    const v = values[i];
    if (v == null) {
      if (current.length > 0) segments.push(current);
      current = [];
      continue;
    }
    current.push({ x: xAt(i), y: yAt(v) });
  }
  if (current.length > 0) segments.push(current);
  return segments;
}

function areaUnderPoints(
  pts: Array<{ x: number; y: number }>,
  floorY: number,
): string {
  if (pts.length === 0) return "";
  const first = pts[0];
  const last = pts[pts.length - 1];
  const line = pts.map((p) => `L ${p.x},${p.y}`).join(" ");
  return `M ${first.x},${floorY} ${line} L ${last.x},${floorY} Z`;
}
