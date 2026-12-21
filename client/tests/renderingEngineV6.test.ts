import { describe, expect, it } from 'vitest';
import { buildWinterStyle, type BasemapMode } from '../src/map/winterStyle';
import { buildUserAccuracyPointGeoJson } from '../src/map/squadRoutesEngine';
import { shadeTerrariumSlopePixels } from '../src/map/slopeShaderCore';
import { FrameSmoothnessMonitor } from '../src/lib/frameMonitor';

function encodeTerrariumPixel(elevM: number): [number, number, number] {
  const shifted = elevM + 32768;
  const r = Math.floor(shifted / 256);
  const rem = shifted - r * 256;
  const g = Math.floor(rem);
  const b = Math.min(255, Math.max(0, Math.round((rem - g) * 256)));
  return [r, g, b];
}

function makeSyntheticRampRgba(width: number, height: number, stepMetersPerPixel: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const elev = 2000 + x * stepMetersPerPixel;
      const [r, g, b] = encodeTerrariumPixel(elev);
      const idx = (y * width + x) * 4;
      out[idx] = r;
      out[idx + 1] = g;
      out[idx + 2] = b;
      out[idx + 3] = 255;
    }
  }
  return out;
}

describe('AlpineSync v3.0.0 WebGL2 Rendering Engine', () => {
  it('configures GPU multidirectional hillshade and hypsometric color-relief across basemaps', () => {
    const modes: BasemapMode[] = ['topo', 'night', 'satellite'];
    for (const basemapMode of modes) {
      const style = buildWinterStyle({
        theme: basemapMode === 'night' ? 'dark' : 'light',
        basemapMode,
        is3D: true,
        unitSystem: 'metric',
        offlineMode: false,
        showOnlineTerrain: true,
      });

      const layerMap = new Map(style.layers.map((l) => [l.id, l]));
      const hillshade = layerMap.get('alpine-terrain-hillshade') as {
        source?: string;
        paint?: Record<string, unknown>;
      };
      expect(hillshade).toBeDefined();
      expect(hillshade.source).toBe('hillshade-dem');
      expect(hillshade.paint?.['hillshade-method']).toBe('multidirectional');
      expect(Array.isArray(hillshade.paint?.['hillshade-illumination-direction'])).toBe(true);
      expect((hillshade.paint?.['hillshade-illumination-direction'] as unknown[]).length).toBe(4);
      expect((hillshade.paint?.['hillshade-illumination-altitude'] as unknown[]).length).toBe(4);
      expect((hillshade.paint?.['hillshade-shadow-color'] as unknown[]).length).toBe(4);
      expect((hillshade.paint?.['hillshade-highlight-color'] as unknown[]).length).toBe(4);

      const relief = layerMap.get('alpine-elevation-relief') as {
        type?: string;
        source?: string;
      } | undefined;
      if (basemapMode === 'satellite') {
        expect(relief).toBeUndefined();
      } else {
        expect(relief?.type).toBe('color-relief');
        expect(relief?.source).toBe('hillshade-dem');
      }
    }
  });

  it('switches hillshade cleanly to combined solar mode when sunHourLocal is set', () => {
    const style = buildWinterStyle({
      theme: 'light',
      basemapMode: 'topo',
      is3D: true,
      sunHourLocal: 14.5,
      mountainLatLng: [46.02, 7.75],
      offlineMode: false,
      showOnlineTerrain: true,
    });

    const hillshade = style.layers.find((l) => l.id === 'alpine-terrain-hillshade') as {
      paint?: Record<string, unknown>;
    };
    expect(hillshade.paint?.['hillshade-method']).toBe('combined');
    expect((hillshade.paint?.['hillshade-illumination-direction'] as unknown[]).length).toBe(1);
    expect((hillshade.paint?.['hillshade-illumination-altitude'] as unknown[]).length).toBe(1);
    expect((hillshade.paint?.['hillshade-shadow-color'] as unknown[]).length).toBe(1);
    expect((hillshade.paint?.['hillshade-highlight-color'] as unknown[]).length).toBe(1);
  });

  it('shades Terrarium slope bands accurately for flat, 32°, 40°, and 52° inclines', () => {
    const z = 14;
    const y = 5828; // ~46.0N Zermatt
    const n = Math.pow(2, z);
    const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / n)));
    const mPerPx = ((156543.03392 * Math.cos(latRad)) / n) * (256 / 8);
    const centerIdx = (4 * 8 + 4) * 4;

    const flat = shadeTerrariumSlopePixels(makeSyntheticRampRgba(8, 8, 0), 8, 8, z, y);
    expect(flat[centerIdx + 3]).toBe(0);

    const mod32 = shadeTerrariumSlopePixels(
      makeSyntheticRampRgba(8, 8, Math.tan((32 * Math.PI) / 180) * mPerPx),
      8,
      8,
      z,
      y,
    );
    expect(mod32[centerIdx]).toBe(249); // orange 30-35 deg
    expect(mod32[centerIdx + 1]).toBe(115);

    const steep40 = shadeTerrariumSlopePixels(
      makeSyntheticRampRgba(8, 8, Math.tan((40 * Math.PI) / 180) * mPerPx),
      8,
      8,
      z,
      y,
    );
    expect(steep40[centerIdx]).toBe(220); // red 35-45 deg
    expect(steep40[centerIdx + 1]).toBe(38);

    const extreme52 = shadeTerrariumSlopePixels(
      makeSyntheticRampRgba(8, 8, Math.tan((52 * Math.PI) / 180) * mPerPx),
      8,
      8,
      z,
      y,
    );
    expect(extreme52[centerIdx]).toBe(147); // violet >45 deg
    expect(extreme52[centerIdx + 2]).toBe(234);
  });

  it('tracks ProMotion 120Hz cadence and rolling FPS in FrameSmoothnessMonitor', () => {
    const mon = new FrameSmoothnessMonitor({
      profile: 'auto',
      basePixelRatio: 2,
      onStepDownDpr: () => undefined,
    });
    for (let i = 0; i < 12; i++) {
      mon.recordFrameDelta(8.33);
    }
    expect(mon.getEstimatedRefreshHz()).toBe(120);
    expect(mon.getFps()).toBeGreaterThanOrEqual(105);
  });

  it('keeps all draped layers in a single contiguous RTT stack across basemaps, 2D/3D, slope, and 3D buildings', () => {
    const rttTypes = new Set(['background', 'fill', 'line', 'raster', 'hillshade', 'color-relief']);
    const modes: BasemapMode[] = ['topo', 'night', 'satellite'];
    for (const basemapMode of modes) {
      for (const is3D of [true, false]) {
        for (const showSlopeAngle of [true, false]) {
          for (const enable3DBuildings of [true, false]) {
            const style = buildWinterStyle({
              theme: basemapMode === 'night' ? 'dark' : 'light',
              basemapMode,
              is3D,
              showSlopeAngle,
              enable3DBuildings,
              offlineMode: false,
              showOnlineTerrain: true,
            });
            let stacks = 0;
            let inRtt = false;
            for (const layer of style.layers) {
              const isRtt = rttTypes.has(layer.type);
              if (isRtt && !inRtt) {
                stacks += 1;
              }
              inRtt = isRtt;
            }
            expect(
              stacks,
              `Expected 1 RTT stack for ${basemapMode} is3D=${is3D} slope=${showSlopeAngle} b3d=${enable3DBuildings}`,
            ).toBe(1);
          }
        }
      }
    }
  });

  it('excludes non-ski uses (hike, sled, ice_skate) while keeping downhill ski runs', () => {
    const style = buildWinterStyle({
      theme: 'light',
      basemapMode: 'topo',
      is3D: true,
      offlineMode: false,
      showOnlineTerrain: true,
    });
    const downhill = style.layers.find((l) => l.id === 'osm-runs-downhill') as {
      filter?: unknown;
    };
    const filterStr = JSON.stringify(downhill?.filter ?? '');
    expect(filterStr).toContain('hike');
    expect(filterStr).toContain('sled');
    expect(filterStr).toContain('ice_skate');
    expect(filterStr).toContain('downhill');
  });

  it('emits a non-RTT GPS accuracy Point with monotonic zoom-scaled radii', () => {
    const fc = buildUserAccuracyPointGeoJson({ lng: 7.749, lat: 46.022, accuracyM: 32 });
    expect(fc.features).toHaveLength(1);
    expect(fc.features[0]?.geometry.type).toBe('Point');
    const props = fc.features[0]?.properties as {
      accuracyM: number;
      radiusZ10: number;
      radiusZ18: number;
    };
    expect(props.accuracyM).toBe(32);
    expect(props.radiusZ10).toBeGreaterThanOrEqual(1);
    expect(props.radiusZ18).toBeGreaterThan(props.radiusZ10);
  });
});
