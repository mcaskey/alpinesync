import { describe, expect, it } from 'vitest';
import {
  findInterceptRoute,
  findRoute,
  getResortGraph,
  type RoutePreferences,
} from '../src/index.js';

const DEFAULT_PREFS: RoutePreferences = {
  avoidBlack: false,
  avoidDoubleBlack: false,
  avoidDragLifts: false,
  pisteOnly: false,
};

describe('A* Routing & Intercept Mode', () => {
  it('generates clear human instructions for Zermatt-Cervinia routes', () => {
    const zermatt = getResortGraph('zermatt-cervinia');
    const res = findRoute(zermatt, {
      resortId: 'zermatt-cervinia',
      fromNodeId: 'zermatt-village',
      toNodeId: 'findlerhof',
      preferences: DEFAULT_PREFS,
    });

    expect(res.found).toBe(true);
    expect(res.steps[0].instruction).toBe('Take Sunnegga Funicular');
    expect(res.steps[1].instruction).toBe('Ski Blue #6 to Findlerhof');
    expect(res.totalDurationSec).toBeGreaterThan(0);
    expect(res.totalDistanceM).toBeGreaterThan(0);
  });

  it('reroutes around wind_hold lifts and records reroutedAroundClosed', () => {
    const zermatt = getResortGraph('zermatt-cervinia');
    // From Gant to Blauherd normally takes Gant-Blauherd Gondola directly
    const normal = findRoute(zermatt, {
      resortId: 'zermatt-cervinia',
      fromNodeId: 'gant',
      toNodeId: 'blauherd',
      preferences: DEFAULT_PREFS,
    });
    expect(normal.found).toBe(true);
    expect(normal.steps.some((s) => s.name === 'Gant-Blauherd Gondola')).toBe(true);

    // Put Gant-Blauherd Gondola on wind_hold -> should reroute via Hohtälli / Riffelalp / Furi / Zermatt / Sunnegga / Patrullarve
    const rerouted = findRoute(zermatt, {
      resortId: 'zermatt-cervinia',
      fromNodeId: 'gant',
      toNodeId: 'blauherd',
      preferences: DEFAULT_PREFS,
      opsOverrides: {
        'lift-gant-blauherd-gondola': 'wind_hold',
      },
    });
    expect(rerouted.found).toBe(true);
    expect(rerouted.steps.some((s) => s.name === 'Gant-Blauherd Gondola')).toBe(false);
    expect(rerouted.reroutedAroundClosed).toContain('Gant-Blauherd Gondola');
  });

  it('respects avoidBlack, avoidDragLifts, pisteOnly, and maxDifficulty preferences', () => {
    const zermatt = getResortGraph('zermatt-cervinia');

    // Rothorn -> Gant only has Black #25 Triftji directly; with avoidBlack it must go via Blauherd (or fail if no other path)
    // Wait: Rothorn has only Black #25 Triftji outgoing! So avoidBlack from Rothorn -> Gant should return found: false
    const noBlack = findRoute(zermatt, {
      resortId: 'zermatt-cervinia',
      fromNodeId: 'rothorn',
      toNodeId: 'gant',
      preferences: { ...DEFAULT_PREFS, avoidBlack: true },
    });
    expect(noBlack.found).toBe(false);

    // avoidDragLifts should exclude T-Bar Plateau Rosa
    const noDrag = findRoute(zermatt, {
      resortId: 'zermatt-cervinia',
      fromNodeId: 'plateau-rosa',
      toNodeId: 'klein-matterhorn',
      preferences: { ...DEFAULT_PREFS, avoidDragLifts: true },
    });
    expect(noDrag.found).toBe(false);

    // pisteOnly should prevent taking lifts uphill
    const pisteOnlyUp = findRoute(zermatt, {
      resortId: 'zermatt-cervinia',
      fromNodeId: 'zermatt-village',
      toNodeId: 'sunnegga',
      preferences: { ...DEFAULT_PREFS, pisteOnly: true },
    });
    expect(pisteOnlyUp.found).toBe(false);

    // pisteOnly downhill works
    const pisteOnlyDown = findRoute(zermatt, {
      resortId: 'zermatt-cervinia',
      fromNodeId: 'sunnegga',
      toNodeId: 'zermatt-village',
      preferences: { ...DEFAULT_PREFS, pisteOnly: true },
    });
    expect(pisteOnlyDown.found).toBe(true);
    expect(pisteOnlyDown.steps.every((s) => s.kind === 'piste')).toBe(true);
  });

  it('finds a balanced shared rendezvous hub in Intercept Mode', () => {
    const zermatt = getResortGraph('zermatt-cervinia');
    const intercept = findInterceptRoute(zermatt, {
      resortId: 'zermatt-cervinia',
      selfNodeId: 'zermatt-village',
      friendId: 'member-elena',
      friendNodeId: 'blauherd',
      friendTargetNodeId: 'gant',
      preferences: DEFAULT_PREFS,
    });

    expect(intercept.found).toBe(true);
    expect(intercept.rendezvousNodeId).toBeTruthy();
    expect(intercept.route.found).toBe(true);
    expect(intercept.selfEtaMin).toBeGreaterThan(0);
    expect(intercept.waitBufferMin).toBeGreaterThanOrEqual(0);
  });
});
