import { describe, expect, it } from 'vitest';
import type { ResortGraph } from '@alpinesync/core';
import {
  aspectToCardinal,
  buildAttractionsGeoJson,
  buildPowderRunsGeoJson,
  computeRunAspectDeg,
  rankPotentialPowderRuns,
  scorePowderPotential,
  type AttractionMapItem,
} from '../src/lib/powderEngine';
import { buildWinterStyle } from '../src/map/winterStyle';

describe('powderEngine aspect & cardinal helpers', () => {
  it('computes cardinal directions from degrees', () => {
    expect(aspectToCardinal(0)).toBe('N');
    expect(aspectToCardinal(45)).toBe('NE');
    expect(aspectToCardinal(90)).toBe('E');
    expect(aspectToCardinal(180)).toBe('S');
    expect(aspectToCardinal(270)).toBe('W');
    expect(aspectToCardinal(359)).toBe('N');
    expect(aspectToCardinal(-45)).toBe('NW');
  });

  it('computes run bearing from top coordinate to bottom coordinate', () => {
    // Due North run (lat increases)
    const northAspect = computeRunAspectDeg([
      [-106.37, 39.60],
      [-106.37, 39.61],
    ]);
    expect(northAspect).toBeCloseTo(0, 0);

    // Due South run (lat decreases)
    const southAspect = computeRunAspectDeg([
      [-106.37, 39.61],
      [-106.37, 39.60],
    ]);
    expect(southAspect).toBeCloseTo(180, 0);

    // Due East run (lng increases)
    const eastAspect = computeRunAspectDeg([
      [-106.38, 39.60],
      [-106.37, 39.60],
    ]);
    expect(eastAspect).toBeCloseTo(90, 0);

    expect(computeRunAspectDeg([[-106.37, 39.60]])).toBe(0);
  });
});

describe('powderEngine 5-factor physics scoring', () => {
  it('scores Northern vs Southern hemisphere polar-shaded aspects correctly', () => {
    const northInNH = scorePowderPotential({
      difficulty: 'blue',
      groomed: true,
      slopeDeg: 25,
      aspectDeg: 0,
      topElevationM: 2500,
      mountainLat: 39.6,
      weather: { freezingLevelM: 3000, snowfall24hCm: 0, snowfall7dCm: 0 },
    });
    const southInNH = scorePowderPotential({
      difficulty: 'blue',
      groomed: true,
      slopeDeg: 25,
      aspectDeg: 180,
      topElevationM: 2500,
      mountainLat: 39.6,
      weather: { freezingLevelM: 3000, snowfall24hCm: 0, snowfall7dCm: 0 },
    });
    expect(northInNH.score - southInNH.score).toBe(10);
    expect(northInNH.reasons).toContain('Polar-shaded N/NE/NW aspect');

    const southInSH = scorePowderPotential({
      difficulty: 'blue',
      groomed: true,
      slopeDeg: 25,
      aspectDeg: 180,
      topElevationM: 2500,
      mountainLat: -45.0,
      weather: { freezingLevelM: 3000, snowfall24hCm: 0, snowfall7dCm: 0 },
    });
    const northInSH = scorePowderPotential({
      difficulty: 'blue',
      groomed: true,
      slopeDeg: 25,
      aspectDeg: 0,
      topElevationM: 2500,
      mountainLat: -45.0,
      weather: { freezingLevelM: 3000, snowfall24hCm: 0, snowfall7dCm: 0 },
    });
    expect(southInSH.score - northInSH.score).toBe(10);
    expect(southInSH.reasons).toContain('Polar-shaded S/SE/SW aspect');
  });

  it('scores freezing level preservation tiers (+20 vs +12 vs 0)', () => {
    const wellAbove = scorePowderPotential({
      difficulty: 'red',
      groomed: true,
      slopeDeg: 24,
      aspectDeg: 90,
      topElevationM: 2800,
      mountainLat: 46.0,
      weather: { freezingLevelM: 2500, snowfall24hCm: 0, snowfall7dCm: 0 },
    });
    const justAbove = scorePowderPotential({
      difficulty: 'red',
      groomed: true,
      slopeDeg: 24,
      aspectDeg: 90,
      topElevationM: 2550,
      mountainLat: 46.0,
      weather: { freezingLevelM: 2500, snowfall24hCm: 0, snowfall7dCm: 0 },
    });
    const below = scorePowderPotential({
      difficulty: 'red',
      groomed: true,
      slopeDeg: 24,
      aspectDeg: 90,
      topElevationM: 2200,
      mountainLat: 46.0,
      weather: { freezingLevelM: 2500, snowfall24hCm: 0, snowfall7dCm: 0 },
    });
    expect(wellAbove.score - below.score).toBe(20);
    expect(justAbove.score - below.score).toBe(12);
  });

  it('scores ungroomed/freeride higher than groomed pistes', () => {
    const ungroomed = scorePowderPotential({
      difficulty: 'black',
      groomed: false,
      slopeDeg: 28,
      aspectDeg: 0,
      topElevationM: 3000,
      mountainLat: 40,
      weather: { freezingLevelM: 2400, snowfall24hCm: 18, snowfall7dCm: 25 },
    });
    const groomedBlue = scorePowderPotential({
      difficulty: 'blue',
      groomed: true,
      slopeDeg: 28,
      aspectDeg: 0,
      topElevationM: 3000,
      mountainLat: 40,
      weather: { freezingLevelM: 2400, snowfall24hCm: 18, snowfall7dCm: 25 },
    });
    expect(ungroomed.score - groomedBlue.score).toBe(28);
    expect(ungroomed.tier).toBe('prime');
  });

  it('adds leeward wind loading bonus when wind >= 15 km/h and aspect is leeward', () => {
    // Wind from South (180°) loads North-facing (0°) slopes
    const leeward = scorePowderPotential({
      difficulty: 'yellow',
      groomed: false,
      slopeDeg: 26,
      aspectDeg: 10,
      topElevationM: 2800,
      mountainLat: 40,
      weather: {
        freezingLevelM: 2200,
        snowfall24hCm: 10,
        snowfall7dCm: 15,
        windDirectionDeg: 180,
        windSpeedKmh: 25,
      },
    });
    const windward = scorePowderPotential({
      difficulty: 'yellow',
      groomed: false,
      slopeDeg: 26,
      aspectDeg: 10,
      topElevationM: 2800,
      mountainLat: 40,
      weather: {
        freezingLevelM: 2200,
        snowfall24hCm: 10,
        snowfall7dCm: 15,
        windDirectionDeg: 0,
        windSpeedKmh: 25,
      },
    });
    expect(leeward.score - windward.score).toBe(8);
    expect(leeward.reasons).toContain('Leeward wind-loaded aspect');
  });

  it('flags 30°+ avalanche terrain and handles 0 snowfall preservation message', () => {
    const steepDry = scorePowderPotential({
      difficulty: 'double_black',
      groomed: false,
      slopeDeg: 34,
      aspectDeg: 350,
      topElevationM: 3200,
      mountainLat: 45,
      weather: { freezingLevelM: 2500, snowfall24hCm: 0, snowfall7dCm: 0 },
    });
    expect(steepDry.reasons).toContain('30°+ avalanche terrain');
    expect(steepDry.reasons).toContain('Best Snow Preservation');
    expect(steepDry.isFreshSnowWindow).toBe(false);
  });
});

describe('powderEngine ranking & GeoJSON builders', () => {
  const sampleGraph: ResortGraph = {
    summary: {
      id: 'test-resort',
      name: 'Test Peak',
      region: 'CO',
      country: 'US',
      continent: 'NA',
      center: [-106.37, 39.6],
      bounds: [-106.4, 39.58, -106.34, 39.62],
      baseElevationM: 2400,
      summitElevationM: 3400,
      patrolPhone: '911',
      timezone: 'America/Denver',
      liftCount: 0,
      pisteCount: 2,
      packSizeKb: 10,
    },
    nodes: [
      { id: 'top', name: 'Top', kind: 'summit', sector: 'Main', lng: -106.37, lat: 39.6, elevationM: 3300 },
      { id: 'bot', name: 'Bottom', kind: 'junction', sector: 'Main', lng: -106.37, lat: 39.61, elevationM: 2800 },
    ],
    edges: [
      {
        id: 'piste-prime',
        kind: 'piste',
        name: 'North Bowl',
        fromNodeId: 'top',
        toNodeId: 'bot',
        sector: 'Main',
        difficulty: 'yellow',
        status: 'open',
        lengthM: 1100,
        durationSec: 180,
        coordinates: [
          [-106.37, 39.6],
          [-106.37, 39.61],
        ],
      },
      {
        id: 'piste-closed',
        kind: 'piste',
        name: 'Closed Chute',
        fromNodeId: 'top',
        toNodeId: 'bot',
        sector: 'Main',
        difficulty: 'double_black',
        status: 'closed',
        lengthM: 1000,
        durationSec: 150,
        coordinates: [
          [-106.37, 39.6],
          [-106.37, 39.61],
        ],
      },
    ],
    pois: [],
    webcams: [],
    weather: [],
    peaks: [],
  };

  it('ranks open pistes and builds valid GeoJSON collections', () => {
    const ranked = rankPotentialPowderRuns(
      sampleGraph,
      { freezingLevelM: 2600, snowfall24hCm: 20, snowfall7dCm: 35, windDirectionDeg: 180, windSpeedKmh: 20 },
      39.6,
      10,
    );
    expect(ranked).toHaveLength(1);
    expect(ranked[0].edgeId).toBe('piste-prime');
    expect(ranked[0].tier).toBe('prime');
    expect(ranked[0].aspectCardinal).toBe('N');

    const runsFc = buildPowderRunsGeoJson(ranked);
    expect(runsFc.type).toBe('FeatureCollection');
    expect(runsFc.features).toHaveLength(1);
    expect(runsFc.features[0].geometry.type).toBe('LineString');
    expect(runsFc.features[0].properties?.edgeId).toBe('piste-prime');

    const attractions: AttractionMapItem[] = [
      {
        id: 'att-1',
        title: 'Secret Kicker',
        category: 'kicker',
        visibility: 'group',
        lat: 39.605,
        lng: -106.372,
        elevation_m: 3050,
        kicker_size: 'large',
        snow_condition: 'powder',
        chat_enabled: true,
      },
    ];
    const attFc = buildAttractionsGeoJson(attractions);
    expect(attFc.type).toBe('FeatureCollection');
    expect(attFc.features).toHaveLength(1);
    expect(attFc.features[0].geometry.type).toBe('Point');
    expect(attFc.features[0].properties?.visibility).toBe('group');
  });
});

describe('winterStyle OpenSkiMap terrain park & jump spot layers', () => {
  it('includes osm-spots-park and osm-spots-jump layers on openskimap spots', () => {
    const style = buildWinterStyle({ theme: 'light', offlineMode: false, showOnlineTerrain: true });
    const parkLayer = style.layers.find((l) => l.id === 'osm-spots-park');
    const jumpLayer = style.layers.find((l) => l.id === 'osm-spots-jump');
    expect(parkLayer).toBeDefined();
    expect(jumpLayer).toBeDefined();
    expect(parkLayer && 'source-layer' in parkLayer ? parkLayer['source-layer'] : undefined).toBe('spots');
    expect(jumpLayer && 'source-layer' in jumpLayer ? jumpLayer['source-layer'] : undefined).toBe('spots');
  });
});
