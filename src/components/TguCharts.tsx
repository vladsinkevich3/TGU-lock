/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * SVG-графики для курсового проекта ТГУ: H-ϑ диаграмма и пересечение Q_б(ϑ″) / Q_т(ϑ″)
 */

import React from 'react';
import type { HThetaChartRow, QCurvePoint } from '../logic/tguCalculations';

interface HThetaChartProps {
  series: HThetaChartRow[];
  unitDenom: string;
  variant?: 'dark' | 'light';
}

export const HThetaChartSvg: React.FC<HThetaChartProps> = ({
  series,
  unitDenom,
  variant = 'dark',
}) => {
  if (!series || series.length === 0) return null;

  const isLight = variant === 'light';
  const width = 680;
  const height = 270;
  const padL = 62;
  const padR = 22;
  const padT = 22;
  const padB = 38;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const minT = series[0].tempC;
  const maxT = series[series.length - 1].tempC;
  const maxH = Math.max(...series.map((r) => r.hAlpha16), 10000);
  const yMax = Math.ceil(maxH / 5000) * 5000;

  const xPos = (t: number) => padL + ((t - minT) / Math.max(1, maxT - minT)) * plotW;
  const yPos = (h: number) => padT + plotH - (h / Math.max(1, yMax)) * plotH;

  const buildPath = (getter: (r: HThetaChartRow) => number) =>
    series
      .map((r, i) => `${i === 0 ? 'M' : 'L'} ${xPos(r.tempC).toFixed(1)} ${yPos(getter(r)).toFixed(1)}`)
      .join(' ');

  const curves: Array<{ key: keyof HThetaChartRow; label: string; color: string }> = [
    { key: 'hAlpha10', label: 'α = 1,0', color: isLight ? '#2563eb' : '#60a5fa' },
    { key: 'hAlpha11', label: 'α = 1,1', color: isLight ? '#059669' : '#34d399' },
    { key: 'hAlpha12', label: 'α = 1,2', color: isLight ? '#d97706' : '#fbbf24' },
    { key: 'hAlpha14', label: 'α = 1,4', color: isLight ? '#ea580c' : '#fb923c' },
    { key: 'hAlpha16', label: 'α = 1,6', color: isLight ? '#dc2626' : '#f87171' },
  ];

  const yTicks = 5;
  const textFill = isLight ? '#334155' : '#94a3b8';
  const gridStroke = isLight ? '#cbd5e1' : '#334155';
  const axisStroke = isLight ? '#475569' : '#64748b';

  return (
    <div className="space-y-2">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto max-h-72 select-none"
        role="img"
        aria-label="H-ϑ диаграмма энтальпий дымовых газов"
      >
        {Array.from({ length: yTicks + 1 }, (_, i) => {
          const val = (yMax * i) / yTicks;
          const y = yPos(val);
          return (
            <g key={i}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke={gridStroke} strokeDasharray="3 3" strokeWidth="1" />
              <text x={padL - 8} y={y + 3} textAnchor="end" fontSize="10" fill={textFill}>
                {Math.round(val).toLocaleString('ru-RU')}
              </text>
            </g>
          );
        })}

        {series
          .filter((_, idx) => idx % 2 === 0 || idx === series.length - 1)
          .map((r) => {
            const x = xPos(r.tempC);
            return (
              <g key={r.tempC}>
                <line x1={x} y1={padT} x2={x} y2={height - padB} stroke={gridStroke} strokeDasharray="3 3" strokeWidth="1" />
                <text x={x} y={height - padB + 14} textAnchor="middle" fontSize="10" fill={textFill}>
                  {r.tempC}
                </text>
              </g>
            );
          })}

        <line x1={padL} y1={padT} x2={padL} y2={height - padB} stroke={axisStroke} strokeWidth="1.5" />
        <line x1={padL} y1={height - padB} x2={width - padR} y2={height - padB} stroke={axisStroke} strokeWidth="1.5" />

        <text x={padL + plotW / 2} y={height - 6} textAnchor="middle" fontSize="11" fontWeight="600" fill={textFill}>
          Температура продуктов сгорания ϑ, °C
        </text>
        <text
          x={14}
          y={padT + plotH / 2}
          textAnchor="middle"
          fontSize="10"
          fontWeight="600"
          fill={textFill}
          transform={`rotate(-90 14 ${padT + plotH / 2})`}
        >
          H_г, кДж/{unitDenom}
        </text>

        {curves.map((c) => (
          <path
            key={c.key}
            d={buildPath((r) => Number(r[c.key]))}
            fill="none"
            stroke={c.color}
            strokeWidth="2"
          />
        ))}
      </svg>

      <div className="flex flex-wrap items-center gap-3 text-[11px] justify-center">
        {curves.map((c) => (
          <span key={c.key} className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3 h-1 rounded" style={{ backgroundColor: c.color }} />
            <span className={isLight ? 'text-slate-700 font-mono' : 'text-slate-300 font-mono'}>{c.label}</span>
          </span>
        ))}
      </div>
    </div>
  );
};

interface BundleIntersectionSvgProps {
  title: string;
  points: QCurvePoint[];
  solvedTempC: number;
  solvedQKj: number;
  unitDenom: string;
}

export const BundleIntersectionSvg: React.FC<BundleIntersectionSvgProps> = ({
  title,
  points,
  solvedTempC,
  solvedQKj,
  unitDenom,
}) => {
  if (!points || points.length < 2) return null;

  const width = 380;
  const height = 190;
  const padL = 52;
  const padR = 16;
  const padT = 16;
  const padB = 32;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const minT = Math.min(...points.map((p) => p.tempC));
  const maxT = Math.max(...points.map((p) => p.tempC));
  const allQ = points.flatMap((p) => [p.QbKj, p.QtKj]);
  const minQ = Math.max(0, Math.floor((Math.min(...allQ) * 0.9) / 200) * 200);
  const maxQ = Math.ceil((Math.max(...allQ) * 1.08) / 200) * 200;

  const xPos = (t: number) => padL + ((t - minT) / Math.max(1, maxT - minT)) * plotW;
  const yPos = (q: number) => padT + plotH - ((q - minQ) / Math.max(1, maxQ - minQ)) * plotH;

  const qbPath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xPos(p.tempC).toFixed(1)} ${yPos(p.QbKj).toFixed(1)}`)
    .join(' ');
  const qtPath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xPos(p.tempC).toFixed(1)} ${yPos(p.QtKj).toFixed(1)}`)
    .join(' ');

  return (
    <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-white">{title}</span>
        <span className="font-mono text-[11px] text-orange-300">
          ϑ″ = {solvedTempC.toFixed(0)} °C · Q = {Math.round(solvedQKj).toLocaleString('ru-RU')} кДж/{unitDenom}
        </span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto">
        {[0, 0.5, 1].map((frac) => {
          const qv = minQ + (maxQ - minQ) * frac;
          const y = yPos(qv);
          return (
            <g key={frac}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#334155" strokeDasharray="3 3" strokeWidth="1" />
              <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="9" fill="#94a3b8">
                {Math.round(qv)}
              </text>
            </g>
          );
        })}
        {points.map((p) => (
          <text key={p.tempC} x={xPos(p.tempC)} y={height - padB + 12} textAnchor="middle" fontSize="9" fill="#94a3b8">
            {p.tempC}°
          </text>
        ))}
        <line x1={padL} y1={padT} x2={padL} y2={height - padB} stroke="#64748b" strokeWidth="1" />
        <line x1={padL} y1={height - padB} x2={width - padR} y2={height - padB} stroke="#64748b" strokeWidth="1" />
        <path d={qbPath} fill="none" stroke="#38bdf8" strokeWidth="2" />
        <path d={qtPath} fill="none" stroke="#fb923c" strokeWidth="2" />
        <circle cx={xPos(solvedTempC)} cy={yPos(solvedQKj)} r="4" fill="#34d399" stroke="#0f172a" strokeWidth="1.5" />
      </svg>
      <div className="flex items-center justify-center gap-4 text-[10px] text-slate-400 font-mono">
        <span className="inline-flex items-center gap-1"><span className="w-2.5 h-0.5 bg-sky-400 inline-block" /> Q_б(ϑ″)</span>
        <span className="inline-flex items-center gap-1"><span className="w-2.5 h-0.5 bg-orange-400 inline-block" /> Q_т(ϑ″)</span>
        <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" /> Точка сходимости</span>
      </div>
    </div>
  );
};
