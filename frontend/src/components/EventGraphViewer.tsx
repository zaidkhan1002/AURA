import React, { useMemo, useState } from 'react';
import type { EventGraphEdgeRecord, EventGraphNodeRecord } from '../types/aura';

interface EventGraphViewerProps {
  nodes: EventGraphNodeRecord[];
  edges: EventGraphEdgeRecord[];
}

const NODE_COLORS: Record<string, { fill: string; stroke: string }> = {
  INCIDENT: { fill: '#be123c', stroke: '#fb7185' },
  ROAD: { fill: '#b45309', stroke: '#fbbf24' },
  HOSPITAL: { fill: '#991b1b', stroke: '#f87171' },
  SHELTER: { fill: '#0369a1', stroke: '#38bdf8' },
  RESOURCE: { fill: '#047857', stroke: '#34d399' },
  INFRASTRUCTURE: { fill: '#4338ca', stroke: '#818cf8' },
  CIVIC_SERVICE: { fill: '#0f766e', stroke: '#2dd4bf' },
};

export function EventGraphViewer({ nodes, edges }: EventGraphViewerProps) {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const width = 660;
  const height = 340;

  const positions = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    const lanes: string[][] = [
      ['INCIDENT'],
      ['ROAD'],
      ['HOSPITAL', 'SHELTER', 'INFRASTRUCTURE', 'CIVIC_SERVICE', 'RESOURCE'],
    ];

    lanes.forEach((types, laneIdx) => {
      const laneNodes = nodes.filter((n) => types.includes(n.nodeType));
      const x = laneIdx === 0 ? 100 : laneIdx === 1 ? 330 : 560;
      const stepY = height / (laneNodes.length + 1);
      laneNodes.forEach((n, idx) => {
        map.set(n.id, { x, y: (idx + 1) * stepY });
      });
    });

    // Fallback for any uncategorized node types
    nodes.forEach((n, idx) => {
      if (!map.has(n.id)) {
        map.set(n.id, { x: 330, y: 30 + (idx % 8) * 35 });
      }
    });
    return map;
  }, [nodes]);

  const activeEdges = edges.filter((e) => e.status === 'ACTIVE');
  const selectedNode = nodes.find((n) => n.id === selectedNodeId) || null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <span>Click any node to highlight its connected dependency chain</span>
        <div className="flex flex-wrap gap-2">
          {Object.entries(NODE_COLORS).map(([type, c]) => (
            <span key={type} className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: c.stroke }} />
              {type}
            </span>
          ))}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full rounded-lg bg-slate-950 border border-slate-800"
      >
        <defs>
          <marker id="arrow" viewBox="0 0 10 10" refX="14" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b" />
          </marker>
          <marker id="arrow-hi" viewBox="0 0 10 10" refX="14" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#22d3ee" />
          </marker>
        </defs>

        {activeEdges.map((edge) => {
          const p1 = positions.get(edge.fromNodeId);
          const p2 = positions.get(edge.toNodeId);
          if (!p1 || !p2) return null;
          const highlighted =
            selectedNodeId && (edge.fromNodeId === selectedNodeId || edge.toNodeId === selectedNodeId);
          const isAlertEdge = edge.edgeType === 'BLOCKS' || edge.edgeType === 'REDUCES_ACCESS_TO';

          return (
            <g key={edge.id}>
              <line
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke={highlighted ? '#22d3ee' : isAlertEdge ? '#f43f5e' : '#334155'}
                strokeWidth={highlighted ? 2.2 : isAlertEdge ? 1.8 : 1.1}
                strokeOpacity={selectedNodeId && !highlighted ? 0.25 : 0.85}
                markerEnd={highlighted ? 'url(#arrow-hi)' : 'url(#arrow)'}
              />
              {highlighted && (
                <text
                  x={(p1.x + p2.x) / 2}
                  y={(p1.y + p2.y) / 2 - 4}
                  fill="#67e8f9"
                  fontSize="8"
                  textAnchor="middle"
                >
                  {edge.edgeType}
                </text>
              )}
            </g>
          );
        })}

        {nodes.map((node) => {
          const pos = positions.get(node.id);
          if (!pos) return null;
          const colors = NODE_COLORS[node.nodeType] || { fill: '#334155', stroke: '#94a3b8' };
          const isSelected = node.id === selectedNodeId;
          const shortLabel = node.label.length > 22 ? `${node.label.slice(0, 20)}..` : node.label;

          return (
            <g
              key={node.id}
              onClick={() => setSelectedNodeId(isSelected ? null : node.id)}
              className="cursor-pointer"
            >
              <circle
                cx={pos.x}
                cy={pos.y}
                r={isSelected ? 9 : 6.5}
                fill={colors.fill}
                stroke={isSelected ? '#22d3ee' : colors.stroke}
                strokeWidth={isSelected ? 2.5 : 1.5}
              />
              <text
                x={pos.x}
                y={pos.y + 15}
                fill={isSelected ? '#cffafe' : '#cbd5e1'}
                fontSize="8"
                fontWeight={isSelected ? '700' : '500'}
                textAnchor="middle"
              >
                {shortLabel}
              </text>
            </g>
          );
        })}
      </svg>

      {selectedNode && (
        <div className="p-2.5 rounded-lg bg-slate-950 border border-cyan-500/40 text-xs">
          <span className="font-mono text-cyan-300">{selectedNode.nodeKey}</span> —{' '}
          <span className="font-semibold text-white">{selectedNode.label}</span> ({selectedNode.status})
        </div>
      )}
    </div>
  );
}
