import { describe, expect, it } from 'vitest';
import {
  findRoute,
  getResortGraph,
  listResortSummaries,
  type RoutePreferences,
} from '../src/index.js';

const OPEN_PREFS: RoutePreferences = {
  avoidBlack: false,
  avoidDoubleBlack: false,
  avoidDragLifts: false,
  pisteOnly: false,
};

describe('50-Resort Multi-Valley Offline Catalog', () => {
  it('lists exactly 50 unique NA & EU resorts with Zermatt-Cervinia as flagship and zero ASCII arrows', () => {
    const summaries = listResortSummaries();
    expect(summaries).toHaveLength(50);

    const ids = new Set(summaries.map((s) => s.id));
    expect(ids.size).toBe(50);

    const naCount = summaries.filter((s) => s.continent === 'NA').length;
    const euCount = summaries.filter((s) => s.continent === 'EU').length;
    expect(naCount).toBe(25);
    expect(euCount).toBe(25);

    expect(summaries[0].id).toBe('zermatt-cervinia');

    // Verify all 12 flagship resort IDs exist
    const flagshipIds = [
      'zermatt-cervinia',
      'whistler-blackcomb',
      'vail',
      'chamonix',
      'st-anton',
      'breckenridge',
      'aspen-snowmass',
      'jackson-hole',
      'park-city',
      'verbier',
      'val-disere',
      'courchevel',
    ];
    for (const id of flagshipIds) {
      expect(ids.has(id)).toBe(true);
    }

    // Verify zero ASCII -> or <-> arrows in any user-facing resort label or crossBorderPair
    for (const summary of summaries) {
      expect(summary.crossBorderLabel ?? '').not.toMatch(/->|<->/);
      const graph = getResortGraph(summary.id);
      for (const edge of graph.edges) {
        expect(edge.crossBorderPair ?? '').not.toMatch(/->|<->/);
        expect(edge.name).not.toMatch(/->|<->/);
      }
    }
  });

  it('expands Zermatt-Cervinia to 30+ nodes, 46+ edges, 8+ differentiated restaurants, 4 restrooms, viewpoints, and pedestrian POIs', () => {
    const zermatt = getResortGraph('zermatt-cervinia');
    expect(zermatt.summary.patrolPhone).toBe('+41 27 966 86 86');
    expect(zermatt.summary.airRescuePhone).toBe('+41 27 966 86 86');
    expect(zermatt.summary.isCrossBorder).toBe(true);
    expect(zermatt.summary.crossBorderLabel).toBe('Switzerland and Italy');

    expect(zermatt.nodes.length).toBeGreaterThanOrEqual(30);
    expect(zermatt.edges.length).toBeGreaterThanOrEqual(46);
    expect(zermatt.pois.length).toBeGreaterThanOrEqual(14);

    const requiredNodeIds = [
      'zermatt-village',
      'sunnegga',
      'chez-vrony',
      'findlerhof',
      'blauherd',
      'gant',
      'rothorn',
      'gornergrat',
      'stockhorn',
      'riffelalp',
      'riffelberg',
      'furi',
      'furgg',
      'sandiger-boden',
      'hirli',
      'kumme',
      'theodulpass',
      'trockener-steg',
      'klein-matterhorn',
      'plateau-rosa',
      'cime-bianche',
      'cervinia-plan-maison',
      'valtournenche-salette',
      'cervinia-village',
      'wolli-park',
    ];
    const nodeIds = new Set(zermatt.nodes.map((n) => n.id));
    for (const id of requiredNodeIds) {
      expect(nodeIds.has(id)).toBe(true);
    }

    const edgeNames = zermatt.edges.map((e) => e.name);
    expect(edgeNames).toEqual(
      expect.arrayContaining([
        'Sunnegga Funicular',
        'Gant-Blauherd Gondola',
        'Matterhorn Glacier Paradise',
        'Blue #6 to Findlerhof',
        'Red #19',
        'Black #25 Triftji',
        'Yellow #36 Stockhorn',
        'T-Bar Plateau Rosa',
        'Gornergrat Bahn I',
        'Gornergrat Bahn II',
        'Riffelberg Beginner Green #37',
        'Furggsattel Glacier Chair',
        'Theodul #63',
        'Hirli Express',
        'White Hare #27',
        'Kumme Gondola',
        'National #15',
        'Bontadini Lift',
        'Ventina Lower #7B',
        'Valtournenche Gondola',
        'Reine Blanche #1',
        'Wolli Beginner Green #1',
      ]),
    );

    const restaurants = zermatt.pois.filter((p) => p.kind === 'restaurant');
    const restrooms = zermatt.pois.filter((p) => p.kind === 'restroom');
    const viewpoints = zermatt.pois.filter((p) => p.kind === 'viewpoint');
    const patrols = zermatt.pois.filter((p) => p.kind === 'patrol');
    const pedestrianPois = zermatt.pois.filter((p) => p.pedestrianAccessible);

    expect(restaurants.length).toBeGreaterThanOrEqual(8);
    expect(restrooms.length).toBeGreaterThanOrEqual(4);
    expect(viewpoints.length).toBeGreaterThanOrEqual(2);
    expect(patrols.length).toBeGreaterThanOrEqual(2);
    expect(pedestrianPois.length).toBeGreaterThanOrEqual(5);

    // Differentiated dietary tags: some vegan, some non-vegan vegetarian+GF, some reservation-only (not walk_in_friendly)
    const veganRestaurants = restaurants.filter((r) => r.dietaryTags.includes('vegan'));
    const nonVeganRestaurants = restaurants.filter((r) => !r.dietaryTags.includes('vegan'));
    const walkInRestaurants = restaurants.filter((r) => r.dietaryTags.includes('walk_in_friendly'));
    const reservationRestaurants = restaurants.filter(
      (r) => !r.dietaryTags.includes('walk_in_friendly'),
    );
    expect(veganRestaurants.length).toBeGreaterThanOrEqual(3);
    expect(nonVeganRestaurants.length).toBeGreaterThanOrEqual(2);
    expect(walkInRestaurants.length).toBeGreaterThanOrEqual(3);
    expect(reservationRestaurants.length).toBeGreaterThanOrEqual(2);
    expect(restaurants.every((r) => Boolean(r.specialtyDish))).toBe(true);
  });

  it('generates 14-18 deterministic alpine switchback waypoints on pistes and 5 smooth cable waypoints on lifts', () => {
    const zermatt = getResortGraph('zermatt-cervinia');
    const nodeMap = new Map(zermatt.nodes.map((n) => [n.id, n]));

    for (const edge of zermatt.edges) {
      const from = nodeMap.get(edge.fromNodeId)!;
      const to = nodeMap.get(edge.toNodeId)!;
      expect(from).toBeDefined();
      expect(to).toBeDefined();

      if (edge.kind === 'piste') {
        expect(edge.coordinates.length).toBeGreaterThanOrEqual(14);
        expect(edge.coordinates.length).toBeLessThanOrEqual(18);
      } else {
        expect(edge.coordinates).toHaveLength(5);
      }

      // Strictly anchored at from and to nodes
      expect(edge.coordinates[0]).toEqual([from.lng, from.lat]);
      expect(edge.coordinates[edge.coordinates.length - 1]).toEqual([to.lng, to.lat]);
    }
  });

  it('includes authentic signature terrain on the 12 hand-crafted flagship resorts and cross-border procedural resorts', () => {
    const breck = getResortGraph('breckenridge');
    expect(breck.edges.map((e) => e.name)).toEqual(
      expect.arrayContaining(['BreckConnect Gondola', 'Imperial Express SuperChair']),
    );
    expect(breck.pois.map((p) => p.name)).toEqual(
      expect.arrayContaining(['Vista Haus', 'TenMile Station']),
    );

    const jackson = getResortGraph('jackson-hole');
    expect(jackson.edges.map((e) => e.name)).toEqual(
      expect.arrayContaining(['Aerial Tram', 'Bridger Gondola', "Corbet's Couloir", 'Rendezvous Bowl']),
    );

    const verbier = getResortGraph('verbier');
    expect(verbier.nodes.map((n) => n.name)).toContain('Mont Fort 3330m');
    expect(verbier.pois.map((p) => p.name)).toContain('Cabane Mont-Fort');

    const valDisere = getResortGraph('val-disere');
    expect(valDisere.edges.map((e) => e.name)).toEqual(
      expect.arrayContaining(['Face de Bellevarde', 'Grande Motte Funicular', 'Tommeuses Express']),
    );

    const courchevel = getResortGraph('courchevel');
    expect(courchevel.edges.map((e) => e.name)).toEqual(
      expect.arrayContaining(['Verdons Gondola', 'Vizelle Gondola', 'Combe de la Saulire']),
    );

    for (const cbId of ['avoriaz', 'ischgl']) {
      const cb = getResortGraph(cbId);
      expect(cb.summary.isCrossBorder).toBe(true);
      const returnLift = cb.edges.find((e) => e.kind === 'lift' && e.isCrossBorderReturn);
      expect(returnLift).toBeDefined();
      expect(returnLift?.crossBorderPair).toBeTruthy();
      expect(returnLift?.crossBorderPair).not.toMatch(/->|<->/);
    }
  });

  it('builds complete, strongly routable graphs with restrooms and differentiated dining for all 50 resorts', () => {
    const summaries = listResortSummaries();
    for (const summary of summaries) {
      const graph = getResortGraph(summary.id);
      expect(graph.nodes.length).toBeGreaterThanOrEqual(11);
      expect(graph.edges.length).toBeGreaterThanOrEqual(18);
      expect(graph.edges.filter((e) => e.kind === 'lift').length).toBeGreaterThanOrEqual(7);
      expect(graph.edges.filter((e) => e.kind === 'piste').length).toBeGreaterThanOrEqual(11);

      const restaurants = graph.pois.filter((p) => p.kind === 'restaurant');
      const restrooms = graph.pois.filter((p) => p.kind === 'restroom');
      const patrols = graph.pois.filter((p) => p.kind === 'patrol');
      const viewpoints = graph.pois.filter((p) => p.kind === 'viewpoint');

      expect(restaurants.length).toBeGreaterThanOrEqual(3);
      expect(restrooms.length).toBeGreaterThanOrEqual(2);
      expect(patrols.length).toBeGreaterThanOrEqual(1);
      expect(viewpoints.length).toBeGreaterThanOrEqual(1);

      // Differentiated dining across every single resort
      expect(restaurants.some((r) => r.dietaryTags.includes('vegan'))).toBe(true);
      expect(restaurants.some((r) => !r.dietaryTags.includes('vegan'))).toBe(true);
      expect(restaurants.some((r) => Boolean(r.pedestrianAccessible))).toBe(true);

      const base = graph.nodes.find((n) => n.kind === 'village') ?? graph.nodes[0];
      const summit = graph.nodes.find((n) => n.kind === 'summit') ?? graph.nodes[graph.nodes.length - 1];

      const up = findRoute(graph, {
        resortId: summary.id,
        fromNodeId: base.id,
        toNodeId: summit.id,
        preferences: OPEN_PREFS,
      });
      expect(up.found, `${summary.id}: base -> summit should be routable`).toBe(true);
      expect(up.steps.length).toBeGreaterThanOrEqual(1);

      const down = findRoute(graph, {
        resortId: summary.id,
        fromNodeId: summit.id,
        toNodeId: base.id,
        preferences: OPEN_PREFS,
      });
      expect(down.found, `${summary.id}: summit -> base should be routable`).toBe(true);
      expect(down.verticalDropM).toBeGreaterThan(0);

      // Verify every node in the resort is reachable from base and can return to base
      for (const node of graph.nodes) {
        if (node.id === base.id) continue;
        const toNode = findRoute(graph, {
          resortId: summary.id,
          fromNodeId: base.id,
          toNodeId: node.id,
          preferences: OPEN_PREFS,
        });
        expect(toNode.found, `${summary.id}: base -> ${node.id} unreachable`).toBe(true);

        const toBase = findRoute(graph, {
          resortId: summary.id,
          fromNodeId: node.id,
          toNodeId: base.id,
          preferences: OPEN_PREFS,
        });
        expect(toBase.found, `${summary.id}: ${node.id} -> base unreachable`).toBe(true);
      }
    }
  });

  it('throws on unknown resortId', () => {
    expect(() => getResortGraph('nonexistent-resort')).toThrow();
  });
});
