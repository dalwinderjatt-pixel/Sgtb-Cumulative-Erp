import React from 'react';

interface BarChartItem {
  label: string;
  value: number;
  secondaryValue?: number;
  hint?: string;
}

export const VerticalBarChart: React.FC<{
  data: BarChartItem[];
  height?: number;
  primaryColor?: string;
  secondaryColor?: string;
  valuePrefix?: string;
  valueSuffix?: string;
  emptyText?: string;
}> = ({
  data,
  height = 200,
  primaryColor = '#1D74E4',
  secondaryColor = '#C89B3C',
  valuePrefix = '',
  valueSuffix = '',
  emptyText = 'No chart records available',
}) => {
  if (!data || data.length === 0) {
    return (
      <div
        className="flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg"
        style={{ height }}
      >
        {emptyText}
      </div>
    );
  }

  const maxVal = Math.max(
    1,
    ...data.map((d) => Math.max(d.value, d.secondaryValue ?? 0))
  );

  return (
    <div className="w-full relative">
      <div
        className="flex items-end gap-2.5 w-full pt-6 pb-2 px-2 border-b border-slate-200 relative"
        style={{
          height,
          backgroundImage:
            'repeating-linear-gradient(to top, rgba(148,163,184,0.16) 0, rgba(148,163,184,0.16) 1px, transparent 1px, transparent 25%)',
        }}
      >
        {data.map((item, idx) => {
          const pct = Math.max(6, Math.round((item.value / maxVal) * 100));
          const secPct =
            item.secondaryValue !== undefined
              ? Math.max(6, Math.round((item.secondaryValue / maxVal) * 100))
              : null;

          return (
            <div key={idx} className="flex-1 min-w-0 flex flex-col items-center h-full justify-end group relative">
              <div className="text-[11px] font-bold font-mono tabular-nums text-slate-700 mb-1 truncate max-w-full">
                {valuePrefix}
                {item.value.toLocaleString('en-IN')}
                {valueSuffix}
              </div>
              <div className="w-full flex items-end justify-center gap-1 flex-1">
                <div
                  className="w-full max-w-[30px] rounded-t-md transition-opacity group-hover:opacity-85 shadow-xs"
                  style={{ height: `${pct}%`, backgroundColor: primaryColor }}
                  title={`${item.label}: ${valuePrefix}${item.value.toLocaleString('en-IN')}${valueSuffix}`}
                />
                {secPct !== null && (
                  <div
                    className="w-full max-w-[30px] rounded-t-md transition-opacity group-hover:opacity-85 shadow-xs"
                    style={{ height: `${secPct}%`, backgroundColor: secondaryColor }}
                    title={`${item.label} (Secondary): ${valuePrefix}${item.secondaryValue?.toLocaleString('en-IN')}${valueSuffix}`}
                  />
                )}
              </div>
              <div className="text-[11px] text-slate-700 mt-2 truncate w-full text-center font-semibold">
                {item.label}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const HorizontalBarList: React.FC<{
  data: Array<{ label: string; value: number; maxValue?: number; subLabel?: string; color?: string }>;
  suffix?: string;
}> = ({ data, suffix = '' }) => {
  if (!data || data.length === 0) {
    return <p className="text-xs text-slate-500 py-6 text-center">No records available</p>;
  }
  const maxVal = Math.max(1, ...data.map((d) => d.maxValue ?? d.value));

  return (
    <div className="space-y-3">
      {data.map((d, i) => {
        const w = Math.min(100, Math.max(2, (d.value / maxVal) * 100));
        return (
          <div key={i} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-800 truncate pr-2">{d.label}</span>
              <span className="font-mono tabular-nums text-slate-700 shrink-0">
                {suffix === '%' ? Number(d.value || 0).toFixed(1) : d.value.toLocaleString('en-IN')}
                {suffix}
                {d.subLabel ? <span className="text-slate-400 ml-1">({d.subLabel})</span> : null}
              </span>
            </div>
            <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full"
                style={{ width: `${w}%`, backgroundColor: d.color || '#1D74E4' }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};

export const DonutChart: React.FC<{
  segments: Array<{ label: string; value: number; color: string }>;
  centerTitle: string;
  centerSubtitle?: string;
  emptyText?: string;
}> = ({ segments, centerTitle, centerSubtitle, emptyText = 'No data available' }) => {
  const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0);
  if (!segments.length || total === 0) {
    return (
      <div className="flex items-center justify-center h-44 text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
        {emptyText}
      </div>
    );
  }

  const radius = 48;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-4">
      <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
        <svg viewBox="0 0 130 130" className="w-full h-full -rotate-90">
          <circle cx="65" cy="65" r={radius} fill="none" stroke="#F1F5F9" strokeWidth="18" />
          {segments
            .filter((s) => s.value > 0)
            .map((seg, i) => {
              const frac = seg.value / total;
              const dash = frac * circumference;
              const currentOffset = offset;
              offset += dash;
              return (
                <circle
                  key={i}
                  cx="65"
                  cy="65"
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="18"
                  strokeDasharray={`${dash} ${circumference}`}
                  strokeDashoffset={-currentOffset}
                />
              );
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-2">
          <span className="text-base font-bold text-[#0B1F3A] font-mono tabular-nums leading-tight">
            {centerTitle}
          </span>
          {centerSubtitle && (
            <span className="text-[11px] font-medium text-slate-500 mt-0.5">{centerSubtitle}</span>
          )}
        </div>
      </div>

      <div className="flex-1 w-full space-y-1.5 text-xs">
        {segments.map((seg, idx) => {
          const pct = total > 0 ? ((seg.value / total) * 100).toFixed(1) : '0.0';
          return (
            <div key={idx} className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="font-semibold text-slate-700 truncate">{seg.label}</span>
              </div>
              <span className="font-mono tabular-nums text-slate-600 shrink-0">
                {seg.value.toLocaleString('en-IN')} ({pct}%)
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const AreaLineChart: React.FC<{
  data: Array<{ label: string; value: number }>;
  height?: number;
  strokeColor?: string;
  fillColor?: string;
  valuePrefix?: string;
  emptyText?: string;
}> = ({
  data,
  height = 175,
  strokeColor = '#16A34A',
  fillColor = '#22C55E',
  valuePrefix = '₹',
  emptyText = 'No trend records available',
}) => {
  if (!data || data.length === 0) {
    return (
      <div
        className="flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg"
        style={{ height }}
      >
        {emptyText}
      </div>
    );
  }

  const maxVal = Math.max(1, ...data.map((d) => d.value));
  const width = 340;
  const chartH = 115;
  const padX = 24;
  const padY = 14;
  const usableW = width - padX * 2;
  const usableH = chartH - padY * 2;

  const points = data.map((d, idx) => {
    const x = data.length === 1 ? width / 2 : padX + (idx / (data.length - 1)) * usableW;
    const y = padY + usableH - (d.value / maxVal) * usableH;
    return { x, y, ...d };
  });

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padY + usableH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padY + usableH).toFixed(1)} Z`;
  const latest = points[points.length - 1];

  return (
    <div className="w-full">
      <div className="flex justify-end mb-1">
        <span
          className="text-[11px] font-bold font-mono tabular-nums px-2 py-0.5 rounded text-white"
          style={{ backgroundColor: strokeColor }}
        >
          Latest: {valuePrefix}
          {latest.value.toLocaleString('en-IN')}
        </span>
      </div>
      <svg viewBox={`0 0 ${width} ${chartH + 22}`} className="w-full" style={{ height: height - 22 }}>
        <defs>
          <linearGradient id="areaFillGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={fillColor} stopOpacity="0.32" />
            <stop offset="100%" stopColor={fillColor} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const y = padY + usableH * t;
          return <line key={t} x1={padX} y1={y} x2={width - padX} y2={y} stroke="#E2E8F0" strokeWidth="1" />;
        })}
        <path d={areaPath} fill="url(#areaFillGrad)" />
        <path d={linePath} fill="none" stroke={strokeColor} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        {points.map((p, idx) => (
          <g key={idx}>
            <circle cx={p.x} cy={p.y} r="4" fill="#FFFFFF" stroke={strokeColor} strokeWidth="2.2">
              <title>
                {p.label}: {valuePrefix}
                {p.value.toLocaleString('en-IN')}
              </title>
            </circle>
            <text
              x={p.x}
              y={chartH + 14}
              textAnchor="middle"
              fontSize="9.5"
              fill="#475569"
              fontWeight="600"
            >
              {p.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
};

export interface CategoryBarItem {
  label: string;
  below33: number;
  range33to60: number;
  range60to75: number;
  above75: number;
  total: number;
  averagePct?: number;
}

const CATEGORY_SEGMENTS: Array<{
  key: 'below33' | 'range33to60' | 'range60to75' | 'above75';
  label: string;
  color: string;
}> = [
  { key: 'below33', label: 'Below 33%', color: '#DC2626' },
  { key: 'range33to60', label: '33.0% – 60.0%', color: '#F59E0B' },
  { key: 'range60to75', label: '60.1% – 74.9%', color: '#2563EB' },
  { key: 'above75', label: '75.0% & Above', color: '#16A34A' },
];

export const StackedCategoryBarChart: React.FC<{
  data: CategoryBarItem[];
  height?: number;
  emptyText?: string;
}> = ({
  data,
  height = 220,
  emptyText = 'No exam result records available for category breakdown',
}) => {
  if (!data || data.length === 0) {
    return (
      <div
        className="flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg px-4 text-center"
        style={{ height }}
      >
        {emptyText}
      </div>
    );
  }

  const maxTotal = Math.max(
    1,
    ...data.map((d) => Math.max(d.total, d.below33 + d.range33to60 + d.range60to75 + d.above75))
  );

  return (
    <div className="w-full space-y-2.5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-semibold text-slate-700">
        {CATEGORY_SEGMENTS.map((seg) => (
          <div key={seg.key} className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: seg.color }} />
            <span>{seg.label}</span>
          </div>
        ))}
      </div>

      <div className="overflow-x-auto pb-1">
        <div
          className="flex items-end gap-2.5 pt-6 pb-1 px-2 border-b border-slate-200 min-w-full"
          style={{
            height,
            minWidth: data.length > 8 ? `${data.length * 56}px` : undefined,
            backgroundImage:
              'repeating-linear-gradient(to top, rgba(148,163,184,0.16) 0, rgba(148,163,184,0.16) 1px, transparent 1px, transparent 25%)',
          }}
        >
          {data.map((item, idx) => {
            const sum = item.below33 + item.range33to60 + item.range60to75 + item.above75;
            const barHeightPct = sum > 0 ? Math.max(8, Math.round((sum / maxTotal) * 100)) : 0;
            return (
              <div
                key={idx}
                className="flex-1 min-w-[40px] flex flex-col items-center h-full justify-end group"
              >
                <div className="text-[10px] font-bold font-mono tabular-nums text-slate-700 mb-1 whitespace-nowrap">
                  {sum}
                  {item.averagePct !== undefined ? (
                    <span className="text-[9px] font-semibold text-slate-400 ml-0.5">({Number(item.averagePct || 0).toFixed(1)}%)</span>
                  ) : null}
                </div>
                <div
                  className="w-full max-w-[36px] rounded-t-md overflow-hidden flex flex-col-reverse shadow-xs transition-opacity group-hover:opacity-90"
                  style={{ height: `${barHeightPct}%` }}
                  title={`${item.label} (Total: ${sum}) — <33%: ${item.below33}, 33.0–60.0%: ${item.range33to60}, 60.1–74.9%: ${item.range60to75}, 75.0%+: ${item.above75}`}
                >
                  {CATEGORY_SEGMENTS.map((seg) => {
                    const count = item[seg.key];
                    if (!count || sum <= 0) return null;
                    const segPct = (count / sum) * 100;
                    return (
                      <div
                        key={seg.key}
                        style={{ height: `${segPct}%`, backgroundColor: seg.color }}
                        className="w-full flex items-center justify-center text-[9px] font-bold text-white leading-none overflow-hidden"
                        title={`${item.label} · ${seg.label}: ${count} student(s)`}
                      >
                        {segPct >= 18 ? count : ''}
                      </div>
                    );
                  })}
                </div>
                <div className="text-[10px] text-slate-700 mt-1.5 truncate w-full text-center font-semibold">
                  {item.label}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export interface PerformanceTrendPoint {
  label: string;
  subLabel?: string;
  averagePct: number | null;
  passPct?: number | null;
  diffFromPrev?: number | null;
  studentsCount?: number;
}

export const PerformanceTrendChart: React.FC<{
  data: PerformanceTrendPoint[];
  height?: number;
  emptyText?: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
}> = ({
  data,
  height = 240,
  emptyText = 'No exam marks entered yet to plot school performance trend.',
  emptyActionLabel,
  onEmptyAction,
}) => {
  const validPoints = (data || []).filter((d) => d.averagePct !== null && d.averagePct !== undefined && !Number.isNaN(Number(d.averagePct)));

  if (!data || data.length === 0 || validPoints.length === 0) {
    return (
      <div
        className="flex flex-col items-center justify-center gap-2.5 text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg px-4 text-center bg-slate-50/40"
        style={{ height }}
      >
        <p className="max-w-sm leading-relaxed">{emptyText}</p>
        {emptyActionLabel && onEmptyAction && (
          <button
            type="button"
            onClick={onEmptyAction}
            className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-[11px] font-semibold hover:bg-[#132D52] transition-colors"
          >
            {emptyActionLabel}
          </button>
        )}
      </div>
    );
  }

  const width = 680;
  const padLeft = 44;
  const padRight = 32;
  const padTop = 30;
  const chartBottom = 186;
  const usableW = width - padLeft - padRight;
  const usableH = chartBottom - padTop;

  const yForPct = (pct: number) => {
    const clamped = Math.max(0, Math.min(100, pct));
    return padTop + usableH - (clamped / 100) * usableH;
  };

  const xForIdx = (idx: number) =>
    data.length === 1 ? padLeft + usableW / 2 : padLeft + (idx / (data.length - 1)) * usableW;

  const avgNodes = data
    .map((d, idx) => {
      if (d.averagePct === null || d.averagePct === undefined || Number.isNaN(Number(d.averagePct))) return null;
      return {
        idx,
        x: xForIdx(idx),
        y: yForPct(Number(d.averagePct)),
        val: Number(d.averagePct),
        diff: d.diffFromPrev,
        label: d.label,
        subLabel: d.subLabel,
        studentsCount: d.studentsCount,
      };
    })
    .filter(Boolean) as Array<{
    idx: number;
    x: number;
    y: number;
    val: number;
    diff?: number | null;
    label: string;
    subLabel?: string;
    studentsCount?: number;
  }>;

  const passNodes = data
    .map((d, idx) => {
      if (d.passPct === null || d.passPct === undefined || Number.isNaN(Number(d.passPct))) return null;
      return {
        idx,
        x: xForIdx(idx),
        y: yForPct(Number(d.passPct)),
        val: Number(d.passPct),
        label: d.label,
      };
    })
    .filter(Boolean) as Array<{ idx: number; x: number; y: number; val: number; label: string }>;

  const hasPassSeries = passNodes.length > 0;
  const avgLinePath = avgNodes.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const avgAreaPath =
    avgNodes.length > 1
      ? `${avgLinePath} L ${avgNodes[avgNodes.length - 1].x.toFixed(1)} ${chartBottom} L ${avgNodes[0].x.toFixed(1)} ${chartBottom} Z`
      : '';
  const passLinePath = passNodes.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

  const gridTicks = [
    { val: 0, label: '0%', color: '#CBD5E1', dashed: false },
    { val: 33, label: '33%', color: '#FCA5A5', dashed: true },
    { val: 60, label: '60%', color: '#CBD5E1', dashed: true },
    { val: 75, label: '75%', color: '#CBD5E1', dashed: true },
    { val: 100, label: '100%', color: '#CBD5E1', dashed: false },
  ];

  const gradId = 'perfTrendGrad';

  return (
    <div className="w-full space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-slate-600">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-[#0B1F3A]">
            <span className="w-3 h-0.5 bg-[#1D74E4] inline-block rounded" />
            <span>School Avg %</span>
          </span>
          {hasPassSeries && (
            <span className="inline-flex items-center gap-1.5 text-emerald-700">
              <span className="w-3 h-0 border-t-2 border-dashed border-emerald-600 inline-block" />
              <span>Pass Rate %</span>
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 text-slate-500">
            <span className="w-3 h-0 border-t border-dashed border-red-300 inline-block" />
            <span>33% Pass Mark</span>
          </span>
        </div>
        <span className="text-[11px] text-slate-500 font-normal">Hover points for exam details</span>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} 238`}
          className="w-full min-w-[460px] select-none"
          style={{ height }}
          role="img"
          aria-label="Whole-school academic performance trend across examinations"
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1D74E4" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#1D74E4" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {gridTicks.map((t) => {
            const y = yForPct(t.val);
            return (
              <g key={t.val}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke={t.color}
                  strokeWidth={t.val === 0 ? 1.2 : 1}
                  strokeDasharray={t.dashed ? '4 4' : undefined}
                />
                <text
                  x={padLeft - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fontSize="10"
                  fill={t.val === 33 ? '#B91C1C' : '#64748B'}
                  fontWeight={t.val === 33 ? '700' : '500'}
                >
                  {t.label}
                </text>
              </g>
            );
          })}

          {avgAreaPath && <path d={avgAreaPath} fill={`url(#${gradId})`} />}

          {hasPassSeries && passNodes.length > 1 && (
            <path
              d={passLinePath}
              fill="none"
              stroke="#16A34A"
              strokeWidth="2"
              strokeDasharray="6 4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {avgNodes.length > 1 && (
            <path
              d={avgLinePath}
              fill="none"
              stroke="#1D74E4"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {passNodes.map((p) => (
            <circle key={`pass-${p.idx}`} cx={p.x} cy={p.y} r="3.5" fill="#16A34A" stroke="#FFFFFF" strokeWidth="1.5">
              <title>{`${p.label} Pass Rate: ${p.val.toFixed(1)}%`}</title>
            </circle>
          ))}

          {avgNodes.map((p) => {
            const dotColor =
              p.diff === null || p.diff === undefined
                ? '#1D74E4'
                : p.diff > 0
                  ? '#16A34A'
                  : p.diff < 0
                    ? '#DC2626'
                    : '#1D74E4';
            return (
              <g key={`avg-${p.idx}`}>
                <circle cx={p.x} cy={p.y} r="6" fill="#FFFFFF" stroke={dotColor} strokeWidth="2.8">
                  <title>
                    {`${p.label}: Avg ${p.val.toFixed(1)}%${
                      p.studentsCount !== undefined ? ` (${p.studentsCount} students)` : ''
                    }${
                      p.diff !== null && p.diff !== undefined
                        ? ` · ${p.diff > 0 ? `+${p.diff.toFixed(1)}% vs prev` : p.diff < 0 ? `${p.diff.toFixed(1)}% vs prev` : '0.0% vs prev'}`
                        : ''
                    }`}
                  </title>
                </circle>
                <text
                  x={p.x}
                  y={Math.max(14, p.y - 12)}
                  textAnchor="middle"
                  fontSize="11.5"
                  fill="#0B1F3A"
                  fontWeight="800"
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  {p.val.toFixed(1)}%
                </text>
              </g>
            );
          })}

          {data.map((d, idx) => {
            const x = xForIdx(idx);
            const hasVal = d.averagePct !== null && d.averagePct !== undefined && !Number.isNaN(Number(d.averagePct));
            const diff = d.diffFromPrev;
            const deltaText =
              diff === null || diff === undefined
                ? hasVal
                  ? 'Baseline'
                  : 'Pending'
                : diff > 0
                  ? `▲ +${Number(diff).toFixed(1)}%`
                  : diff < 0
                    ? `▼ ${Number(diff).toFixed(1)}%`
                    : '— 0.0%';
            const deltaColor =
              diff === null || diff === undefined
                ? '#64748B'
                : diff > 0
                  ? '#15803D'
                  : diff < 0
                    ? '#B91C1C'
                    : '#475569';
            const shortLabel = d.label.length > 22 ? `${d.label.slice(0, 20)}…` : d.label;

            return (
              <g key={`lbl-${idx}`}>
                <text
                  x={x}
                  y={chartBottom + 19}
                  textAnchor="middle"
                  fontSize="10.5"
                  fill={hasVal ? '#0F172A' : '#94A3B8'}
                  fontWeight={hasVal ? '700' : '500'}
                >
                  {shortLabel}
                </text>
                <text
                  x={x}
                  y={chartBottom + 34}
                  textAnchor="middle"
                  fontSize="10"
                  fill={deltaColor}
                  fontWeight="700"
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  {deltaText}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};
