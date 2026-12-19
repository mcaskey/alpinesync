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
  it('generates clear human instructions, pisteMarkerRange, and nextHint for Zermatt-Cervinia routes', () => {
    const zermatt = getResortGraph('zermatt-cervinia');
    const res = findRoute(zermatt, {
      resortId: 'zermatt-cervinia',
      fromNodeId: 'zermatt-village',
      toNodeId: 'findlerhof',
      preferences: DEFAULT_PREFS,
    });

    expect(res.found).toBe(true);
    expect(res.steps).toHaveLength(2);
    expect(res.steps[0].instruction).toBe('Take Sunnegga Funicular');
    expect(res.steps[0].pisteMarkerRange).toBeUndefined();
    expect(res.steps[0].nextHint).toBe('Then: Blue #6 to Findlerhof');
    expect(res.steps[1].instruction).toBe('Ski Blue #6 to Findlerhof');
    expect(res.steps[1].pisteMarkerRange).toMatch(/^Markers 6-01 to 6-\d{2}$/);
    expect(res.steps[1].nextHint).toBeUndefined();
    expect(res.totalDurationSec).toBeGreaterThan(0);
    expect(res.totalDistanceM).toBeGreaterThan(0);
  });

  it('reroutes around wind_hold lifts and records reroutedAroundClosed', () => {
    const zermatt = getResortGraph('zermatt-cervinia');
    const normal = findRoute(zermatt, {
      resortId: 'zermatt-cervinia',
      fromNodeId: 'gant',
      toNodeId: 'blauherd',
      preferences: DEFAULT_PREFS,
    });
    expect(normal.found).toBe(true);
    expect(normal.steps.some((s) => s.name === 'Gant-Blauherd Gondola')).toBe(true);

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

  it('allows ski lifts under pisteOnly: true while blocking unmarked yellow itineraries', () => {
    const zermatt = getResortGraph('zermatt-cervinia');

    // pisteOnly: true MUST allow ski lifts + groomed pistes (Zermatt Village -> Sunnegga -> Findlerhof)
    const liftAndPiste = findRoute(zermatt, {
      resortId: 'zermatt-cervinia',
      fromNodeId: 'zermatt-village',
      toNodeId: 'findlerhof',
      preferences: { ...DEFAULT_PREFS, pisteOnly: true },
    });
    expect(liftAndPiste.found).toBe(true);
    expect(liftAndPiste.steps.some((s) => s.kind === 'lift')).toBe(true);
    expect(liftAndPiste.steps.some((s) => s.kind === 'piste')).toBe(true);
    expect(liftAndPiste.steps.every((s) => s.difficulty !== 'yellow')).toBe(true);

    // Stockhorn only descends via Yellow #36 Stockhorn -> must be blocked when pisteOnly: true
    const stockhornOpen = findRoute(zermatt, {
      resortId: 'zermatt-cervinia',
      fromNodeId: 'stockhorn',
      toNodeId: 'gornergrat',
      preferences: { ...DEFAULT_PREFS, pisteOnly: false },
    });
    expect(stockhornOpen.found).toBe(true);
    expect(stockhornOpen.steps[0].difficulty).toBe('yellow');

    const stockhornPisteOnly = findRoute(zermatt, {
      resortId: 'zermatt-cervinia',
      fromNodeId: 'stockhorn',
      toNodeId: 'gornergrat',
      preferences: { ...DEFAULT_PREFS, pisteOnly: true },
    });
    expect(stockhornPisteOnly.found).toBe(false);
  });

  it('blocks BOTH black and double_black pistes when avoidBlack: true, and respects avoidDragLifts and maxDifficulty', () => {
    const zermatt = getResortGraph('zermatt-cervinia');

    // Rothorn only has black (#25 Triftji) and double_black (#14 Unterrothorn Chute) outgoing pistes
    const rothornNoBlack = findRoute(zermatt, {
      resortId: 'zermatt-cervinia',
      fromNodeId: 'rothorn',
      toNodeId: 'gant',
      preferences: { ...DEFAULT_PREFS, avoidBlack: true },
    });
    expect(rothornNoBlack.found).toBe(false);

    // Verify double_black specifically is excluded by avoidBlack: true on Whistler Blackcomb & Jackson Hole
    const whistler = getResortGraph('whistler-blackcomb');
    const wbSafe = findRoute(whistler, {
      resortId: 'whistler-blackcomb',
      fromNodeId: 'blackcomb-peak',
      toNodeId: 'rendezvous',
      preferences: { ...DEFAULT_PREFS, avoidBlack: true, pisteOnly: true },
    });
    expect(wbSafe.found).toBe(true);
    expect(
      wbSafe.steps.every((s) => s.difficulty !== 'black' && s.difficulty !== 'double_black'),
    ).toBe(true);

    // Jackson Hole: Rendezvous Peak -> Teton Village with avoidBlack: true avoids Corbet's Couloir (double_black) & Rendezvous Bowl (black)
    const jackson = getResortGraph('jackson-hole');
    const jhSafe = findRoute(jackson, {
      resortId: 'jackson-hole',
      fromNodeId: 'jh-corbets-cabin',
      toNodeId: 'jh-teton-village',
      preferences: { ...DEFAULT_PREFS, avoidBlack: true, pisteOnly: true },
    });
    expect(jhSafe.found).toBe(true);
    expect(
      jhSafe.steps.every(
        (s) =>
          s.difficulty !== 'black' &&
          s.difficulty !== 'double_black' &&
          s.difficulty !== 'yellow',
      ),
    ).toBe(true);

    // avoidDragLifts excludes T-Bars (Stockhorn Lifts is a T-Bar; Plateau Rosa reroutes around T-Bar Plateau Rosa via chair/cable)
    const noDragStockhorn = findRoute(zermatt, {
      resortId: 'zermatt-cervinia',
      fromNodeId: 'gornergrat',
      toNodeId: 'stockhorn',
      preferences: { ...DEFAULT_PREFS, avoidDragLifts: true },
    });
    expect(noDragStockhorn.found).toBe(false);

    const noDragPlateau = findRoute(zermatt, {
      resortId: 'zermatt-cervinia',
      fromNodeId: 'plateau-rosa',
      toNodeId: 'klein-matterhorn',
      preferences: { ...DEFAULT_PREFS, avoidDragLifts: true },
    });
    expect(noDragPlateau.found).toBe(true);
    expect(noDragPlateau.steps.every((s) => s.liftType !== 't_bar')).toBe(true);

    // maxDifficulty: 'blue' excludes red/black/double_black/yellow pistes
    const maxBlue = findRoute(zermatt, {
      resortId: 'zermatt-cervinia',
      fromNodeId: 'sunnegga',
      toNodeId: 'zermatt-village',
      preferences: { ...DEFAULT_PREFS, maxDifficulty: 'blue' },
    });
    expect(maxBlue.found).toBe(true);
    expect(
      maxBlue.steps.every(
        (s) => s.kind === 'lift' || s.difficulty === 'green' || s.difficulty === 'blue',
      ),
    ).toBe(true);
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
