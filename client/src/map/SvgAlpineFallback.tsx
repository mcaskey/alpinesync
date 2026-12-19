import React, { useEffect, useMemo, useState } from 'react';
import type { AlpineMapStageProps, MountainPoi, WaitBadge } from '@alpinesync/core';
import { PISTE_COLORS } from './geojsonBuilders';
import { formatMarkerElevation } from './markerElements';

const WAIT_DOT_COLORS: Record<WaitBadge, string> = {
  '<5m': '#1F7A4C',
  '10m': '#B4690E',
  '20m+': '#B91C1C',
};

const POI_DOT_COLORS: Record<MountainPoi['kind'], string> = {
  restaurant: '#1F7A4C',
  patrol: '#B91C1C',
  restroom: '#4A525C',
  viewpoint: '#1D5FA8',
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

function buildSvgLiftTicks(
  coords: [number, number][],
  bounds: [number, number, number, number],
  width: number,
  height: number,
): Array<{ x1: number; y1: number; x2: number; y2: number; terminal: boolean }> {
  if (coords.length < 2) return [];
  const pts = coords.map(([lng, lat]) => projectPoint(lng, lat, bounds, width, height));
  const segs: Array<{ from: [number, number]; to: [number, number]; len: number; start: number }> = [];
  let total = 0;

  for (let i = 0; i < pts.length - 1; i++) {
    const dx = pts[i + 1][0] - pts[i][0];
    const dy = pts[i + 1][1] - pts[i][1];
    const len = Math.hypot(dx, dy);
    if (len > 0.5) {
      segs.push({ from: pts[i], to: pts[i + 1], len, start: total });
      total += len;
    }
  }
  if (total < 12 || segs.length === 0) return [];

  const sampleTick = (fraction: number, halfPx: number, terminal: boolean) => {
    const target = fraction * total;
    const seg = segs.find((s) => target <= s.start + s.len) ?? segs[segs.length - 1];
    const t = Math.max(0, Math.min(1, (target - seg.start) / seg.len));
    const cx = seg.from[0] + (seg.to[0] - seg.from[0]) * t;
    const cy = seg.from[1] + (seg.to[1] - seg.from[1]) * t;
    const nx = -(seg.to[1] - seg.from[1]) / seg.len;
    const ny = (seg.to[0] - seg.from[0]) / seg.len;
    return {
      x1: cx - nx * halfPx,
      y1: cy - ny * halfPx,
      x2: cx + nx * halfPx,
      y2: cy + ny * halfPx,
      terminal,
    };
  };

  const ticks = [sampleTick(0.04, 5.5, true), sampleTick(0.96, 5.5, true)];
  const count = Math.max(3, Math.min(10, Math.round(total / 34)));
  for (let i = 1; i <= count; i++) {
    ticks.push(sampleTick(0.1 + (i / (count + 1)) * 0.8, 3.8, false));
  }
  return ticks;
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
  selectedEdgeId,
  unitSystem = 'metric',
  onSelectNode,
  onSelectEdge,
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
    const anchors =
      graph.peaks.length > 0 ? graph.peaks : [{ ...graph.nodes[0], name: graph.summary.name }];
    return anchors.slice(0, 4).flatMap((anchor, aIdx) =>
      [0.18, 0.32, 0.48, 0.66, 0.86, 1.04].map((scale, idx) => {
        const [cx, cy] = projectPoint(anchor.lng, anchor.lat, bounds, width, height);
        const rx = 142 * scale * (1 + (aIdx % 2) * 0.15);
        const ry = 106 * scale;
        return {
          key: `${aIdx}-${idx}`,
          cx,
          cy,
          rx,
          ry,
          major: idx % 2 === 0,
          isForest: scale >= 1.0,
          isGlacier: scale <= 0.2,
        };
      }),
    );
  }, [graph.peaks, graph.nodes, graph.summary.name, bounds]);

  const selectedEdge = useMemo(
    () => (selectedEdgeId ? graph.edges.find((e) => e.id === selectedEdgeId) ?? null : null),
    [graph.edges, selectedEdgeId],
  );

  const replayPt =
    replayTrack && replayTrack.length > 0
      ? replayTrack[Math.max(0, Math.min(replayIndex, replayTrack.length - 1))]
      : null;

  return (
    <div
      className="relative w-full h-full overflow-hidden select-none bg-[var(--color-bg-canvas)] text-[var(--color-ink-primary)]"
      data-testid="alpine-map-svg-fallback"
      data-stage="true"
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
              <stop offset="0%" stopColor={isDark ? '#1E314C' : '#FFFFFF'} stopOpacity="0.86" />
              <stop offset="100%" stopColor={isDark ? '#0F1318' : '#E3ECF5'} stopOpacity="0.24" />
            </radialGradient>
          </defs>

          <rect width={width} height={height} fill="url(#alpine-glow)" />

          {/* Procedural sub-alpine forest skirts, contours & summit glacier bands */}
          {contourRings.map((ring) => (
            <ellipse
              key={ring.key}
              cx={ring.cx}
              cy={ring.cy}
              rx={ring.rx}
              ry={ring.ry}
              fill={
                ring.isForest
                  ? isDark
                    ? 'rgba(18, 35, 37, 0.44)'
                    : 'rgba(212, 228, 218, 0.46)'
                  : ring.isGlacier
                    ? isDark
                      ? 'rgba(68, 148, 248, 0.16)'
                      : 'rgba(186, 218, 252, 0.34)'
                    : isDark
                      ? 'rgba(30, 49, 76, 0.14)'
                      : 'rgba(255, 255, 255, 0.28)'
              }
              stroke={
                ring.isGlacier
                  ? isDark
                    ? 'rgba(130, 196, 255, 0.34)'
                    : 'rgba(56, 112, 174, 0.36)'
                  : ring.major
                    ? isDark
                      ? 'rgba(154, 198, 244, 0.28)'
                      : 'rgba(56, 88, 124, 0.32)'
                    : isDark
                      ? 'rgba(126, 166, 216, 0.14)'
                      : 'rgba(84, 115, 150, 0.18)'
              }
              strokeDasharray={ring.isGlacier ? '5 3' : undefined}
              strokeWidth={ring.major ? 1.4 : 0.95}
            />
          ))}

          {/* Selected Edge Halo */}
          {selectedEdge && (
            <polyline
              points={toPolylinePoints(selectedEdge.coordinates, bounds, width, height)}
              fill="none"
              stroke={isDark ? '#F4F6F9' : '#1D5FA8'}
              strokeWidth={13}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={isDark ? 0.5 : 0.4}
            />
          )}

          {/* Pistes + 16px touch hit corridor */}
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
                    stroke={isDark ? 'rgba(15, 19, 24, 0.88)' : 'rgba(255, 255, 255, 0.92)'}
                    strokeWidth={6}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={isClosed ? 0.35 : 0.88}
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
                  <polyline
                    points={pts}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={16}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="cursor-pointer"
                    onClick={() => onSelectEdge?.(edge.id)}
                  />
                </g>
              );
            })}

          {/* Lifts + mechanical cable cross-ticks + 16px touch hit corridor */}
          {graph.edges
            .filter((e) => e.kind === 'lift')
            .map((edge) => {
              const status = opsOverrides[edge.id] ?? edge.status;
              const pts = toPolylinePoints(edge.coordinates, bounds, width, height);
              const ticks = buildSvgLiftTicks(edge.coordinates, bounds, width, height);
              const stroke =
                status === 'wind_hold'
                  ? '#B4690E'
                  : status === 'closed'
                    ? '#94A3B8'
                    : isDark
                      ? '#CBD5E1'
                      : '#1E293B';
              const opacity = status === 'closed' ? 0.42 : 0.92;
              return (
                <g key={edge.id}>
                  <polyline
                    points={pts}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={2.3}
                    strokeDasharray={status === 'open' ? undefined : '5 4'}
                    opacity={opacity}
                  />
                  {ticks.map((tick, tIdx) => (
                    <line
                      key={`${edge.id}-tick-${tIdx}`}
                      x1={tick.x1}
                      y1={tick.y1}
                      x2={tick.x2}
                      y2={tick.y2}
                      stroke={stroke}
                      strokeWidth={tick.terminal ? 2.6 : 1.8}
                      strokeLinecap="round"
                      opacity={opacity}
                    />
                  ))}
                  <polyline
                    points={pts}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={16}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="cursor-pointer"
                    onClick={() => onSelectEdge?.(edge.id)}
                  />
                </g>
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
                    stroke={isDark ? '#4A8FE7' : '#1D5FA8'}
                    strokeWidth={isStep ? 5.2 : 3.8}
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
                  stroke="#1F7A4C"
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
                stroke={isDark ? 'rgba(74, 143, 231, 0.32)' : 'rgba(29, 95, 168, 0.28)'}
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
                  stroke={isDark ? '#4A8FE7' : '#1D5FA8'}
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
                  {peak.name} · {formatMarkerElevation(peak.elevationM, unitSystem)}
                </text>
              </g>
            );
          })}

          {/* Clickable Station Nodes */}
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
                  fill={isDark ? '#1E252F' : '#FFFFFF'}
                  stroke={isDark ? '#F4F6F9' : '#101418'}
                  strokeWidth={1.8}
                />
                {isSummit && (
                  <text
                    y={-9}
                    textAnchor="middle"
                    fontSize={9.5}
                    fontWeight={600}
                    fill={isDark ? '#F4F6F9' : '#101418'}
                  >
                    {node.name}
                  </text>
                )}
              </g>
            );
          })}

          {/* Lift Wait Badges (Wayfind monochrome pill + 7px dot) */}
          {Object.values(waitEstimates).map((est) => {
            const liftEdge = graph.edges.find((e) => e.id === est.liftId);
            const baseNode = liftEdge ? nodeMap.get(liftEdge.fromNodeId) : undefined;
            if (!baseNode) return null;
            const [x, y] = projectPoint(baseNode.lng, baseNode.lat, bounds, width, height);
            return (
              <g
                key={`wait-${est.liftId}`}
                transform={`translate(${x + 16},${y - 12})`}
                className="cursor-pointer"
                onClick={() => onSelectNode?.(baseNode.id)}
              >
                <rect
                  x={-20}
                  y={-9}
                  width={42}
                  height={18}
                  rx={9}
                  fill={isDark ? '#171C23' : '#FFFFFF'}
                  stroke={isDark ? 'rgba(244,246,249,0.2)' : 'rgba(16,20,24,0.14)'}
                />
                <circle cx={-12} cy={0} r={3.2} fill={WAIT_DOT_COLORS[est.badge]} />
                <text
                  x={4}
                  y={3.5}
                  textAnchor="middle"
                  fontSize={9}
                  fontWeight={700}
                  fill={isDark ? '#F4F6F9' : '#101418'}
                >
                  {est.badge}
                </text>
              </g>
            );
          })}

          {/* POIs (Wayfind monochrome + semantic dot) */}
          {graph.pois.map((poi) => {
            const [x, y] = projectPoint(poi.lng, poi.lat, bounds, width, height);
            const isSelected = selectedPoiId === poi.id;
            const fill = isSelected
              ? isDark
                ? '#F4F6F9'
                : '#101418'
              : isDark
                ? '#171C23'
                : '#FFFFFF';
            return (
              <g
                key={poi.id}
                transform={`translate(${x},${y})`}
                className="cursor-pointer"
                onClick={() => onSelectPoi?.(poi)}
              >
                <circle
                  r={isSelected ? 9.5 : 7.5}
                  fill={fill}
                  stroke={isDark ? 'rgba(244,246,249,0.3)' : 'rgba(16,20,24,0.18)'}
                  strokeWidth={1.5}
                />
                <circle r={3.3} fill={POI_DOT_COLORS[poi.kind] ?? '#4A525C'} />
              </g>
            );
          })}

          {/* Meetup Pins (Wayfind ink/ivory plate) */}
          {meetupPins.map((pin) => {
            const [x, y] = projectPoint(pin.lng, pin.lat, bounds, width, height);
            return (
              <g
                key={pin.id}
                transform={`translate(${x},${y})`}
                className="cursor-pointer"
                onClick={() => onSelectNode?.(pin.nodeId)}
              >
                <circle
                  r={7}
                  fill={isDark ? '#F4F6F9' : '#101418'}
                  stroke={isDark ? '#101418' : '#FFFFFF'}
                  strokeWidth={1.8}
                />
                <circle r={3} fill="#B4690E" />
                <text
                  y={-11}
                  textAnchor="middle"
                  fontSize={10}
                  fontWeight={700}
                  fill={isDark ? '#F4F6F9' : '#101418'}
                >
                  Meet · {pin.label}
                </text>
              </g>
            );
          })}

          {/* Group Members (Wayfind monochrome medallion) */}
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
                  <polygon
                    points="0,-20 6.5,-7 -6.5,-7"
                    fill={isDark ? '#F4F6F9' : '#101418'}
                    opacity={0.22}
                  />
                </g>
                <circle
                  r={10}
                  fill={isDark ? '#F4F6F9' : '#101418'}
                  stroke={isDark ? '#101418' : '#FFFFFF'}
                  strokeWidth={2}
                />
                <text
                  y={3.5}
                  textAnchor="middle"
                  fontSize={9}
                  fontWeight={700}
                  fill={isDark ? '#101418' : '#F9FAFB'}
                >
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
                <polygon
                  points="0,-20 7,-6 -7,-6"
                  fill={isDark ? 'rgba(244, 246, 249, 0.24)' : 'rgba(16, 20, 24, 0.20)'}
                />
              </g>
              <circle r={8} fill="#101418" stroke="#FFFFFF" strokeWidth={2} />
              <circle r={3.8} fill={isDark ? '#4A8FE7' : '#1D5FA8'} />
            </g>
          )}

          {/* Replay Skier Cursor */}
          {replayPt && (
            <g
              transform={`translate(${projectPoint(replayPt.lng, replayPt.lat, bounds, width, height).join(',')})`}
            >
              <g transform={`rotate(${replayPt.bearingDeg})`}>
                <polygon
                  points="0,-16 7,4 0,0 -7,4"
                  fill={isDark ? '#F4F6F9' : '#101418'}
                  stroke={isDark ? '#101418' : '#FFFFFF'}
                  strokeWidth={1.5}
                />
              </g>
            </g>
          )}
        </svg>
      </div>

      {/* Glove-friendly 48px SVG Fallback Zoom Controls */}
      <div className="absolute bottom-24 right-4 flex flex-col gap-1.5 z-10">
        <button
          type="button"
          onClick={() => setZoomScale((s) => Math.min(2.2, Number((s + 0.2).toFixed(2))))}
          className="touch-target w-12 h-12 rounded-xl text-base font-bold shadow border bg-[var(--color-bg-elevated)] text-[var(--color-ink-primary)] border-[var(--color-border-whisper)]"
          aria-label="Zoom in"
        >
          +
        </button>
        <button
          type="button"
          onClick={() => setZoomScale((s) => Math.max(0.8, Number((s - 0.2).toFixed(2))))}
          className="touch-target w-12 h-12 rounded-xl text-base font-bold shadow border bg-[var(--color-bg-elevated)] text-[var(--color-ink-primary)] border-[var(--color-border-whisper)]"
          aria-label="Zoom out"
        >
          -
        </button>
      </div>
    </div>
  );
};
