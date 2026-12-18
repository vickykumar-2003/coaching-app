import { useState } from 'react';

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
  formattedValue?: string;
}

export function DonutChart({
  segments,
  centerLabel,
  centerValue,
  size = 136,
  strokeWidth = 16
}: {
  segments: DonutSegment[];
  centerLabel: string;
  centerValue: string;
  size?: number;
  strokeWidth?: number;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const total = segments.reduce((s, seg) => s + Math.max(0, seg.value), 0);
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-4">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="transparent"
            stroke="#e2e8f0"
            strokeWidth={strokeWidth}
          />
          {total > 0 &&
            segments.map((seg, idx) => {
              const val = Math.max(0, seg.value);
              if (val === 0) return null;
              const dashLength = (val / total) * circumference;
              const dashArray = `${dashLength} ${circumference - dashLength}`;
              const dashOffset = -cumulativeOffset;
              cumulativeOffset += dashLength;

              const isHovered = hoveredIdx === idx;
              return (
                <circle
                  key={seg.label}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="transparent"
                  stroke={seg.color}
                  strokeWidth={isHovered ? strokeWidth + 4 : strokeWidth}
                  strokeDasharray={dashArray}
                  strokeDashoffset={dashOffset}
                  strokeLinecap="butt"
                  className="transition-all duration-300 cursor-pointer"
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                />
              );
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            {hoveredIdx !== null ? segments[hoveredIdx].label : centerLabel}
          </span>
          <span className="text-base font-extrabold text-slate-900 leading-tight mt-0.5">
            {hoveredIdx !== null
              ? segments[hoveredIdx].formattedValue ?? segments[hoveredIdx].value
              : centerValue}
          </span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2">
        {segments.map((seg, idx) => {
          const pct = total > 0 ? Math.round((Math.max(0, seg.value) / total) * 100) : 0;
          return (
            <div
              key={seg.label}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className={`flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
                hoveredIdx === idx ? 'bg-slate-100' : 'hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center gap-2">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="font-medium text-slate-700">{seg.label}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-900">
                  {seg.formattedValue ?? seg.value}
                </span>
                <span className="text-[10px] font-semibold text-slate-400 w-8 text-right">
                  {pct}%
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function RadialGauge({
  percentage,
  label,
  sublabel,
  color = '#10b981',
  size = 84,
  strokeWidth = 9
}: {
  percentage: number;
  label: string;
  sublabel?: string;
  color?: string;
  size?: number;
  strokeWidth?: number;
}) {
  const clamped = Math.max(0, Math.min(100, percentage));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dash = (clamped / 100) * circumference;

  return (
    <div className="flex items-center gap-3">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="transparent"
            stroke="#e2e8f0"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="transparent"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeDasharray={`${dash} ${circumference - dash}`}
            strokeLinecap="round"
            className="transition-all duration-500"
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-sm font-extrabold text-slate-900">{clamped}%</span>
        </div>
      </div>
      <div className="min-w-0">
        <div className="text-xs font-bold text-slate-900">{label}</div>
        {sublabel && <div className="text-[11px] text-slate-500 mt-0.5">{sublabel}</div>}
      </div>
    </div>
  );
}

export function StackedProgressBar({
  segments,
  height = 'h-2.5'
}: {
  segments: Array<{ label: string; value: number; color: string }>;
  height?: string;
}) {
  const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0);
  return (
    <div className={`w-full ${height} bg-slate-100 rounded-full overflow-hidden flex`}>
      {total > 0 &&
        segments.map((seg) => {
          const pct = (Math.max(0, seg.value) / total) * 100;
          if (pct <= 0) return null;
          return (
            <div
              key={seg.label}
              title={`${seg.label}: ${seg.value}`}
              style={{ width: `${pct}%`, backgroundColor: seg.color }}
              className="transition-all duration-500 h-full"
            />
          );
        })}
    </div>
  );
}
