import { describe, expect, it } from 'vitest';
import {
  buildCopilotSystemPrompt,
  COPILOT_FUNCTION_DECLARATIONS,
  type CopilotContextSnapshot,
} from '../src/lib/copilotTools';
import { runLocalCopilotFallback } from '../src/lib/copilotLocalFallback';
import {
  downsampleBuffer,
  float32ToPcm16Base64,
  pcm16Base64ToFloat32,
  unlockLivePlaybackContext,
} from '../src/lib/geminiLiveVoice';

function makeContext(): CopilotContextSnapshot {
  return {
    activeMountain: {
      id: 'vail',
      name: 'Vail',
      center: [-106.3742, 39.6061],
      baseElevationM: 2475,
      summitElevationM: 3527,
    },
    weather: {
      snowfall24hCm: 18,
      snowfall72hCm: 34,
      summitTempC: -7,
      windSpeedKmh: 28,
      windDirectionDeg: 270, // West wind -> loads East slopes
      freezingLevelM: 2300,
    },
    activeLayers: {
      showPowderRuns: false,
      showAvalancheLayers: false,
      showAttractions: true,
      is3D: true,
      basemapMode: 'winter',
      compassMode: 'north',
    },
    powderRuns: [
      {
        edgeId: 'run-1',
        name: 'Prima Cornice',
        difficulty: 'double_black',
        score: 88,
        tier: 'prime',
        aspectCardinal: 'N',
        slopeDeg: 34,
        topElevationM: 3420,
        center: [-106.365, 39.612],
      },
      {
        edgeId: 'run-2',
        name: 'Riva Ridge',
        difficulty: 'black',
        score: 74,
        tier: 'prime',
        aspectCardinal: 'NE',
        slopeDeg: 29,
        topElevationM: 3350,
        center: [-106.371, 39.615],
      },
    ],
    localFeatures: [
      {
        id: 'lift-gondola-one',
        name: 'Gondola One',
        kind: 'lift',
        subtitle: 'Base express gondola',
        lat: 39.6398,
        lng: -106.3745,
      },
      {
        id: 'run-born-free',
        name: 'Born Free',
        kind: 'run',
        difficulty: 'blue',
        subtitle: 'Blue cruiser',
        lat: 39.632,
        lng: -106.379,
      },
    ],
    attractions: [
      {
        id: 'attr-1',
        title: 'Blue Sky Tree Stash',
        category: 'powder_stash',
        lat: 39.589,
        lng: -106.351,
        elevation_m: 3390,
        snow_condition: 'Light untracked blower',
      },
    ],
    userPosition: {
      lat: 39.61,
      lng: -106.37,
      elevationM: 3100,
    },
  };
}

describe('geminiLiveVoice PCM16 & resampling helpers', () => {
  it('round-trips Float32 samples through PCM16 LE base64 with clamping', () => {
    const input = new Float32Array([-1.5, -1, -0.5, 0, 0.25, 0.75, 1, 1.5]);
    const b64 = float32ToPcm16Base64(input);
    expect(typeof b64).toBe('string');
    expect(b64.length).toBeGreaterThan(0);

    const decoded = pcm16Base64ToFloat32(b64);
    expect(decoded.length).toBe(input.length);
    expect(decoded[0]).toBeCloseTo(-1, 3);
    expect(decoded[1]).toBeCloseTo(-1, 3);
    expect(decoded[2]).toBeCloseTo(-0.5, 3);
    expect(decoded[3]).toBeCloseTo(0, 4);
    expect(decoded[4]).toBeCloseTo(0.25, 3);
    expect(decoded[5]).toBeCloseTo(0.75, 3);
    expect(decoded[6]).toBeCloseTo(1, 3);
    expect(decoded[7]).toBeCloseTo(1, 3);
  });

  it('handles empty PCM16 decode cleanly', () => {
    expect(pcm16Base64ToFloat32('').length).toBe(0);
  });

  it('downsamples 48000 Hz audio cleanly to 16000 Hz', () => {
    const input = new Float32Array(4800);
    for (let i = 0; i < input.length; i += 1) {
      input[i] = Math.sin((2 * Math.PI * 440 * i) / 48000) * 0.5;
    }
    const down = downsampleBuffer(input, 48000, 16000);
    expect(down.length).toBe(1600);
    // Peak amplitude remains bounded
    for (let i = 0; i < down.length; i += 1) {
      expect(Math.abs(down[i])).toBeLessThanOrEqual(0.55);
    }
  });

  it('returns original buffer when inputRate <= outputRate', () => {
    const input = new Float32Array([0.1, -0.2, 0.3]);
    expect(downsampleBuffer(input, 16000, 16000)).toBe(input);
    expect(downsampleBuffer(input, 8000, 16000)).toBe(input);
    expect(downsampleBuffer(new Float32Array(0), 48000, 16000).length).toBe(0);
  });
});

describe('copilotTools declarations & system prompt', () => {
  it('defines all 8 Gemini v1beta function declarations', () => {
    const names = COPILOT_FUNCTION_DECLARATIONS.map((d) => d.name);
    expect(names).toEqual([
      'set_map_layers',
      'get_powder_report',
      'search_places_and_navigate',
      'fly_to_location',
      'switch_mountain',
      'get_mountain_status',
      'open_app_panel',
      'clear_route',
    ]);
    for (const decl of COPILOT_FUNCTION_DECLARATIONS) {
      expect(decl.parameters.type).toBe('OBJECT');
      expect(decl.description.length).toBeGreaterThan(10);
    }
  });

  it('builds a grounded system prompt from CopilotContextSnapshot', () => {
    const prompt = buildCopilotSystemPrompt(makeContext());
    expect(prompt).toContain('Vail');
    expect(prompt).toContain('Prima Cornice');
    expect(prompt).toContain('18cm');
    expect(prompt).toContain('search_places_and_navigate');
  });
});

describe('copilotLocalFallback offline engine', () => {
  it('handles powder queries by enabling powder layer and listing top runs', () => {
    const res = runLocalCopilotFallback('Where is the fresh snow stash today?', makeContext());
    expect(res.provider).toBe('offline-engine');
    expect(res.actions).toContainEqual(
      expect.objectContaining({ type: 'set_map_layers', showPowderRuns: true }),
    );
    expect(res.actions).toContainEqual(
      expect.objectContaining({ type: 'highlight_powder', runIds: ['run-1', 'run-2'] }),
    );
    expect(res.powderRuns.length).toBe(2);
    expect(res.reply).toContain('Prima Cornice');
  });

  it('handles avalanche queries with slope legend and wind-loading aspect warning', () => {
    const res = runLocalCopilotFallback('Show steep avalanche slope angle terrain', makeContext());
    expect(res.actions).toContainEqual(
      expect.objectContaining({ type: 'set_map_layers', showAvalancheLayers: true }),
    );
    expect(res.avalancheBrief).toBeDefined();
    expect(res.avalancheBrief?.slopeScale).toHaveLength(4);
    expect(res.avalancheBrief?.windAspectWarning).toContain('loads E-facing leeward slopes');
  });

  it('executes BOTH powder and avalanche layer toggles on combined prompts', () => {
    const res = runLocalCopilotFallback(
      'Show me where the powder is at today, and show the avalanche layers',
      makeContext(),
    );
    expect(res.actions).toContainEqual(
      expect.objectContaining({
        type: 'set_map_layers',
        showPowderRuns: true,
        showAvalancheLayers: true,
      }),
    );
    expect(res.powderRuns.length).toBe(2);
    expect(res.avalancheBrief).toBeDefined();
  });

  it('handles 3D/2D, basemap, compass, squad overlays, and clear route', () => {
    const ctx = makeContext();

    const r3d = runLocalCopilotFallback('Switch to 2D satellite map with heading compass', ctx);
    expect(r3d.actions).toContainEqual(
      expect.objectContaining({
        type: 'set_map_layers',
        is3D: false,
        basemapMode: 'satellite',
        compassMode: 'heading',
      }),
    );

    const rSquad = runLocalCopilotFallback('Enable squad heatmap and auto-routes', ctx);
    expect(rSquad.actions).toContainEqual(
      expect.objectContaining({
        type: 'set_map_layers',
        squadHeatmap: true,
        autoRoutes: true,
      }),
    );

    const rClear = runLocalCopilotFallback('Clear route now', ctx);
    expect(rClear.actions).toContainEqual({ type: 'clear_route' });
  });

  it('handles open panel intents (sos, channels, add_attraction, downloads)', () => {
    const ctx = makeContext();
    expect(runLocalCopilotFallback('Open SOS panel', ctx).actions).toContainEqual({
      type: 'open_panel',
      panel: 'sos',
    });
    expect(runLocalCopilotFallback('Open channels', ctx).actions).toContainEqual({
      type: 'open_panel',
      panel: 'channels',
    });
    expect(runLocalCopilotFallback('Open add attraction', ctx).actions).toContainEqual({
      type: 'open_panel',
      panel: 'add_attraction',
    });
    expect(runLocalCopilotFallback('Open downloads', ctx).actions).toContainEqual({
      type: 'open_panel',
      panel: 'downloads',
    });
  });

  it('matches local features and community attractions for navigation', () => {
    const ctx = makeContext();
    const resFeature = runLocalCopilotFallback('Navigate to Gondola One', ctx);
    expect(resFeature.actions).toContainEqual(
      expect.objectContaining({
        type: 'navigate_to',
        targetName: 'Gondola One',
        lat: 39.6398,
        lng: -106.3745,
      }),
    );
    expect(resFeature.places[0]?.name).toBe('Gondola One');

    const resAttr = runLocalCopilotFallback('Take me to Blue Sky Tree Stash', ctx);
    expect(resAttr.actions).toContainEqual(
      expect.objectContaining({
        type: 'navigate_to',
        targetName: 'Blue Sky Tree Stash',
      }),
    );
  });

  it('safely returns null from unlockLivePlaybackContext outside a browser DOM', () => {
    expect(unlockLivePlaybackContext()).toBeNull();
  });
});
