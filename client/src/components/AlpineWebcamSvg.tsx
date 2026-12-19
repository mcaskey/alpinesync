import type { WebcamFeed } from '@alpinesync/core';
import { formatElevation, formatSpeed, formatTemp, type UnitSystem } from '../lib/units';

interface AlpineWebcamSvgProps {
  cam: WebcamFeed;
  unitSystem: UnitSystem;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function AlpineWebcamSvg({ cam, unitSystem }: AlpineWebcamSvgProps) {
  const seed = hashSeed(cam.id);
  const peakA = 30 + (seed % 16);
  const peakB = 22 + ((seed >> 4) % 18);
  const peakC = 38 + ((seed >> 8) % 15);
  const ridgeShift = (seed % 28) - 14;

  const isClear = cam.visibility === 'Clear';
  const isPartlyCloudy = cam.visibility === 'Partly Cloudy';
  const isSnowing = cam.visibility === 'Snowing';
  const isLowVis = cam.visibility === 'Low Visibility';

  const skyTop = isClear
    ? '#235789'
    : isPartlyCloudy
      ? '#355D84'
      : isSnowing
        ? '#455465'
        : '#64707D';
  const skyHorizon = isClear
    ? '#8CB3D9'
    : isPartlyCloudy
      ? '#9EB7CE'
      : isSnowing
        ? '#8E9AA8'
        : '#B5BEC7';

  const gradId = `webcam-sky-${cam.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  return (
    <div className="relative overflow-hidden bg-[#243447]">
      <svg
        viewBox="0 0 320 144"
        role="img"
        aria-label={`${cam.name} live mountain webcam view, ${cam.visibility}`}
        className="block h-32 w-full"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={skyTop} />
            <stop offset="68%" stopColor={skyHorizon} />
            <stop offset="100%" stopColor="#DCE4EC" />
          </linearGradient>
        </defs>

        {/* Alpine Sky */}
        <rect x="0" y="0" width="320" height="144" fill={`url(#${gradId})`} />

        {/* Clear or Partly Cloudy Alpine Sun */}
        {(isClear || isPartlyCloudy) && (
          <g>
            <circle cx={256 + ridgeShift * 0.4} cy="32" r="18" fill="#FFF7E0" fillOpacity="0.22" />
            <circle cx={256 + ridgeShift * 0.4} cy="32" r="9.5" fill="#FFFDF5" fillOpacity="0.92" />
          </g>
        )}

        {/* Distant High Glacier Range */}
        <polygon
          points={`0,104 48,${peakA + 18} 96,82 ${148 + ridgeShift},${peakB} 206,78 262,${peakC + 10} 320,96 320,144 0,144`}
          fill="#4A5B6E"
          fillOpacity={isLowVis ? '0.55' : '0.85'}
        />

        {/* Sunlit Windward Snowpack Facets */}
        <polygon
          points={`48,${peakA + 18} 76,86 24,96`}
          fill="#F4F7FA"
          fillOpacity={isLowVis ? '0.62' : '0.94'}
        />
        <polygon
          points={`${148 + ridgeShift},${peakB} ${188 + ridgeShift * 0.5},82 ${142 + ridgeShift * 0.6},88`}
          fill="#F7FAFC"
          fillOpacity={isLowVis ? '0.68' : '0.96'}
        />
        <polygon
          points={`262,${peakC + 10} 298,92 254,92`}
          fill="#EEF3F8"
          fillOpacity={isLowVis ? '0.6' : '0.9'}
        />

        {/* Shadowed Leeward Granite Ridge */}
        <polygon
          points={`${148 + ridgeShift},${peakB} ${142 + ridgeShift * 0.6},88 ${104 + ridgeShift * 0.3},84`}
          fill="#2B3948"
          fillOpacity={isLowVis ? '0.45' : '0.82'}
        />

        {/* Partly Cloudy Lenticular Cloud Bank */}
        {isPartlyCloudy && (
          <g fill="#FFFFFF" fillOpacity="0.72">
            <rect x="34" y="34" width="84" height="12" rx="6" />
            <rect x="52" y="28" width="52" height="11" rx="5.5" />
            <rect x="196" y="42" width="76" height="10" rx="5" fillOpacity="0.58" />
          </g>
        )}

        {/* Foreground Groomed Glacier Saddle & Piste Trace */}
        <path
          d="M 0 112 Q 92 94 184 106 T 320 100 L 320 144 L 0 144 Z"
          fill="#E9EEF4"
        />
        <path
          d="M 0 124 Q 112 108 220 120 T 320 116 L 320 144 L 0 144 Z"
          fill="#F6F8FB"
        />
        <path
          d={`M ${146 + ridgeShift * 0.5} 88 Q 164 106 134 122 T 176 142`}
          fill="none"
          stroke="#BFD0E2"
          strokeWidth="2"
          strokeDasharray="4 3"
        />

        {/* Snowing Crystal Particles */}
        {isSnowing && (
          <g fill="#FFFFFF" fillOpacity="0.88">
            <circle cx="36" cy="26" r="1.8" />
            <circle cx="78" cy="48" r="1.5" />
            <circle cx="116" cy="22" r="2" />
            <circle cx="154" cy="54" r="1.6" />
            <circle cx="196" cy="30" r="1.9" />
            <circle cx="234" cy="60" r="1.5" />
            <circle cx="278" cy="28" r="1.8" />
            <circle cx="62" cy="82" r="1.7" />
            <circle cx="176" cy="86" r="1.8" />
            <circle cx="256" cy="84" r="1.6" />
          </g>
        )}

        {/* Low Visibility Valley Fog Veil */}
        {isLowVis && (
          <g>
            <rect x="0" y="54" width="320" height="24" fill="#E6ECF2" fillOpacity="0.52" />
            <rect x="0" y="82" width="320" height="28" fill="#EEF2F6" fillOpacity="0.66" />
          </g>
        )}

        {/* Crisp Camera Readout Stamp */}
        <rect x="8" y="8" width="96" height="20" rx="6" fill="#101418" fillOpacity="0.72" />
        <circle
          cx="17"
          cy="18"
          r="3"
          fill={isLowVis ? '#B4690E' : '#1F7A4C'}
        />
        <text
          x="25"
          y="21.5"
          fill="#F4F6F9"
          fontSize="10"
          fontWeight="600"
          fontFamily="var(--font-sans)"
        >
          {cam.visibility}
        </text>

        <rect x="232" y="8" width="80" height="20" rx="6" fill="#101418" fillOpacity="0.72" />
        <text
          x="272"
          y="21.5"
          textAnchor="middle"
          fill="#F4F6F9"
          fontSize="10"
          fontWeight="600"
          fontFamily="var(--font-mono)"
        >
          {formatElevation(cam.elevationM, unitSystem)}
        </text>

        <rect x="8" y="116" width="304" height="20" rx="6" fill="#101418" fillOpacity="0.74" />
        <text
          x="16"
          y="129.5"
          fill="#F4F6F9"
          fontSize="10"
          fontFamily="var(--font-mono)"
        >
          {formatTemp(cam.tempC, unitSystem)} · Wind {formatSpeed(cam.windKmh, unitSystem)}
        </text>
        <text
          x="304"
          y="129.5"
          textAnchor="end"
          fill="#D5DCE4"
          fontSize="9.5"
          fontFamily="var(--font-mono)"
        >
          {cam.updatedAt}
        </text>
      </svg>
    </div>
  );
}
