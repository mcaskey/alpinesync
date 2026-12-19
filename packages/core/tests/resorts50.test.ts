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

describe('50-Resort Offline Catalog', () => {
  it('lists exactly 50 unique NA & EU resorts with Zermatt-Cervinia as flagship', () => {
    const summaries = listResortSummaries();
    expect(summaries).toHaveLength(50);

    const ids = new Set(summaries.map((s) => s.id));
    expect(ids.size).toBe(50);

    const naCount = summaries.filter((s) => s.continent === 'NA').length;
    const euCount = summaries.filter((s) => s.continent === 'EU').length;
    expect(naCount).toBe(25);
    expect(euCount).toBe(25);

    expect(summaries[0].id).toBe('zermatt-cervinia');
  });

  it('contains all exact Zermatt-Cervinia PRD entities, dietary tags, weather, and webcams', () => {
    const zermatt = getResortGraph('zermatt-cervinia');
    expect(zermatt.summary.patrolPhone).toBe('+41 27 966 86 86');
    expect(zermatt.summary.airRescuePhone).toBe('+41 27 966 86 86');
    expect(zermatt.summary.isCrossBorder).toBe(true);

    const edgeNames = zermatt.edges.map((e) => e.name);
    expect(edgeNames).toContain('Sunnegga Funicular');
    expect(edgeNames).toContain('Gant-Blauherd Gondola');
    expect(edgeNames).toContain('Matterhorn Glacier Paradise');
    expect(edgeNames).toContain('Blue #6 to Findlerhof');
    expect(edgeNames).toContain('Red #19');
    expect(edgeNames).toContain('Black #25 Triftji');
    expect(edgeNames).toContain('Yellow #36 Stockhorn');
    expect(edgeNames).toContain('T-Bar Plateau Rosa');

    const nodeNames = zermatt.nodes.map((n) => n.name);
    expect(nodeNames).toContain('Cervinia Plan Maison');
    expect(nodeNames).toContain('Chez Vrony');

    const chezVronyPoi = zermatt.pois.find((p) => p.name === 'Chez Vrony');
    expect(chezVronyPoi).toBeDefined();
    expect(chezVronyPoi?.dietaryTags).toEqual(
      expect.arrayContaining(['vegan', 'vegetarian', 'gluten_free', 'walk_in_friendly']),
    );

    const patrolPoi = zermatt.pois.find((p) => p.name === 'Air Zermatt Ski Patrol');
    expect(patrolPoi?.phone).toBe('+41 27 966 86 86');

    expect(zermatt.weather.length).toBeGreaterThanOrEqual(4);
    expect(zermatt.webcams.length).toBeGreaterThanOrEqual(3);
  });

  it('builds complete, navigable, routable graphs for all 50 resorts', () => {
    const summaries = listResortSummaries();
    for (const summary of summaries) {
      const graph = getResortGraph(summary.id);
      expect(graph.nodes.length).toBeGreaterThanOrEqual(6);
      expect(graph.edges.filter((e) => e.kind === 'lift').length).toBeGreaterThanOrEqual(4);
      expect(graph.edges.filter((e) => e.kind === 'piste').length).toBeGreaterThanOrEqual(4);
      expect(graph.pois.length).toBeGreaterThanOrEqual(2);
      expect(graph.weather.length).toBeGreaterThanOrEqual(2);
      expect(graph.webcams.length).toBeGreaterThanOrEqual(2);

      const base = graph.nodes.find((n) => n.kind === 'village') ?? graph.nodes[0];
      const summit = graph.nodes.find((n) => n.kind === 'summit') ?? graph.nodes[graph.nodes.length - 1];

      const up = findRoute(graph, {
        resortId: summary.id,
        fromNodeId: base.id,
        toNodeId: summit.id,
        preferences: OPEN_PREFS,
      });
      expect(up.found).toBe(true);
      expect(up.steps.length).toBeGreaterThanOrEqual(1);

      const down = findRoute(graph, {
        resortId: summary.id,
        fromNodeId: summit.id,
        toNodeId: base.id,
        preferences: OPEN_PREFS,
      });
      expect(down.found).toBe(true);
      expect(down.verticalDropM).toBeGreaterThan(0);
    }
  });

  it('throws on unknown resortId', () => {
    expect(() => getResortGraph('nonexistent-resort')).toThrow();
  });
});
