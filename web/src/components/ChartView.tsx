import { useLayoutEffect, useMemo, useState } from "react";

type Series = { label: string; data: number[] };
type ChartData = { type: "line" | "bar"; labels: string[]; datasets: Series[] };

const maxRows = 200;
const maxSeries = 8;
const palette = ["var(--chart-teal)", "#568bdf", "#cf6b47", "#a279dc", "#788f2c", "#bd669a", "#b08232", "#638ea4"];
const numeric = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const formatter = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 5 });
const axisLabel = (label: string) => label.length > 24 ? `${label.slice(0, 23)}…` : label;
const formatValue = (value: number) => Math.abs(value) >= 1e8 || (value !== 0 && Math.abs(value) < 0.001)
  ? value.toExponential(2) : formatter.format(value);
const validLabel = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0 && value.length <= 200;
const validNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

function readCSV(source: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let closed = false;

  for (let index = 0; index <= source.length; index++) {
    const char = source[index];
    if (quoted) {
      if (char === undefined) throw new Error("A CSV quote is missing its closing quote.");
      if (char !== '"') cell += char;
      else if (source[index + 1] === '"') {
        cell += '"';
        index++;
      } else {
        quoted = false;
        closed = true;
      }
      continue;
    }
    if (char === undefined || char === "," || char === "\r" || char === "\n") {
      row.push(cell.trim());
      if (row.length > maxSeries + 1) throw new Error("Use up to eight numeric series.");
      cell = "";
      closed = false;
      if (char === ",") continue;
      if (row.length > 1 || row[0] !== "") rows.push(row);
      if (rows.length > maxRows + 1) throw new Error("Use up to 200 categories.");
      row = [];
      if (char === "\r" && source[index + 1] === "\n") index++;
      continue;
    }
    if (char === '"' && cell === "" && !closed) quoted = true;
    else if (char === '"' || closed) throw new Error("Use double quotes around CSV fields containing commas or quotes.");
    else cell += char;
  }
  return rows;
}

function parseChart(input: string): ChartData {
  if (input.length > 256_000) throw new Error("Chart source exceeds 256,000 characters.");
  const source = input.trim();
  let chart: ChartData;
  if (source.startsWith("{")) {
    const config = JSON.parse(source);
    chart = { type: config?.type, labels: config?.data?.labels, datasets: config?.data?.datasets };
  } else {
    const [header, ...rows] = readCSV(source);
    if (!header || header.length < 2 || rows.some((row) => row.length !== header.length)) {
      throw new Error("Use a CSV header, then a category and one value per series on each row.");
    }
    chart = {
      type: "line",
      labels: rows.map(([label]) => label),
      datasets: header.slice(1).map((label, i) => ({
        label,
        data: rows.map((row) => numeric.test(row[i + 1]) ? Number(row[i + 1]) : NaN),
      })),
    };
  }
  if (chart.type !== "line" && chart.type !== "bar") throw new Error("Use a line or bar chart.");
  if (!Array.isArray(chart.labels) || chart.labels.length < 1 || chart.labels.length > maxRows || !chart.labels.every(validLabel)) {
    throw new Error("Provide one to 200 labeled categories.");
  }
  if (!Array.isArray(chart.datasets) || chart.datasets.length < 1 || chart.datasets.length > maxSeries) {
    throw new Error("Provide one to eight numeric series.");
  }
  for (const series of chart.datasets) {
    if (!validLabel(series?.label) || !Array.isArray(series?.data)
      || series.data.length !== chart.labels.length || !series.data.every(validNumber)) {
      throw new Error("Each series needs a name and one finite number per category.");
    }
  }
  return chart;
}

function uniqueIndex(labels: string[], label: string) {
  const i = labels.indexOf(label);
  return i === labels.lastIndexOf(label) ? i : -1;
}

export function ChartView({ source, previous, onObservation }: { source: string; previous?: string; onObservation: (text: string) => void }) {
  const result = useMemo(() => {
    try {
      return { chart: parseChart(source) };
    } catch (error) {
      return { error: error instanceof SyntaxError ? "Chart data contains invalid JSON." : (error as Error).message };
    }
  }, [source]);
  const earlier = useMemo(() => {
    if (!previous) return;
    try { return parseChart(previous); }
    catch { return undefined; }
  }, [previous]);
  const [selected, setSelected] = useState<{ label: string; index: number }>();
  const [showTable, setShowTable] = useState(false);
  const labels = result.chart?.labels ?? [];
  const matchingIndex = selected && labels[selected.index] === selected.label
    ? selected.index : labels.indexOf(selected?.label ?? "");
  const index = matchingIndex < 0 ? 0 : matchingIndex;
  // Compare by label, even when the author reorders rows or series.
  const row = earlier && uniqueIndex(labels, labels[index]) >= 0 ? uniqueIndex(earlier.labels, labels[index]) : -1;
  const changes = result.chart?.datasets.map(series => {
    if (!earlier || row < 0 || !result.chart) return;
    if (uniqueIndex(result.chart.datasets.map(s => s.label), series.label) < 0) return;
    const i = uniqueIndex(earlier.datasets.map(s => s.label), series.label);
    const old = earlier.datasets[i]?.data[row];
    if (old !== undefined && old !== series.data[index]) return old;
  });
  const observation = result.chart && labels[index] + " — " + result.chart.datasets
    .map((series, i) => series.label + ": " + (changes?.[i] === undefined ? "" : changes[i] + " → ") + series.data[index]).join(", ");
  useLayoutEffect(() => {
    if (observation) onObservation(observation);
  }, [observation, onObservation]);
  if (!result.chart) return <p className="chart-view-error" role="status">{result.error}</p>;

  const { type, datasets } = result.chart;
  const select = (point: number) => setSelected({ label: labels[point], index: point });

  const values = datasets.flatMap((series) => series.data);
  const scale = Math.max(...values.map(Math.abs)) || 1;
  let low = Math.min(...values) / scale;
  let high = Math.max(...values) / scale;
  if (type === "bar") {
    low = Math.min(0, low);
    high = Math.max(0, high);
  }
  if (low === high) {
    if (high > 0) low -= 0.2;
    else if (low < 0) high += 0.2;
    else {
      low = -0.1;
      high = 0.1;
    }
  }

  const left = 58, right = 422, top = 14, bottom = 174;
  const spacing = (right - left) / labels.length;
  const x = (point: number) => left + spacing * (point + 0.5);
  const y = (value: number) => bottom - ((value / scale - low) / (high - low)) * (bottom - top);
  const zero = bottom - ((0 - low) / (high - low)) * (bottom - top);
  const barWidth = spacing * 0.8 / datasets.length;
  const ticks = [0, 1, 2, 3, 4].map((tick) => {
    const fraction = tick / 4;
    const value = Math.max(-1, Math.min(1, low * (1 - fraction) + high * fraction)) * scale;
    return { y: bottom - fraction * (bottom - top), label: formatValue(value) };
  });

  return (
    <section className="chart-view" aria-label="Chart inspection">
      <div className="chart-view-toolbar">
        <span>{labels.length} {labels.length === 1 ? "category" : "categories"} · {datasets.length} series</span>
        <button type="button" aria-pressed={showTable} onClick={() => setShowTable(!showTable)}>Data table</button>
      </div>
      {showTable ? (
        <div className="chart-view-table" tabIndex={0} role="region" aria-label="Chart data">
          <table>
            <caption className="sr-only">Chart values by category</caption>
            <thead><tr><th scope="col">Category</th>{datasets.map((series, i) => <th scope="col" key={i}>{series.label}</th>)}</tr></thead>
            <tbody>{labels.map((label, i) => (
              <tr key={i} className={index === i ? "chart-view-current" : undefined}>
                <th scope="row"><button type="button" aria-pressed={index === i} onClick={() => select(i)}>{label}</button></th>
                {datasets.map((series, j) => <td key={j}>{series.data[i]}</td>)}
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : (
        <>
          <svg className="chart-view-plot" viewBox="0 0 438 194" aria-hidden="true"
            onClick={(event) => {
              const bounds = event.currentTarget.getBoundingClientRect();
              if (!bounds.width) return;
              const position = ((event.clientX - bounds.left) / bounds.width) * 438;
              if (position >= left && position <= right) select(Math.min(labels.length - 1, Math.floor((position - left) / spacing)));
            }}>
            {ticks.map((tick) => (
              <g key={tick.y} className="chart-view-tick">
                <line x1={left} x2={right} y1={tick.y} y2={tick.y} />
                <text x={left - 6} y={tick.y + 3} textAnchor="end">{tick.label}</text>
              </g>
            ))}
            <rect className="chart-view-band" x={left + index * spacing} y={top} width={spacing} height={bottom - top} />
            <line className="chart-view-cursor" x1={x(index)} x2={x(index)} y1={top} y2={bottom} />
            {datasets.map((series, i) => type === "line" ? (
              <g key={i} fill={palette[i]}>
                {labels.length > 1 && <polyline fill="none" stroke={palette[i]} strokeWidth="2" strokeLinejoin="round"
                  points={series.data.map((value, point) => `${x(point)},${y(value)}`).join(" ")} />}
                <circle cx={x(index)} cy={y(series.data[index])} r="4" />
              </g>
            ) : (
              <g key={i} fill={palette[i]}>{series.data.map((value, point) => (
                <rect key={point} x={x(point) + (i - datasets.length / 2) * barWidth} width={Math.max(0.1, barWidth * 0.92)}
                  y={Math.min(zero, y(value))} height={Math.max(0.75, Math.abs(zero - y(value)))} rx="1" />
              ))}</g>
            ))}
            {labels.length === 1 ? (
              <text x={x(0)} y={190} textAnchor="middle" className="chart-view-tick">{axisLabel(labels[0])}</text>
            ) : (
              <>
                <text x={left} y={190} className="chart-view-tick">{axisLabel(labels[0])}</text>
                <text x={right} y={190} textAnchor="end" className="chart-view-tick">{axisLabel(labels[labels.length - 1])}</text>
              </>
            )}
          </svg>
          <label className="chart-view-scrub">
            <span>Category <b>{index + 1}/{labels.length}</b></span>
            <input type="range" min={0} max={labels.length - 1} value={index}
              disabled={labels.length === 1} aria-valuetext={observation} onChange={(event) => select(event.currentTarget.valueAsNumber)} />
          </label>
        </>
      )}
      <div className="chart-view-selection">
        <div className="chart-view-summary">
          <strong>{labels[index]}</strong>
          <dl>
            {datasets.map((series, i) => (
              <div key={i}><dt><i aria-hidden="true" style={{ background: palette[i] }} />{series.label}</dt><dd>{changes?.[i] !== undefined && <span className="chart-previous">Before {formatValue(changes[i])} → </span>}{formatValue(series.data[index])}</dd></div>
            ))}
          </dl>
        </div>

      </div>
    </section>
  );
}
