"use client";

import { useMemo, useState } from "react";
import type { MetricSeries } from "@/lib/types";
import { bytes, compact, ms as formatMs, number, timeLabel } from "@/lib/format";

interface TrendChartProps {
  series: MetricSeries[];
  unit: MetricSeries["unit"];
  timezone: string;
  height?: number;
}

const COLORS = ["#4de3c1", "#ff6b7f", "#67a7ff", "#f4bd55"];

function formatValue(value: number, unit: MetricSeries["unit"]): string {
  if (!Number.isFinite(value)) return "—";
  if (unit === "ms") return formatMs(value);
  if (unit === "bytes") return bytes(value);
  if (unit === "hosts") return number(value, 0);
  return compact(value);
}

function axisValue(value: number, unit: MetricSeries["unit"]): string {
  if (unit === "ms") return `${Math.round(value)}ms`;
  if (unit === "bytes") return bytes(value);
  if (unit === "hosts") return number(value, 0);
  return compact(value);
}

function niceMax(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const exponent = Math.floor(Math.log10(value));
  const fraction = value / 10 ** exponent;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  return nice * 10 ** exponent;
}

function pointPath(points: Array<{ x: number; y: number }>): string {
  if (!points.length) return "";
  return points.map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(" ");
}

export default function TrendChart({ series, unit, timezone, height = 250 }: TrendChartProps) {
  const [hover, setHover] = useState<number | null>(null);
  const primary = series[0];
  const points = primary?.points ?? [];
  const chartWidth = 1000;
  const chartHeight = height;
  const margin = { left: 54, right: 14, top: 14, bottom: 28 };
  const innerWidth = chartWidth - margin.left - margin.right;
  const innerHeight = chartHeight - margin.top - margin.bottom;

  const maxValue = useMemo(() => {
    const values = series.flatMap((item) => item.points.map((point) => point.v));
    return niceMax(Math.max(0, ...values));
  }, [series]);

  const xFor = (index: number) => margin.left + (points.length <= 1 ? innerWidth / 2 : (index / (points.length - 1)) * innerWidth);
  const yFor = (value: number) => margin.top + innerHeight - (Math.min(Math.max(value, 0), maxValue) / maxValue) * innerHeight;

  const seriesPoints = useMemo(
    () =>
      series.map((item) => {
        const byTime = new Map(item.points.map((point) => [point.t, point.v]));
        return points.map((point, index) => ({
          x: xFor(index),
          y: yFor(byTime.get(point.t) ?? 0),
          value: byTime.get(point.t) ?? 0,
        }));
      }),
    [series, points, maxValue, innerWidth, innerHeight],
  );

  const gridLines = [0, 0.25, 0.5, 0.75, 1];
  const xTickIndexes = points.length
    ? [...new Set([0, Math.floor(points.length * 0.25), Math.floor(points.length * 0.5), Math.floor(points.length * 0.75), points.length - 1])]
    : [];

  if (!points.length) {
    return <div className="chart-empty">No metric samples in this window.</div>;
  }

  const activeIndex = hover ?? null;
  const tooltipLeft = activeIndex === null ? 0 : Math.min(86, Math.max(4, (xFor(activeIndex) / chartWidth) * 100));

  return (
    <div className="chart-wrap">
      <svg
        className="chart-svg"
        viewBox={`0 0 ${chartWidth} ${chartHeight}`}
        role="img"
        aria-label={`${primary?.label ?? "Metric"} trend chart`}
        onMouseMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const x = ((event.clientX - rect.left) / rect.width) * chartWidth;
          const ratio = Math.min(1, Math.max(0, (x - margin.left) / innerWidth));
          setHover(Math.round(ratio * (points.length - 1)));
        }}
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id="chart-area-gradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={COLORS[0]} stopOpacity="0.35" />
            <stop offset="100%" stopColor={COLORS[0]} stopOpacity="0" />
          </linearGradient>
        </defs>

        {gridLines.map((ratio) => {
          const y = margin.top + innerHeight - ratio * innerHeight;
          return (
            <g key={ratio}>
              <line className="chart-grid" x1={margin.left} x2={chartWidth - margin.right} y1={y} y2={y} />
              <text className="chart-axis" x={margin.left - 10} y={y + 3} textAnchor="end">
                {axisValue(maxValue * ratio, unit)}
              </text>
            </g>
          );
        })}

        {xTickIndexes.map((index) => (
          <text className="chart-axis" key={index} x={xFor(index)} y={chartHeight - 8} textAnchor={index === 0 ? "start" : index === points.length - 1 ? "end" : "middle"}>
            {timeLabel(points[index].t, timezone)}
          </text>
        ))}

        {seriesPoints.map((item, index) => (
          <g key={series[index]?.key ?? index}>
            {index === 0 && (
              <path
                className="chart-area"
                fill="url(#chart-area-gradient)"
                d={`${pointPath(item)} L${xFor(points.length - 1).toFixed(2)},${(margin.top + innerHeight).toFixed(2)} L${xFor(0).toFixed(2)},${(margin.top + innerHeight).toFixed(2)} Z`}
              />
            )}
            <path className="chart-line" d={pointPath(item)} stroke={COLORS[index % COLORS.length]} strokeDasharray={index === 1 ? "5 5" : undefined} />
          </g>
        ))}

        {activeIndex !== null && (
          <g>
            <line className="chart-hover-line" x1={xFor(activeIndex)} x2={xFor(activeIndex)} y1={margin.top} y2={margin.top + innerHeight} />
            {seriesPoints.map((item, index) => (
              <circle
                className="chart-hover-dot"
                key={series[index]?.key ?? index}
                cx={xFor(activeIndex)}
                cy={item[activeIndex]?.y ?? 0}
                r={4}
                fill={COLORS[index % COLORS.length]}
              />
            ))}
          </g>
        )}
      </svg>

      {activeIndex !== null && (
        <div className="chart-tooltip" style={{ left: `${tooltipLeft}%`, top: 8 }}>
          <div className="chart-tooltip-time">{timeLabel(points[activeIndex].t, timezone)}</div>
          {series.map((item, index) => (
            <div className="chart-tooltip-row" key={item.key}>
              <span>
                <span className="legend-dot" style={{ display: "inline-block", marginRight: 6, background: COLORS[index % COLORS.length] }} />
                {item.label}
              </span>
              <strong>{formatValue(seriesPoints[index]?.[activeIndex]?.value ?? 0, unit)}</strong>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
