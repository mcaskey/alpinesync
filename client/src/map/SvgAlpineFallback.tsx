import React, { useEffect, useMemo, useState } from 'react';
import type { AlpineMapStageProps, WaitBadge } from '@alpinesync/core';
import { PISTE_COLORS } from './geojsonBuilders';

const WAIT_BADGE_COLORS: Record<WaitBadge, { bg: string; fg: string }> = {
  '<5m': { bg: '#1F7A4C', fg: '#FFFFFF' },
  '10m': { bg: '#D97706', fg: '#FFFFFF' },
  '20m+': { bg: '#C8352B', fg: '#FFFFFF' },
};

function projectPoint(
  lng: number,
  lat: number,
  bounds: [number, number, number, number],
  width: number,
  height: number,
  pad = 56,
): [number, number] {
  const [minLng, minLat, maxLng, maxLat] = bounds;
  const spanLng = Math.max(0.005, maxLng - minLng);
  const spanLat = Math.max(0.005, maxLat - minLat);
  const x = pad + ((lng - minLng) / spanLng) * (width - pad * 2);
  const y = height - pad - ((lat - minLat) / spanLat) * (height - pad * 2);
  return [x, y];
}

function toPolylinePoints(
  coords: [number, number][],
  bounds: [number, number, number, number],
  width: number,
  height: number,
): string {
  return coords
    .map(([lng, lat]) => {
      const [x, y] = projectPoint(lng, lat, bounds, width, height);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

export const SvgAlpineFallback: React.FC<AlpineMapStageProps> = ({
  graph,
  theme,
  is3D,
  members,
  meetupPins,
  waitEstimates,
  opsOverrides,
  activeRoute,
  activeStepIndex,
  interceptResult,
  replayTrack,
  replayIndex,
  userPosition,
  selectedPoiId,
  onSelectNode,
  onSelectMember,
  onSelectPoi,
  onMapReady,
}) => {
  const [zoomScale, setZoomScale] = useState(1);
  const width = 1000;
  const height = 720;
  const isDark = theme === 'dark';

  useEffect(() => {
    onMapReady?.();
  }, [onMapReady]);

  const bounds = graph.summary.bounds;

  const nodeMap = useMemo(() => {
    const m = new Map<string, (typeof graph.nodes)[number]>();
    for (const n of graph.nodes) m.set(n.id, n);
    return m;
  }, [graph.nodes]);

  const contourRings = useMemo(() => {
    const anchors = graph.peaks.length > 0 ? graph.peaks : [{ ...graph.nodes[0], name: graph.summary.name }];
    return anchors.slice(0, 4).flatMap((anchor, aIdx) =>
      [0.24, 0.42, 0.62, 0.84].map((scale, idx) => {
        const [cx, cy] = projectPoint(anchor.lng, anchor.lat, bounds, width, height);
        const rx = 140 * scale * (1 + (aIdx % 2) * 0.15);
        const ry = 105 * scale;
        return { key: `${aIdx}-${idx}`, cx, cy, rx, ry, major: idx % 2 === 0 };
      }),
    );
  }, [graph.peaks, graph.nodes, graph.summary.name, bounds]);

  const replayPt =
    replayTrack && replayTrack.length > 0
      ? replayTrack[Math.max(0, Math.min(replayIndex, replayTrack.length - 1))]
      : null;

  return (
    <div
      className="relative w-full h-full overflow-hidden select-none"
      style={{
        backgroundColor: isDark ? '#0B1220' : '#EEF3F8',
        color: isDark ? '#E2E8F0' : '#0F172A',
      }}
      data-testid="alpine-map-svg-fallback"
    >
      <div
        className="w-full h-full transition-transform duration-500 ease-out"
        style={{
          transform: is3D
            ? `perspective(1100px) rotateX(34deg) scale(${(zoomScale * 1.06).toFixed(2)})`
            : `scale(${zoomScale.toFixed(2)})`,
          transformOrigin: 'center center',
        }}
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-full"
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label={`${graph.summary.name} Topographic Map`}
        >
          <defs>
            <radialGradient id="alpine-glow" cx="50%" cy="45%" r="60%">
              <stop offset="0%" stopColor={isDark ? '#1E314F' : '#FFFFFF'} stopOpacity="0.85" />
              <stop offset="100%" stopColor={isDark ? '#0B1220' : '#E3ECF5'} stopOpacity="0.2" />
            </radialGradient>
          </defs>

          <rect width={width} height={height} fill="url(#alpine-glow)" />

          {/* Procedural topographic contours */}
          {contourRings.map((ring) => (
            <ellipse
              key={ring.key}
              cx={ring.cx}
              cy={ring.cy}
              rx={ring.rx}
              ry={ring.ry}
              fill={isDark ? 'rgba(30, 49, 79, 0.14)' : 'rgba(255, 255, 255, 0.28)'}
              stroke={
                ring.major
                  ? isDark
                    ? 'rgba(148, 190, 240, 0.24)'
                    : 'rgba(71, 102, 138, 0.26)'
                  : isDark
                    ? 'rgba(125, 165, 215, 0.12)'
                    : 'rgba(92, 122, 156, 0.14)'
              }
              strokeWidth={ring.major ? 1.4 : 0.9}
            />
          ))}

          {/* Pistes */}
          {graph.edges
            .filter((e) => e.kind === 'piste')
            .map((edge) => {
              const status = opsOverrides[edge.id] ?? edge.status;
              const isClosed = status === 'closed' || status === 'wind_hold';
              const color = PISTE_COLORS[edge.difficulty ?? 'blue'];
              const pts = toPolylinePoints(edge.coordinates, bounds, width, height);
              return (
                <g key={edge.id}>
                  <polyline
                    points={pts}
                    fill="none"
                    stroke={isDark ? 'rgba(15, 23, 42, 0.85)' : 'rgba(255, 255, 255, 0.9)'}
                    strokeWidth={6}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={isClosed ? 0.35 : 0.85}
                  />
                  <polyline
                    points={pts}
                    fill="none"
                    stroke={color}
                    strokeWidth={3.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeDasharray={isClosed || edge.difficulty === 'yellow' ? '7 5' : undefined}
                    opacity={isClosed ? 0.42 : 0.95}
                  />
                </g>
              );
            })}

          {/* Lifts */}
          {graph.edges
            .filter((e) => e.kind === 'lift')
            .map((edge) => {
              const status = opsOverrides[edge.id] ?? edge.status;
              const pts = toPolylinePoints(edge.coordinates, bounds, width, height);
              const stroke =
                status === 'wind_hold'
                  ? '#D97706'
                  : status === 'closed'
                    ? '#94A3B8'
                    : isDark
                      ? '#94A3B8'
                      : '#334155';
              return (
                <polyline
                  key={edge.id}
                  points={pts}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={2.4}
                  strokeDasharray={status === 'open' ? undefined : '5 4'}
                  opacity={status === 'closed' ? 0.4 : 0.9}
                />
              );
            })}

          {/* Active Route */}
          {activeRoute?.found &&
            activeRoute.steps.map((step, idx) => {
              const pts = toPolylinePoints(step.coordinates, bounds, width, height);
              const isStep = idx === activeStepIndex;
              return (
                <g key={`route-${step.edgeId}-${idx}`}>
                  <polyline
                    points={pts}
                    fill="none"
                    stroke={isDark ? '#4A8FE7' : '#1D5FA8'}
                    strokeWidth={isStep ? 12 : 9}
                    strokeLinecap="round"
                    opacity={isStep ? 0.35 : 0.22}
                  />
                  <polyline
                    points={pts}
                    fill="none"
                    stroke={isStep ? '#38BDF8' : isDark ? '#60A5FA' : '#1D5FA8'}
                    strokeWidth={isStep ? 5 : 3.8}
                    strokeLinecap="round"
                  />
                </g>
              );
            })}

          {/* Intercept Convergence Path */}
          {interceptResult?.found &&
            interceptResult.route.steps.map((step, idx) => {
              const pts = toPolylinePoints(step.coordinates, bounds, width, height);
              return (
                <polyline
                  key={`intercept-${step.edgeId}-${idx}`}
                  points={pts}
                  fill="none"
                  stroke="#10B981"
                  strokeWidth={4}
                  strokeDasharray="8 5"
                  strokeLinecap="round"
                />
              );
            })}

          {/* Replay Track */}
          {replayTrack && replayTrack.length >= 2 && (
            <>
              <polyline
                points={toPolylinePoints(
                  replayTrack.map((p) => [p.lng, p.lat]),
                  bounds,
                  width,
                  height,
                )}
                fill="none"
                stroke={isDark ? 'rgba(56, 189, 248, 0.3)' : 'rgba(2, 132, 199, 0.28)'}
                strokeWidth={3}
              />
              {replayIndex > 0 && (
                <polyline
                  points={toPolylinePoints(
                    replayTrack.slice(0, replayIndex + 1).map((p) => [p.lng, p.lat]),
                    bounds,
                    width,
                    height,
                  )}
                  fill="none"
                  stroke="#0EA5E9"
                  strokeWidth={4.5}
                  strokeLinecap="round"
                />
              )}
            </>
          )}

          {/* Peaks */}
          {graph.peaks.map((peak) => {
            const [x, y] = projectPoint(peak.lng, peak.lat, bounds, width, height);
            return (
              <g key={peak.name} transform={`translate(${x},${y})`}>
                <polygon points="0,-7 6,5 -6,5" fill={isDark ? '#94A3B8' : '#475569'} />
                <text
                  y={16}
                  textAnchor="middle"
                  fontSize={10}
                  fontWeight={600}
                  fill={isDark ? '#CBD5E1' : '#334155'}
                >
                  {peak.name} · {peak.elevationM}m
                </text>
              </g>
            );
          })}

          {/* Clickable Nodes */}
          {graph.nodes.map((node) => {
            const [x, y] = projectPoint(node.lng, node.lat, bounds, width, height);
            const isSummit = node.kind === 'summit' || node.kind === 'village';
            return (
              <g
                key={node.id}
                transform={`translate(${x},${y})`}
                className="cursor-pointer"
                onClick={() => onSelectNode?.(node.id)}
              >
                <circle
                  r={isSummit ? 5.5 : 4}
                  fill={isDark ? '#1E293B' : '#FFFFFF'}
                  stroke={isDark ? '#60A5FA' : '#1D5FA8'}
                  strokeWidth={1.8}
                />
                {isSummit && (
                  <text
                    y={-9}
                    textAnchor="middle"
                    fontSize={9.5}
                    fontWeight={600}
                    fill={isDark ? '#E2E8F0' : '#1E293B'}
                  >
                    {node.name}
                  </text>
                )}
              </g>
            );
          })}

          {/* Lift Wait Badges */}
          {Object.values(waitEstimates).map((est) => {
            const liftEdge = graph.edges.find((e) => e.id === est.liftId);
            const baseNode = liftEdge ? nodeMap.get(liftEdge.fromNodeId) : undefined;
            if (!baseNode) return null;
            const [x, y] = projectPoint(baseNode.lng, baseNode.lat, bounds, width, height);
            const colors = WAIT_BADGE_COLORS[est.badge];
            return (
              <g
                key={`wait-${est.liftId}`}
                transform={`translate(${x + 14},${y - 12})`}
                className="cursor-pointer"
                onClick={() => onSelectNode?.(baseNode.id)}
              >
                <rect x={-16} y={-9} width={34} height={18} rx={9} fill={colors.bg} />
                <text
                  x={1}
                  y={3.5}
                  textAnchor="middle"
                  fontSize={9.5}
                  fontWeight={700}
                  fill={colors.fg}
                >
                  {est.badge}
                </text>
              </g>
            );
          })}

          {/* POIs */}
          {graph.pois.map((poi) => {
            const [x, y] = projectPoint(poi.lng, poi.lat, bounds, width, height);
            const isSelected = selectedPoiId === poi.id;
            return (
              <g
                key={poi.id}
                transform={`translate(${x},${y})`}
                className="cursor-pointer"
                onClick={() => onSelectPoi?.(poi)}
              >
                <circle
                  r={isSelected ? 10 : 7.5}
                  fill={poi.kind === 'patrol' ? '#C8352B' : '#0F766E'}
                  stroke="#FFFFFF"
                  strokeWidth={2}
                />
                <text y={3} textAnchor="middle" fontSize={8.5} fontWeight={700} fill="#FFFFFF">
                  {poi.kind === 'patrol' ? '+' : poi.kind === 'restaurant' ? 'H' : 'P'}
                </text>
              </g>
            );
          })}

          {/* Meetup Pins */}
          {meetupPins.map((pin) => {
            const [x, y] = projectPoint(pin.lng, pin.lat, bounds, width, height);
            return (
              <g
                key={pin.id}
                transform={`translate(${x},${y})`}
                className="cursor-pointer"
                onClick={() => onSelectNode?.(pin.nodeId)}
              >
                <circle r={12} fill="rgba(245, 158, 11, 0.25)" />
                <circle r={6} fill="#F59E0B" stroke="#FFFFFF" strokeWidth={2} />
                <text
                  y={-12}
                  textAnchor="middle"
                  fontSize={10}
                  fontWeight={700}
                  fill={isDark ? '#FCD34D' : '#B45309'}
                >
                  {pin.label}
                </text>
              </g>
            );
          })}

          {/* Group Members */}
          {members.map((member) => {
            const [x, y] = projectPoint(member.lng, member.lat, bounds, width, height);
            return (
              <g
                key={member.id}
                transform={`translate(${x},${y})`}
                className="cursor-pointer"
                opacity={member.sharingActive ? 1 : 0.48}
                onClick={() => onSelectMember?.(member.id)}
              >
                <g transform={`rotate(${member.heading.bearingDeg})`}>
                  <polygon points="0,-20 7,-7 -7,-7" fill={member.color} opacity={0.45} />
                </g>
                <circle r={10} fill={member.color} stroke="#FFFFFF" strokeWidth={2} />
                <text y={3.5} textAnchor="middle" fontSize={9} fontWeight={700} fill="#FFFFFF">
                  {member.initials}
                </text>
              </g>
            );
          })}

          {/* User GPS Puck */}
          {userPosition && (
            <g
              transform={`translate(${projectPoint(userPosition.lng, userPosition.lat, bounds, width, height).join(',')})`}
            >
              <g transform={`rotate(${userPosition.bearingDeg})`}>
                <polygon points="0,-22 8,-6 -8,-6" fill="rgba(29, 95, 168, 0.35)" />
              </g>
              <circle r={11} fill="rgba(29, 95, 168, 0.22)" />
              <circle r={6.5} fill="#1D5FA8" stroke="#FFFFFF" strokeWidth={2.2} />
            </g>
          )}

          {/* Replay Skier Cursor */}
          {replayPt && (
            <g
              transform={`translate(${projectPoint(replayPt.lng, replayPt.lat, bounds, width, height).join(',')})`}
            >
              <g transform={`rotate(${replayPt.bearingDeg})`}>
                <polygon points="0,-16 7,4 0,0 -7,4" fill="#38BDF8" stroke="#0F172A" strokeWidth={1.5} />
              </g>
            </g>
          )}
        </svg>
      </div>

      {/* Compact SVG Fallback Zoom Controls */}
      <div className="absolute bottom-4 right-4 flex flex-col gap-1 z-10">
        <button
          type="button"
          onClick={() => setZoomScale((s) => Math.min(2.2, Number((s + 0.2).toFixed(2))))}
          className="w-8 h-8 rounded-lg text-sm font-bold shadow border"
          style={{
            backgroundColor: isDark ? 'rgba(15, 23, 42, 0.88)' : 'rgba(255, 255, 255, 0.92)',
            borderColor: isDark ? 'rgba(148, 163, 184, 0.25)' : 'rgba(15, 23, 42, 0.12)',
          }}
          aria-label="Zoom in"
        >
          +
        </button>
        <button
          type="button"
          onClick={() => setZoomScale((s) => Math.max(0.8, Number((s - 0.2).toFixed(2))))}
          className="w-8 h-8 rounded-lg text-sm font-bold shadow border"
          style={{
            backgroundColor: isDark ? 'rgba(15, 23, 42, 0.88)' : 'rgba(255, 255, 255, 0.92)',
            borderColor: isDark ? 'rgba(148, 163, 184, 0.25)' : 'rgba(15, 23, 42, 0.12)',
          }}
          aria-label="Zoom out"
        >
          -
        </button>
      </div>
    </div>
  );
};
