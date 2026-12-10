import React from 'react';
import type {
  RoadSegmentRecord,
  FacilityRecord,
  IncidentRecord,
  ResourceRecord,
} from '../types/aura';

interface CityTopologyMapProps {
  roads: RoadSegmentRecord[];
  facilities: FacilityRecord[];
  incidents?: IncidentRecord[];
  resources?: ResourceRecord[];
  highlightedPathNodes?: string[];
  selectedCoords?: { lat: number; lng: number } | null;
  onSelectCoords?: (lat: number, lng: number) => void;
  height?: number;
}

const MIN_LAT = 37.764;
const MAX_LAT = 37.788;
const MIN_LNG = -122.434;
const MAX_LNG = -122.398;

function isInsideMetroGrid(lat: number, lng: number) {
  return lat >= MIN_LAT - 0.006 && lat <= MAX_LAT + 0.006 && lng >= MIN_LNG - 0.006 && lng <= MAX_LNG + 0.006;
}

function project(lat: number, lng: number, width: number, height: number) {
  const clampedLat = Math.min(MAX_LAT, Math.max(MIN_LAT, lat));
  const clampedLng = Math.min(MAX_LNG, Math.max(MIN_LNG, lng));
  const x = ((clampedLng - MIN_LNG) / (MAX_LNG - MIN_LNG)) * (width - 80) + 40;
  const y = (1 - (clampedLat - MIN_LAT) / (MAX_LAT - MIN_LAT)) * (height - 60) + 30;
  return { x, y, external: !isInsideMetroGrid(lat, lng) };
}

function unproject(x: number, y: number, width: number, height: number) {
  const lng = ((x - 40) / (width - 80)) * (MAX_LNG - MIN_LNG) + MIN_LNG;
  const lat = (1 - (y - 30) / (height - 60)) * (MAX_LAT - MIN_LAT) + MIN_LAT;
  return {
    lat: Number(Math.min(MAX_LAT, Math.max(MIN_LAT, lat)).toFixed(4)),
    lng: Number(Math.min(MAX_LNG, Math.max(MIN_LNG, lng)).toFixed(4)),
  };
}

export function CityTopologyMap({
  roads,
  facilities,
  incidents = [],
  resources = [],
  highlightedPathNodes = [],
  selectedCoords,
  onSelectCoords,
  height = 340,
}: CityTopologyMapProps) {
  const width = 680;
  const primaryRoads = roads.filter((r) => !r.code.endsWith('_REV'));

  const nodesMap = new Map<string, { lat: number; lng: number }>();
  for (const r of roads) {
    nodesMap.set(r.fromNodeCode, { lat: r.fromLat, lng: r.fromLng });
    nodesMap.set(r.toNodeCode, { lat: r.toLat, lng: r.toLng });
  }

  const isHighlightedSegment = (from: string, to: string) => {
    for (let i = 0; i < highlightedPathNodes.length - 1; i++) {
      const a = highlightedPathNodes[i];
      const b = highlightedPathNodes[i + 1];
      if ((a === from && b === to) || (a === to && b === from)) return true;
    }
    return false;
  };

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!onSelectCoords) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = width / rect.width;
    const scaleY = height / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;
    const coords = unproject(x, y, width, height);
    onSelectCoords(coords.lat, coords.lng);
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-xs text-slate-400">
        <span className="font-semibold text-slate-200">
          Metro Spatial Grid {onSelectCoords ? '(Click map to set incident coordinates)' : ''}
        </span>
        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-0.5 bg-emerald-400 inline-block" /> Open Road
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-0.5 bg-rose-500 inline-block" /> Closed Road
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-0.5 bg-cyan-400 inline-block" /> Active Route
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-rose-400 inline-block" /> Incident
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-sm bg-sky-400 inline-block" /> Facility
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        onClick={handleSvgClick}
        className={`w-full rounded-lg bg-slate-950 border border-slate-800 ${
          onSelectCoords ? 'cursor-crosshair' : ''
        }`}
      >
        {/* Subtle Grid */}
        {[0.25, 0.5, 0.75].map((f) => (
          <g key={f}>
            <line x1={width * f} y1={0} x2={width * f} y2={height} stroke="#1e293b" strokeDasharray="3 3" />
            <line x1={0} y1={height * f} x2={width} y2={height * f} stroke="#1e293b" strokeDasharray="3 3" />
          </g>
        ))}

        {/* Road Segments */}
        {primaryRoads.map((road) => {
          const p1 = project(road.fromLat, road.fromLng, width, height);
          const p2 = project(road.toLat, road.toLng, width, height);
          const highlighted = isHighlightedSegment(road.fromNodeCode, road.toNodeCode);
          const stroke =
            road.closureStatus === 'CLOSED'
              ? '#f43f5e'
              : road.closureStatus === 'PARTIAL'
                ? '#f59e0b'
                : highlighted
                  ? '#22d3ee'
                  : '#334155';

          return (
            <g key={road.id}>
              <line
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke={stroke}
                strokeWidth={highlighted ? 4.5 : road.closureStatus === 'CLOSED' ? 3.5 : 2.5}
                strokeDasharray={road.closureStatus === 'CLOSED' ? '6 4' : undefined}
              />
              <text
                x={(p1.x + p2.x) / 2}
                y={(p1.y + p2.y) / 2 - 5}
                fill={road.closureStatus === 'CLOSED' ? '#fda4af' : '#64748b'}
                fontSize="9"
                textAnchor="middle"
              >
                {road.code}
              </text>
            </g>
          );
        })}

        {/* Intersection Nodes */}
        {Array.from(nodesMap.entries()).map(([code, coords]) => {
          const p = project(coords.lat, coords.lng, width, height);
          const inPath = highlightedPathNodes.includes(code);
          return (
            <g key={code}>
              <circle
                cx={p.x}
                cy={p.y}
                r={inPath ? 6 : 4.5}
                fill={inPath ? '#22d3ee' : '#0f172a'}
                stroke={inPath ? '#cffafe' : '#64748b'}
                strokeWidth="1.5"
              />
              <text x={p.x} y={p.y + 13} fill="#94a3b8" fontSize="9" fontWeight="600" textAnchor="middle">
                {code}
              </text>
            </g>
          );
        })}

        {/* Facilities */}
        {facilities.map((fac) => {
          const p = project(fac.latitude, fac.longitude, width, height);
          return (
            <g key={fac.id}>
              <rect
                x={p.x - 6}
                y={p.y - 18}
                width="12"
                height="12"
                rx="2"
                fill={fac.facilityType === 'HOSPITAL' ? '#ef4444' : '#38bdf8'}
                stroke="#0f172a"
                strokeWidth="1.5"
              />
              <text x={p.x} y={p.y - 22} fill="#e2e8f0" fontSize="9" fontWeight="600" textAnchor="middle">
                {fac.code}
              </text>
            </g>
          );
        })}

        {/* Resources */}
        {resources.map((res) => {
          const p = project(res.latitude, res.longitude, width, height);
          return (
            <g key={res.id}>
              <polygon
                points={`${p.x},${p.y - 6} ${p.x + 6},${p.y + 5} ${p.x - 6},${p.y + 5}`}
                fill={res.status === 'AVAILABLE' ? '#10b981' : '#a855f7'}
                stroke="#0f172a"
                strokeWidth="1"
              />
            </g>
          );
        })}

        {/* Incidents */}
        {incidents.map((inc, idx) => {
          const p = project(inc.latitude, inc.longitude, width, height);
          const drawX = p.external ? 520 : p.x;
          const drawY = p.external ? 26 + (idx % 4) * 20 : p.y;
          return (
            <g key={inc.id}>
              <circle cx={drawX} cy={drawY} r="7" fill="#f43f5e" fillOpacity="0.35" stroke="#fb7185" strokeWidth="1.5" />
              <circle cx={drawX} cy={drawY} r="3" fill="#f43f5e" />
              <text x={drawX + 9} y={drawY + 3} fill="#fda4af" fontSize="9" fontWeight="700">
                {p.external ? `${inc.trackingCode} (GPS)` : inc.trackingCode}
              </text>
            </g>
          );
        })}

        {/* Selected Coordinate Pin */}
        {selectedCoords && (
          <g>
            {(() => {
              const p = project(selectedCoords.lat, selectedCoords.lng, width, height);
              return (
                <>
                  <circle cx={p.x} cy={p.y} r="8" fill="none" stroke="#22d3ee" strokeWidth="2" />
                  <circle cx={p.x} cy={p.y} r="3" fill="#22d3ee" />
                </>
              );
            })()}
          </g>
        )}
      </svg>
    </div>
  );
}
