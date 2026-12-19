import { createLiftEdge, createPisteEdge } from './graphBuilder.js';
import type { MountainNode, ResortGraph } from '../types.js';

function finalizeGraph(
  partial: Omit<ResortGraph, 'summary'> & { summary: Omit<ResortGraph['summary'], 'liftCount' | 'pisteCount' | 'bounds'> },
): ResortGraph {
  const lngs = partial.nodes.map((n) => n.lng);
  const lats = partial.nodes.map((n) => n.lat);
  const liftCount = partial.edges.filter((e) => e.kind === 'lift').length;
  const pisteCount = partial.edges.filter((e) => e.kind === 'piste').length;
  return {
    ...partial,
    summary: {
      ...partial.summary,
      bounds: [
        Math.min(...lngs) - 0.012,
        Math.min(...lats) - 0.012,
        Math.max(...lngs) + 0.012,
        Math.max(...lats) + 0.012,
      ],
      liftCount,
      pisteCount,
    },
  };
}

function buildZermattCervinia(): ResortGraph {
  const nodes: MountainNode[] = [
    { id: 'zermatt-village', name: 'Zermatt Village', kind: 'village', sector: 'Sunnegga', lng: 7.7491, lat: 46.0207, elevationM: 1620 },
    { id: 'sunnegga', name: 'Sunnegga', kind: 'lift_top', sector: 'Sunnegga', lng: 7.7712, lat: 46.0241, elevationM: 2288 },
    { id: 'chez-vrony', name: 'Chez Vrony', kind: 'hut', sector: 'Sunnegga', lng: 7.7690, lat: 46.0203, elevationM: 2130 },
    { id: 'findlerhof', name: 'Findlerhof', kind: 'hut', sector: 'Sunnegga', lng: 7.7662, lat: 46.0176, elevationM: 2051 },
    { id: 'blauherd', name: 'Blauherd', kind: 'lift_top', sector: 'Blauherd-Rothorn', lng: 7.7815, lat: 46.0298, elevationM: 2571 },
    { id: 'gant', name: 'Gant', kind: 'junction', sector: 'Blauherd-Rothorn', lng: 7.7745, lat: 46.0110, elevationM: 2223 },
    { id: 'rothorn', name: 'Rothorn', kind: 'summit', sector: 'Blauherd-Rothorn', lng: 7.7965, lat: 46.0245, elevationM: 3103 },
    { id: 'gornergrat', name: 'Gornergrat', kind: 'lift_top', sector: 'Gornergrat', lng: 7.7847, lat: 45.9836, elevationM: 3089 },
    { id: 'stockhorn', name: 'Stockhorn', kind: 'summit', sector: 'Gornergrat', lng: 7.8120, lat: 45.9865, elevationM: 3532 },
    { id: 'riffelalp', name: 'Riffelalp', kind: 'junction', sector: 'Gornergrat', lng: 7.7525, lat: 45.9990, elevationM: 2222 },
    { id: 'furi', name: 'Furi', kind: 'junction', sector: 'Matterhorn Glacier', lng: 7.7340, lat: 46.0002, elevationM: 1867 },
    { id: 'trockener-steg', name: 'Trockener Steg', kind: 'lift_top', sector: 'Matterhorn Glacier', lng: 7.7072, lat: 45.9675, elevationM: 2939 },
    { id: 'klein-matterhorn', name: 'Klein Matterhorn (Glacier Paradise)', kind: 'summit', sector: 'Matterhorn Glacier', lng: 7.7165, lat: 45.9383, elevationM: 3883, isCrossBorder: true },
    { id: 'plateau-rosa', name: 'Plateau Rosa', kind: 'junction', sector: 'Cervinia', lng: 7.7115, lat: 45.9348, elevationM: 3480, isCrossBorder: true },
    { id: 'cervinia-plan-maison', name: 'Cervinia Plan Maison', kind: 'lift_top', sector: 'Cervinia', lng: 7.6512, lat: 45.9385, elevationM: 2555, isCrossBorder: true },
    { id: 'cervinia-village', name: 'Breuil-Cervinia', kind: 'village', sector: 'Cervinia', lng: 7.6312, lat: 45.9338, elevationM: 2050, isCrossBorder: true },
  ];
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  const edges = [
    createLiftEdge({ id: 'lift-sunnegga-funicular', name: 'Sunnegga Funicular', fromNodeId: 'zermatt-village', toNodeId: 'sunnegga', sector: 'Sunnegga', liftType: 'funicular', durationSec: 270, baseWaitMin: 4, closesAt: '16:30' }, nodeMap),
    createLiftEdge({ id: 'lift-gant-blauherd-gondola', name: 'Gant-Blauherd Gondola', fromNodeId: 'gant', toNodeId: 'blauherd', sector: 'Blauherd-Rothorn', liftType: 'gondola', durationSec: 420, baseWaitMin: 6, closesAt: '16:15' }, nodeMap),
    createLiftEdge({ id: 'lift-sunnegga-blauherd-chair', name: 'Patrullarve Express', fromNodeId: 'sunnegga', toNodeId: 'blauherd', sector: 'Blauherd-Rothorn', liftType: 'chairlift', durationSec: 390, baseWaitMin: 4, closesAt: '16:15' }, nodeMap),
    createLiftEdge({ id: 'lift-blauherd-rothorn', name: 'Rothorn Cable Car', fromNodeId: 'blauherd', toNodeId: 'rothorn', sector: 'Blauherd-Rothorn', liftType: 'cable_car', durationSec: 360, baseWaitMin: 7, closesAt: '16:00' }, nodeMap),
    createLiftEdge({ id: 'lift-gant-hohtalli', name: 'Hohtälli Cable Car', fromNodeId: 'gant', toNodeId: 'gornergrat', sector: 'Gornergrat', liftType: 'cable_car', durationSec: 480, baseWaitMin: 8, closesAt: '16:00' }, nodeMap),
    createLiftEdge({ id: 'lift-stockhorn-tbar', name: 'Stockhorn Lifts', fromNodeId: 'gornergrat', toNodeId: 'stockhorn', sector: 'Gornergrat', liftType: 't_bar', durationSec: 450, baseWaitMin: 5, closesAt: '15:30' }, nodeMap),
    createLiftEdge({ id: 'lift-riffelalp-gant', name: 'Gant-Riffelalp Gondola', fromNodeId: 'riffelalp', toNodeId: 'gant', sector: 'Gornergrat', liftType: 'gondola', durationSec: 360, baseWaitMin: 3, closesAt: '16:15' }, nodeMap),
    createLiftEdge({ id: 'lift-furi-express', name: 'Matterhorn Express', fromNodeId: 'zermatt-village', toNodeId: 'furi', sector: 'Matterhorn Glacier', liftType: 'gondola', durationSec: 360, baseWaitMin: 5, closesAt: '16:30' }, nodeMap),
    createLiftEdge({ id: 'lift-furi-trockener', name: 'Matterhorn Express II', fromNodeId: 'furi', toNodeId: 'trockener-steg', sector: 'Matterhorn Glacier', liftType: 'gondola', durationSec: 660, baseWaitMin: 6, closesAt: '16:00' }, nodeMap),
    createLiftEdge({ id: 'lift-mgp-cable', name: 'Matterhorn Glacier Paradise', fromNodeId: 'trockener-steg', toNodeId: 'klein-matterhorn', sector: 'Matterhorn Glacier', liftType: 'cable_car', durationSec: 540, baseWaitMin: 11, closesAt: '15:45' }, nodeMap),
    createLiftEdge({ id: 'lift-plateau-rosa-tbar', name: 'T-Bar Plateau Rosa', fromNodeId: 'plateau-rosa', toNodeId: 'klein-matterhorn', sector: 'Cervinia', liftType: 't_bar', durationSec: 420, baseWaitMin: 5, closesAt: '15:30', isCrossBorderReturn: true, crossBorderPair: 'Cervinia -> Zermatt' }, nodeMap),
    createLiftEdge({ id: 'lift-plan-maison-plateau', name: 'Plan Maison - Plateau Rosa Cable', fromNodeId: 'cervinia-plan-maison', toNodeId: 'plateau-rosa', sector: 'Cervinia', liftType: 'cable_car', durationSec: 660, baseWaitMin: 9, closesAt: '15:20', isCrossBorderReturn: true, crossBorderPair: 'Cervinia -> Zermatt' }, nodeMap),
    createLiftEdge({ id: 'lift-cervinia-plan-maison', name: 'Cervinia Plan Maison Gondola', fromNodeId: 'cervinia-village', toNodeId: 'cervinia-plan-maison', sector: 'Cervinia', liftType: 'gondola', durationSec: 420, baseWaitMin: 5, closesAt: '16:00' }, nodeMap),

    createPisteEdge({ id: 'piste-blue-6-findlerhof', name: 'Blue #6 to Findlerhof', number: '6', fromNodeId: 'sunnegga', toNodeId: 'findlerhof', sector: 'Sunnegga', difficulty: 'blue', curveOffset: 0.0014 }, nodeMap),
    createPisteEdge({ id: 'piste-blue-6b-chez-vrony', name: 'Blue #6 Chez Vrony', number: '6B', fromNodeId: 'sunnegga', toNodeId: 'chez-vrony', sector: 'Sunnegga', difficulty: 'blue', curveOffset: -0.001 }, nodeMap),
    createPisteEdge({ id: 'piste-blue-vrony-findlerhof', name: 'Vrony Meadow', number: '6', fromNodeId: 'chez-vrony', toNodeId: 'findlerhof', sector: 'Sunnegga', difficulty: 'blue', curveOffset: 0.0008 }, nodeMap),
    createPisteEdge({ id: 'piste-blue-findlerhof-gant', name: 'Findlerhof Traverse', number: '6', fromNodeId: 'findlerhof', toNodeId: 'gant', sector: 'Sunnegga', difficulty: 'blue', curveOffset: 0.001 }, nodeMap),
    createPisteEdge({ id: 'piste-blue-findlerhof-zermatt', name: 'Sunnegga Valley Run', number: '4', fromNodeId: 'findlerhof', toNodeId: 'zermatt-village', sector: 'Sunnegga', difficulty: 'blue', curveOffset: -0.0016 }, nodeMap),
    createPisteEdge({ id: 'piste-red-19', name: 'Red #19', number: '19', fromNodeId: 'blauherd', toNodeId: 'sunnegga', sector: 'Blauherd-Rothorn', difficulty: 'red', curveOffset: 0.0015 }, nodeMap),
    createPisteEdge({ id: 'piste-red-tufternkumme', name: 'Tufternkumme', number: '11', fromNodeId: 'blauherd', toNodeId: 'gant', sector: 'Blauherd-Rothorn', difficulty: 'red', curveOffset: -0.0014 }, nodeMap),
    createPisteEdge({ id: 'piste-black-25-triftji', name: 'Black #25 Triftji', number: '25', fromNodeId: 'rothorn', toNodeId: 'gant', sector: 'Blauherd-Rothorn', difficulty: 'black', curveOffset: 0.002 }, nodeMap),
    createPisteEdge({ id: 'piste-yellow-36-stockhorn', name: 'Yellow #36 Stockhorn', number: '36', fromNodeId: 'stockhorn', toNodeId: 'gornergrat', sector: 'Gornergrat', difficulty: 'yellow', curveOffset: 0.0018 }, nodeMap),
    createPisteEdge({ id: 'piste-red-gornergrat-riffelalp', name: 'Riffelalp Panorama', number: '38', fromNodeId: 'gornergrat', toNodeId: 'riffelalp', sector: 'Gornergrat', difficulty: 'red', curveOffset: -0.0017 }, nodeMap),
    createPisteEdge({ id: 'piste-blue-riffelalp-furi', name: 'Schweigmatten', number: '42', fromNodeId: 'riffelalp', toNodeId: 'furi', sector: 'Gornergrat', difficulty: 'blue', curveOffset: 0.0012 }, nodeMap),
    createPisteEdge({ id: 'piste-red-klein-trockener', name: 'Matterhorn Glacier Run', number: '85', fromNodeId: 'klein-matterhorn', toNodeId: 'trockener-steg', sector: 'Matterhorn Glacier', difficulty: 'red', curveOffset: 0.002 }, nodeMap),
    createPisteEdge({ id: 'piste-red-trockener-furi', name: 'Furgg - Furi', number: '62', fromNodeId: 'trockener-steg', toNodeId: 'furi', sector: 'Matterhorn Glacier', difficulty: 'red', curveOffset: -0.0018 }, nodeMap),
    createPisteEdge({ id: 'piste-blue-furi-zermatt', name: 'Furi Valley Blue', number: '50', fromNodeId: 'furi', toNodeId: 'zermatt-village', sector: 'Matterhorn Glacier', difficulty: 'blue', curveOffset: 0.0012 }, nodeMap),
    createPisteEdge({ id: 'piste-blue-klein-plateau', name: 'Plateau Rosa Link', number: '81', fromNodeId: 'klein-matterhorn', toNodeId: 'plateau-rosa', sector: 'Cervinia', difficulty: 'blue', curveOffset: 0.0008 }, nodeMap),
    createPisteEdge({ id: 'piste-red-ventina', name: 'Ventina - Cervinia Plan Maison', number: '7', fromNodeId: 'plateau-rosa', toNodeId: 'cervinia-plan-maison', sector: 'Cervinia', difficulty: 'red', curveOffset: 0.0022 }, nodeMap),
    createPisteEdge({ id: 'piste-blue-plan-maison-cervinia', name: 'Plan Maison Blue', number: '5', fromNodeId: 'cervinia-plan-maison', toNodeId: 'cervinia-village', sector: 'Cervinia', difficulty: 'blue', curveOffset: -0.0014 }, nodeMap),
  ];

  return finalizeGraph({
    summary: {
      id: 'zermatt-cervinia',
      name: 'Zermatt-Cervinia',
      region: 'Valais / Aosta',
      country: 'CH / IT',
      continent: 'EU',
      center: [7.735, 45.985],
      baseElevationM: 1620,
      summitElevationM: 3883,
      patrolPhone: '+41 27 966 86 86',
      airRescuePhone: '+41 27 966 86 86',
      timezone: 'Europe/Zurich',
      isCrossBorder: true,
      crossBorderLabel: 'Switzerland <-> Italy',
      packSizeKb: 420,
    },
    nodes,
    edges,
    pois: [
      {
        id: 'poi-chez-vrony',
        name: 'Chez Vrony',
        kind: 'restaurant',
        sector: 'Sunnegga',
        nodeId: 'chez-vrony',
        lng: 7.7690,
        lat: 46.0203,
        elevationM: 2130,
        hours: '09:30-16:30',
        isOpenNow: true,
        phone: '+41 27 967 25 52',
        dietaryTags: ['vegan', 'vegetarian', 'gluten_free', 'walk_in_friendly'],
        summary: 'Iconic Findeln alpine terrace with vegan alpine lentil bowls, gluten-free polenta, and walk-in sun deck.',
      },
      {
        id: 'poi-findlerhof',
        name: 'Findlerhof',
        kind: 'restaurant',
        sector: 'Sunnegga',
        nodeId: 'findlerhof',
        lng: 7.7662,
        lat: 46.0176,
        elevationM: 2051,
        hours: '10:00-16:30',
        isOpenNow: true,
        phone: '+41 27 967 25 88',
        dietaryTags: ['vegetarian', 'gluten_free', 'walk_in_friendly'],
        summary: 'Classic Matterhorn-view chalet on Blue #6 with vegetarian rösti and walk-in bar.',
      },
      {
        id: 'poi-mgp-restaurant',
        name: 'Matterhorn Glacier Paradise Restaurant',
        kind: 'restaurant',
        sector: 'Matterhorn Glacier',
        nodeId: 'klein-matterhorn',
        lng: 7.7165,
        lat: 45.9383,
        elevationM: 3883,
        hours: '09:00-15:45',
        isOpenNow: true,
        dietaryTags: ['vegan', 'vegetarian', 'gluten_free', 'walk_in_friendly'],
        summary: 'Europe’s highest glacier dining room with vegan soup bar, GF options, and walk-in seating.',
      },
      {
        id: 'poi-plan-maison-rifugio',
        name: 'Rifugio Plan Maison',
        kind: 'restaurant',
        sector: 'Cervinia',
        nodeId: 'cervinia-plan-maison',
        lng: 7.6512,
        lat: 45.9385,
        elevationM: 2555,
        hours: '09:00-16:00',
        isOpenNow: true,
        dietaryTags: ['vegan', 'vegetarian', 'walk_in_friendly'],
        summary: 'Italian-side sun terrace at Cervinia Plan Maison with fast espresso and plant-based pasta.',
      },
      {
        id: 'poi-air-zermatt',
        name: 'Air Zermatt Ski Patrol',
        kind: 'patrol',
        sector: 'Matterhorn Glacier',
        nodeId: 'trockener-steg',
        lng: 7.7072,
        lat: 45.9675,
        elevationM: 2939,
        hours: '08:00-17:30',
        isOpenNow: true,
        phone: '+41 27 966 86 86',
        dietaryTags: [],
        summary: 'Air Zermatt helicopter rescue & ski patrol dispatch.',
      },
    ],
    weather: [
      { sector: 'Sunnegga', summitTempC: -3, baseTempC: 2, windKmh: 14, windDirection: 'SW', visibilityKm: 24, snowDepthCm: 165, newSnow24hCm: 12, avalancheLevel: 2 },
      { sector: 'Blauherd-Rothorn', summitTempC: -7, baseTempC: -2, windKmh: 22, windDirection: 'W', visibilityKm: 18, snowDepthCm: 210, newSnow24hCm: 16, avalancheLevel: 2 },
      { sector: 'Gornergrat', summitTempC: -8, baseTempC: -1, windKmh: 26, windDirection: 'W', visibilityKm: 16, snowDepthCm: 225, newSnow24hCm: 18, avalancheLevel: 3 },
      { sector: 'Matterhorn Glacier', summitTempC: -14, baseTempC: -5, windKmh: 38, windDirection: 'NW', visibilityKm: 12, snowDepthCm: 340, newSnow24hCm: 24, avalancheLevel: 3 },
      { sector: 'Cervinia', summitTempC: -10, baseTempC: 1, windKmh: 28, windDirection: 'NW', visibilityKm: 15, snowDepthCm: 260, newSnow24hCm: 20, avalancheLevel: 3 },
    ],
    webcams: [
      { id: 'cam-sunnegga', name: 'Sunnegga Terrace', sector: 'Sunnegga', elevationM: 2288, visibility: 'Clear', windKmh: 14, tempC: -3, updatedAt: '2m ago', skyHue: '#38bdf8' },
      { id: 'cam-blauherd', name: 'Blauherd Summit', sector: 'Blauherd-Rothorn', elevationM: 2571, visibility: 'Clear', windKmh: 21, tempC: -6, updatedAt: '3m ago', skyHue: '#60a5fa' },
      { id: 'cam-mgp', name: 'Matterhorn Glacier Paradise', sector: 'Matterhorn Glacier', elevationM: 3883, visibility: 'Partly Cloudy', windKmh: 38, tempC: -14, updatedAt: '1m ago', skyHue: '#93c5fd' },
      { id: 'cam-plan-maison', name: 'Cervinia Plan Maison', sector: 'Cervinia', elevationM: 2555, visibility: 'Clear', windKmh: 24, tempC: -5, updatedAt: '4m ago', skyHue: '#7dd3fc' },
    ],
    peaks: [
      { name: 'Matterhorn', lng: 7.6586, lat: 45.9763, elevationM: 4478 },
      { name: 'Klein Matterhorn', lng: 7.7165, lat: 45.9383, elevationM: 3883 },
      { name: 'Rothorn', lng: 7.7965, lat: 46.0245, elevationM: 3103 },
      { name: 'Stockhorn', lng: 7.8120, lat: 45.9865, elevationM: 3532 },
    ],
  });
}

function buildWhistlerBlackcomb(): ResortGraph {
  const nodes: MountainNode[] = [
    { id: 'whistler-village', name: 'Whistler Village', kind: 'village', sector: 'Whistler', lng: -122.9574, lat: 50.1149, elevationM: 675 },
    { id: 'roundhouse', name: 'Roundhouse Lodge', kind: 'hut', sector: 'Whistler', lng: -122.9482, lat: 50.0772, elevationM: 1850 },
    { id: 'whistler-peak', name: 'Whistler Peak', kind: 'summit', sector: 'Whistler', lng: -122.9565, lat: 50.0598, elevationM: 2182 },
    { id: 'harmony-ridge', name: 'Harmony Ridge', kind: 'lift_top', sector: 'Harmony', lng: -122.9261, lat: 50.0688, elevationM: 1960 },
    { id: 'rendezvous', name: 'Rendezvous Lodge', kind: 'hut', sector: 'Blackcomb', lng: -122.9225, lat: 50.0975, elevationM: 1860 },
    { id: 'blackcomb-peak', name: '7th Heaven / Blackcomb Peak', kind: 'summit', sector: 'Blackcomb', lng: -122.9052, lat: 50.0884, elevationM: 2284 },
    { id: 'creekside', name: 'Creekside Base', kind: 'village', sector: 'Creekside', lng: -122.9875, lat: 50.0942, elevationM: 653 },
  ];
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const edges = [
    createLiftEdge({ id: 'wb-whistler-gondola', name: 'Whistler Village Gondola', fromNodeId: 'whistler-village', toNodeId: 'roundhouse', sector: 'Whistler', liftType: 'gondola', baseWaitMin: 9, closesAt: '15:30' }, nodeMap),
    createLiftEdge({ id: 'wb-peak-express', name: 'Peak Express', fromNodeId: 'roundhouse', toNodeId: 'whistler-peak', sector: 'Whistler', liftType: 'chairlift', baseWaitMin: 8, closesAt: '15:15' }, nodeMap),
    createLiftEdge({ id: 'wb-harmony-express', name: 'Harmony 6 Express', fromNodeId: 'roundhouse', toNodeId: 'harmony-ridge', sector: 'Harmony', liftType: 'chairlift', baseWaitMin: 6, closesAt: '15:15' }, nodeMap),
    createLiftEdge({ id: 'wb-peak2peak', name: 'PEAK 2 PEAK Gondola', fromNodeId: 'roundhouse', toNodeId: 'rendezvous', sector: 'Blackcomb', liftType: 'gondola', baseWaitMin: 5, closesAt: '15:30' }, nodeMap),
    createLiftEdge({ id: 'wb-blackcomb-gondola', name: 'Blackcomb Gondola', fromNodeId: 'whistler-village', toNodeId: 'rendezvous', sector: 'Blackcomb', liftType: 'gondola', baseWaitMin: 7, closesAt: '15:30' }, nodeMap),
    createLiftEdge({ id: 'wb-7th-heaven', name: '7th Heaven Express', fromNodeId: 'rendezvous', toNodeId: 'blackcomb-peak', sector: 'Blackcomb', liftType: 'chairlift', baseWaitMin: 6, closesAt: '15:00' }, nodeMap),
    createLiftEdge({ id: 'wb-creekside-gondola', name: 'Creekside Gondola', fromNodeId: 'creekside', toNodeId: 'roundhouse', sector: 'Creekside', liftType: 'gondola', baseWaitMin: 5, closesAt: '15:30' }, nodeMap),
    createPisteEdge({ id: 'wb-peak-to-creek', name: 'Peak to Creek', number: '4', fromNodeId: 'whistler-peak', toNodeId: 'creekside', sector: 'Creekside', difficulty: 'blue' }, nodeMap),
    createPisteEdge({ id: 'wb-whistler-bowl', name: 'Whistler Bowl', number: '31', fromNodeId: 'whistler-peak', toNodeId: 'roundhouse', sector: 'Whistler', difficulty: 'black' }, nodeMap),
    createPisteEdge({ id: 'wb-harmony-ridge-run', name: 'Harmony Piste', number: '18', fromNodeId: 'harmony-ridge', toNodeId: 'roundhouse', sector: 'Harmony', difficulty: 'blue' }, nodeMap),
    createPisteEdge({ id: 'wb-burnt-stew', name: 'Burnt Stew Trail', number: '22', fromNodeId: 'whistler-peak', toNodeId: 'harmony-ridge', sector: 'Harmony', difficulty: 'blue' }, nodeMap),
    createPisteEdge({ id: 'wb-ego-bowl', name: 'Ego Bowl', number: '10', fromNodeId: 'roundhouse', toNodeId: 'whistler-village', sector: 'Whistler', difficulty: 'green' }, nodeMap),
    createPisteEdge({ id: 'wb-cougar-chutes', name: 'Cougar Chutes', number: '72', fromNodeId: 'blackcomb-peak', toNodeId: 'rendezvous', sector: 'Blackcomb', difficulty: 'double_black' }, nodeMap),
    createPisteEdge({ id: 'wb-green-line', name: 'Green Line', number: '12', fromNodeId: 'rendezvous', toNodeId: 'whistler-village', sector: 'Blackcomb', difficulty: 'green' }, nodeMap),
  ];

  return finalizeGraph({
    summary: {
      id: 'whistler-blackcomb',
      name: 'Whistler Blackcomb',
      region: 'British Columbia',
      country: 'Canada',
      continent: 'NA',
      center: [-122.945, 50.088],
      baseElevationM: 653,
      summitElevationM: 2284,
      patrolPhone: '+1 604 935 5555',
      timezone: 'America/Vancouver',
      packSizeKb: 380,
    },
    nodes,
    edges,
    pois: [
      { id: 'wb-poi-roundhouse', name: 'Roundhouse Lodge', kind: 'restaurant', sector: 'Whistler', nodeId: 'roundhouse', lng: -122.9482, lat: 50.0772, elevationM: 1850, hours: '08:30-15:30', isOpenNow: true, dietaryTags: ['vegan', 'vegetarian', 'gluten_free', 'walk_in_friendly'], summary: 'High-alpine food hall with vegan curry bowls and walk-in seating.' },
      { id: 'wb-poi-rendezvous', name: 'Rendezvous Lodge', kind: 'restaurant', sector: 'Blackcomb', nodeId: 'rendezvous', lng: -122.9225, lat: 50.0975, elevationM: 1860, hours: '08:30-15:30', isOpenNow: true, dietaryTags: ['vegetarian', 'gluten_free', 'walk_in_friendly'], summary: 'Blackcomb hub dining with mountain views.' },
      { id: 'wb-poi-patrol', name: 'Whistler Ski Patrol', kind: 'patrol', sector: 'Whistler', nodeId: 'roundhouse', lng: -122.9482, lat: 50.0772, elevationM: 1850, hours: '08:00-16:30', isOpenNow: true, phone: '+1 604 935 5555', dietaryTags: [], summary: 'Central Whistler patrol & rescue dispatch.' },
    ],
    weather: [
      { sector: 'Whistler', summitTempC: -8, baseTempC: 1, windKmh: 24, windDirection: 'SW', visibilityKm: 14, snowDepthCm: 280, newSnow24hCm: 22, avalancheLevel: 3 },
      { sector: 'Blackcomb', summitTempC: -9, baseTempC: 1, windKmh: 26, windDirection: 'SW', visibilityKm: 15, snowDepthCm: 295, newSnow24hCm: 24, avalancheLevel: 3 },
    ],
    webcams: [
      { id: 'wb-cam-roundhouse', name: 'Roundhouse Deck', sector: 'Whistler', elevationM: 1850, visibility: 'Partly Cloudy', windKmh: 22, tempC: -5, updatedAt: '2m ago', skyHue: '#7dd3fc' },
      { id: 'wb-cam-peak', name: 'Whistler Peak', sector: 'Whistler', elevationM: 2182, visibility: 'Snowing', windKmh: 34, tempC: -8, updatedAt: '1m ago', skyHue: '#94a3b8' },
    ],
    peaks: [
      { name: 'Whistler Peak', lng: -122.9565, lat: 50.0598, elevationM: 2182 },
      { name: 'Blackcomb Peak', lng: -122.9052, lat: 50.0884, elevationM: 2284 },
    ],
  });
}

function buildVail(): ResortGraph {
  const nodes: MountainNode[] = [
    { id: 'vail-village', name: 'Vail Village', kind: 'village', sector: 'Front Side', lng: -106.3742, lat: 39.6403, elevationM: 2475 },
    { id: 'lionshead', name: 'Lionshead Village', kind: 'village', sector: 'Front Side', lng: -106.3910, lat: 39.6431, elevationM: 2480 },
    { id: 'mid-vail', name: 'Mid-Vail', kind: 'hut', sector: 'Front Side', lng: -106.3645, lat: 39.6222, elevationM: 3124 },
    { id: 'eagle-nest', name: "Eagle's Nest", kind: 'hut', sector: 'Front Side', lng: -106.3855, lat: 39.6185, elevationM: 3150 },
    { id: 'mountaintop', name: 'Mountaintop', kind: 'summit', sector: 'Back Bowls', lng: -106.3578, lat: 39.6062, elevationM: 3433 },
    { id: 'sun-up-bowl', name: 'Sun Up Bowl Base', kind: 'junction', sector: 'Back Bowls', lng: -106.3425, lat: 39.5960, elevationM: 3020 },
    { id: 'petes-express', name: 'Blue Sky Basin', kind: 'summit', sector: 'Blue Sky Basin', lng: -106.3290, lat: 39.5840, elevationM: 3527 },
  ];
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const edges = [
    createLiftEdge({ id: 'vail-gondola-one', name: 'Gondola One', fromNodeId: 'vail-village', toNodeId: 'mid-vail', sector: 'Front Side', liftType: 'gondola', baseWaitMin: 8, closesAt: '16:00' }, nodeMap),
    createLiftEdge({ id: 'vail-eagle-bahn', name: 'Eagle Bahn Gondola', fromNodeId: 'lionshead', toNodeId: 'eagle-nest', sector: 'Front Side', liftType: 'gondola', baseWaitMin: 7, closesAt: '16:00' }, nodeMap),
    createLiftEdge({ id: 'vail-mountaintop-express', name: 'Mountaintop Express #4', fromNodeId: 'mid-vail', toNodeId: 'mountaintop', sector: 'Front Side', liftType: 'chairlift', baseWaitMin: 6, closesAt: '15:45' }, nodeMap),
    createLiftEdge({ id: 'vail-sun-up-express', name: 'Sun Up Express #9', fromNodeId: 'sun-up-bowl', toNodeId: 'mountaintop', sector: 'Back Bowls', liftType: 'chairlift', baseWaitMin: 5, closesAt: '15:15' }, nodeMap),
    createLiftEdge({ id: 'vail-skyline-express', name: 'Skyline Express #37', fromNodeId: 'sun-up-bowl', toNodeId: 'petes-express', sector: 'Blue Sky Basin', liftType: 'chairlift', baseWaitMin: 5, closesAt: '15:00' }, nodeMap),
    createPisteEdge({ id: 'vail-riva-ridge', name: 'Riva Ridge', number: '4', fromNodeId: 'mid-vail', toNodeId: 'vail-village', sector: 'Front Side', difficulty: 'black' }, nodeMap),
    createPisteEdge({ id: 'vail-lionshead-green', name: 'Born Free', number: '2', fromNodeId: 'eagle-nest', toNodeId: 'lionshead', sector: 'Front Side', difficulty: 'blue' }, nodeMap),
    createPisteEdge({ id: 'vail-swingsville', name: 'Swingsville', number: '1', fromNodeId: 'mountaintop', toNodeId: 'mid-vail', sector: 'Front Side', difficulty: 'blue' }, nodeMap),
    createPisteEdge({ id: 'vail-cappuccino', name: 'Simba', number: '6', fromNodeId: 'eagle-nest', toNodeId: 'mid-vail', sector: 'Front Side', difficulty: 'blue' }, nodeMap),
    createPisteEdge({ id: 'vail-sleepytime', name: 'Sleepytime Road', number: '15', fromNodeId: 'mountaintop', toNodeId: 'sun-up-bowl', sector: 'Back Bowls', difficulty: 'blue' }, nodeMap),
    createPisteEdge({ id: 'vail-lovers-leap', name: "Lover's Leap", number: '31', fromNodeId: 'petes-express', toNodeId: 'sun-up-bowl', sector: 'Blue Sky Basin', difficulty: 'double_black' }, nodeMap),
  ];

  return finalizeGraph({
    summary: {
      id: 'vail',
      name: 'Vail Mountain',
      region: 'Colorado',
      country: 'USA',
      continent: 'NA',
      center: [-106.365, 39.618],
      baseElevationM: 2475,
      summitElevationM: 3527,
      patrolPhone: '+1 970 754 3000',
      timezone: 'America/Denver',
      packSizeKb: 360,
    },
    nodes,
    edges,
    pois: [
      { id: 'vail-poi-mid', name: 'Mid-Vail Terrace', kind: 'restaurant', sector: 'Front Side', nodeId: 'mid-vail', lng: -106.3645, lat: 39.6222, elevationM: 3124, hours: '08:30-15:30', isOpenNow: true, dietaryTags: ['vegan', 'vegetarian', 'gluten_free', 'walk_in_friendly'], summary: 'Central slope-side lodge with plant-based chili and walk-in deck.' },
      { id: 'vail-poi-patrol', name: 'Vail Ski Patrol HQ', kind: 'patrol', sector: 'Back Bowls', nodeId: 'mountaintop', lng: -106.3578, lat: 39.6062, elevationM: 3433, hours: '08:00-16:30', isOpenNow: true, phone: '+1 970 754 3000', dietaryTags: [], summary: 'Mountaintop patrol and Back Bowls avalanche dispatch.' },
    ],
    weather: [
      { sector: 'Front Side', summitTempC: -7, baseTempC: -1, windKmh: 16, windDirection: 'W', visibilityKm: 25, snowDepthCm: 190, newSnow24hCm: 14, avalancheLevel: 2 },
      { sector: 'Back Bowls', summitTempC: -10, baseTempC: -4, windKmh: 24, windDirection: 'NW', visibilityKm: 20, snowDepthCm: 215, newSnow24hCm: 18, avalancheLevel: 3 },
    ],
    webcams: [
      { id: 'vail-cam-mid', name: 'Mid-Vail', sector: 'Front Side', elevationM: 3124, visibility: 'Clear', windKmh: 15, tempC: -6, updatedAt: '3m ago', skyHue: '#38bdf8' },
      { id: 'vail-cam-bowls', name: 'Sun Up Bowl', sector: 'Back Bowls', elevationM: 3433, visibility: 'Clear', windKmh: 24, tempC: -10, updatedAt: '2m ago', skyHue: '#60a5fa' },
    ],
    peaks: [
      { name: 'Blue Sky Basin', lng: -106.3290, lat: 39.5840, elevationM: 3527 },
    ],
  });
}

function buildChamonix(): ResortGraph {
  const nodes: MountainNode[] = [
    { id: 'chamonix-town', name: 'Chamonix-Mont-Blanc', kind: 'village', sector: 'Chamonix Valley', lng: 6.8694, lat: 45.9237, elevationM: 1035 },
    { id: 'plan-de-laiguille', name: "Plan de l'Aiguille", kind: 'lift_top', sector: 'Aiguille du Midi', lng: 6.8855, lat: 45.9012, elevationM: 2317 },
    { id: 'aiguille-du-midi', name: 'Aiguille du Midi', kind: 'summit', sector: 'Aiguille du Midi', lng: 6.8874, lat: 45.8788, elevationM: 3842 },
    { id: 'planpraz', name: 'Planpraz', kind: 'lift_top', sector: 'Brévent', lng: 6.8542, lat: 45.9325, elevationM: 1999 },
    { id: 'brevent', name: 'Le Brévent', kind: 'summit', sector: 'Brévent', lng: 6.8375, lat: 45.9332, elevationM: 2525 },
    { id: 'flegere', name: 'La Flégère', kind: 'hut', sector: 'Flégère', lng: 6.8850, lat: 45.9602, elevationM: 1877 },
  ];
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const edges = [
    createLiftEdge({ id: 'cham-midi-1', name: 'Aiguille du Midi I', fromNodeId: 'chamonix-town', toNodeId: 'plan-de-laiguille', sector: 'Aiguille du Midi', liftType: 'cable_car', baseWaitMin: 12, closesAt: '16:00' }, nodeMap),
    createLiftEdge({ id: 'cham-midi-2', name: 'Aiguille du Midi II', fromNodeId: 'plan-de-laiguille', toNodeId: 'aiguille-du-midi', sector: 'Aiguille du Midi', liftType: 'cable_car', baseWaitMin: 14, closesAt: '15:30' }, nodeMap),
    createLiftEdge({ id: 'cham-planpraz', name: 'Planpraz Gondola', fromNodeId: 'chamonix-town', toNodeId: 'planpraz', sector: 'Brévent', liftType: 'gondola', baseWaitMin: 6, closesAt: '16:15' }, nodeMap),
    createLiftEdge({ id: 'cham-brevent', name: 'Brévent Cable Car', fromNodeId: 'planpraz', toNodeId: 'brevent', sector: 'Brévent', liftType: 'cable_car', baseWaitMin: 7, closesAt: '16:00' }, nodeMap),
    createLiftEdge({ id: 'cham-liaison', name: 'Liaison Brévent-Flégère', fromNodeId: 'planpraz', toNodeId: 'flegere', sector: 'Flégère', liftType: 'gondola', baseWaitMin: 5, closesAt: '16:00' }, nodeMap),
    createPisteEdge({ id: 'cham-vallee-blanche', name: 'Vallée Blanche', number: 'VB', fromNodeId: 'aiguille-du-midi', toNodeId: 'chamonix-town', sector: 'Aiguille du Midi', difficulty: 'yellow' }, nodeMap),
    createPisteEdge({ id: 'cham-charles-bozon', name: 'Charles Bozon', number: '12', fromNodeId: 'brevent', toNodeId: 'planpraz', sector: 'Brévent', difficulty: 'black' }, nodeMap),
    createPisteEdge({ id: 'cham-blanchots', name: 'Les Blanchots', number: '4', fromNodeId: 'planpraz', toNodeId: 'chamonix-town', sector: 'Brévent', difficulty: 'blue' }, nodeMap),
    createPisteEdge({ id: 'cham-flegere-blue', name: 'Trappe Blue', number: '6', fromNodeId: 'flegere', toNodeId: 'planpraz', sector: 'Flégère', difficulty: 'blue' }, nodeMap),
  ];

  return finalizeGraph({
    summary: {
      id: 'chamonix',
      name: 'Chamonix-Mont-Blanc',
      region: 'Haute-Savoie',
      country: 'France',
      continent: 'EU',
      center: [6.869, 45.924],
      baseElevationM: 1035,
      summitElevationM: 3842,
      patrolPhone: '+33 4 50 53 16 89',
      airRescuePhone: '112',
      timezone: 'Europe/Paris',
      packSizeKb: 350,
    },
    nodes,
    edges,
    pois: [
      { id: 'cham-poi-berg', name: 'La Bergerie de Planpraz', kind: 'restaurant', sector: 'Brévent', nodeId: 'planpraz', lng: 6.8542, lat: 45.9325, elevationM: 1999, hours: '09:00-16:00', isOpenNow: true, dietaryTags: ['vegan', 'vegetarian', 'gluten_free', 'walk_in_friendly'], summary: 'Mont-Blanc panorama terrace with Savoyard & plant-based plates.' },
      { id: 'cham-poi-pghm', name: 'PGHM Chamonix Rescue', kind: 'patrol', sector: 'Aiguille du Midi', nodeId: 'plan-de-laiguille', lng: 6.8855, lat: 45.9012, elevationM: 2317, hours: '08:00-18:00', isOpenNow: true, phone: '+33 4 50 53 16 89', dietaryTags: [], summary: 'High-mountain rescue & ski patrol.' },
    ],
    weather: [
      { sector: 'Brévent', summitTempC: -6, baseTempC: 3, windKmh: 19, windDirection: 'W', visibilityKm: 20, snowDepthCm: 195, newSnow24hCm: 15, avalancheLevel: 3 },
      { sector: 'Aiguille du Midi', summitTempC: -15, baseTempC: -4, windKmh: 42, windDirection: 'NW', visibilityKm: 12, snowDepthCm: 360, newSnow24hCm: 28, avalancheLevel: 4 },
    ],
    webcams: [
      { id: 'cham-cam-midi', name: 'Aiguille du Midi', sector: 'Aiguille du Midi', elevationM: 3842, visibility: 'Partly Cloudy', windKmh: 42, tempC: -15, updatedAt: '2m ago', skyHue: '#93c5fd' },
      { id: 'cham-cam-brevent', name: 'Le Brévent', sector: 'Brévent', elevationM: 2525, visibility: 'Clear', windKmh: 19, tempC: -6, updatedAt: '3m ago', skyHue: '#38bdf8' },
    ],
    peaks: [
      { name: 'Mont Blanc', lng: 6.8652, lat: 45.8326, elevationM: 4807 },
      { name: 'Aiguille du Midi', lng: 6.8874, lat: 45.8788, elevationM: 3842 },
    ],
  });
}

function buildStAnton(): ResortGraph {
  const nodes: MountainNode[] = [
    { id: 'st-anton-village', name: 'St. Anton am Arlberg', kind: 'village', sector: 'Galzig', lng: 10.2637, lat: 47.1296, elevationM: 1304 },
    { id: 'galzig', name: 'Galzig', kind: 'lift_top', sector: 'Galzig', lng: 10.2335, lat: 47.1312, elevationM: 2185 },
    { id: 'valluga-1', name: 'Valluga Station I', kind: 'junction', sector: 'Valluga', lng: 10.2145, lat: 47.1520, elevationM: 2650 },
    { id: 'valluga-peak', name: 'Valluga II Summit', kind: 'summit', sector: 'Valluga', lng: 10.2122, lat: 47.1578, elevationM: 2811 },
    { id: 'st-christoph', name: 'St. Christoph', kind: 'hut', sector: 'Galzig', lng: 10.2130, lat: 47.1275, elevationM: 1793 },
    { id: 'rendl', name: 'Rendl Beach', kind: 'hut', sector: 'Rendl', lng: 10.2670, lat: 47.1145, elevationM: 2030 },
  ];
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const edges = [
    createLiftEdge({ id: 'sa-galzigbahn', name: 'Galzigbahn', fromNodeId: 'st-anton-village', toNodeId: 'galzig', sector: 'Galzig', liftType: 'gondola', baseWaitMin: 7, closesAt: '16:15' }, nodeMap),
    createLiftEdge({ id: 'sa-valluga-1', name: 'Vallugabahn I', fromNodeId: 'galzig', toNodeId: 'valluga-1', sector: 'Valluga', liftType: 'cable_car', baseWaitMin: 8, closesAt: '15:45' }, nodeMap),
    createLiftEdge({ id: 'sa-valluga-2', name: 'Vallugabahn II', fromNodeId: 'valluga-1', toNodeId: 'valluga-peak', sector: 'Valluga', liftType: 'cable_car', baseWaitMin: 10, closesAt: '15:30' }, nodeMap),
    createLiftEdge({ id: 'sa-st-christoph', name: 'St. Christophbahn', fromNodeId: 'st-christoph', toNodeId: 'galzig', sector: 'Galzig', liftType: 'chairlift', baseWaitMin: 4, closesAt: '16:15' }, nodeMap),
    createLiftEdge({ id: 'sa-rendlbahn', name: 'Rendlbahn', fromNodeId: 'st-anton-village', toNodeId: 'rendl', sector: 'Rendl', liftType: 'gondola', baseWaitMin: 4, closesAt: '16:15' }, nodeMap),
    createPisteEdge({ id: 'sa-kandahar', name: 'Kandahar Galzig', number: '50', fromNodeId: 'galzig', toNodeId: 'st-anton-village', sector: 'Galzig', difficulty: 'red' }, nodeMap),
    createPisteEdge({ id: 'sa-osthang', name: 'Osthang Blue', number: '55', fromNodeId: 'galzig', toNodeId: 'st-christoph', sector: 'Galzig', difficulty: 'blue' }, nodeMap),
    createPisteEdge({ id: 'sa-mattun', name: 'Mattun Skiroute', number: '100', fromNodeId: 'valluga-1', toNodeId: 'st-anton-village', sector: 'Valluga', difficulty: 'black' }, nodeMap),
    createPisteEdge({ id: 'sa-valluga-nord', name: 'Valluga Nord', number: '101', fromNodeId: 'valluga-peak', toNodeId: 'valluga-1', sector: 'Valluga', difficulty: 'yellow' }, nodeMap),
    createPisteEdge({ id: 'sa-rendl-valley', name: 'Rendl Talabfahrt', number: '1', fromNodeId: 'rendl', toNodeId: 'st-anton-village', sector: 'Rendl', difficulty: 'red' }, nodeMap),
  ];

  return finalizeGraph({
    summary: {
      id: 'st-anton',
      name: 'St. Anton am Arlberg',
      region: 'Tyrol',
      country: 'Austria',
      continent: 'EU',
      center: [10.240, 47.132],
      baseElevationM: 1304,
      summitElevationM: 2811,
      patrolPhone: '+43 5446 2352',
      airRescuePhone: '140',
      timezone: 'Europe/Vienna',
      packSizeKb: 340,
    },
    nodes,
    edges,
    pois: [
      { id: 'sa-poi-rendl', name: 'Rendl Beach Restaurant', kind: 'restaurant', sector: 'Rendl', nodeId: 'rendl', lng: 10.2670, lat: 47.1145, elevationM: 2030, hours: '09:00-16:00', isOpenNow: true, dietaryTags: ['vegan', 'vegetarian', 'gluten_free', 'walk_in_friendly'], summary: 'Sunny Rendl terrace with vegan bowls and walk-in self-service.' },
      { id: 'sa-poi-patrol', name: 'Bergrettung St. Anton', kind: 'patrol', sector: 'Galzig', nodeId: 'galzig', lng: 10.2335, lat: 47.1312, elevationM: 2185, hours: '08:00-17:00', isOpenNow: true, phone: '+43 5446 2352', dietaryTags: [], summary: 'Arlberg mountain rescue & patrol station.' },
    ],
    weather: [
      { sector: 'Galzig', summitTempC: -5, baseTempC: 1, windKmh: 18, windDirection: 'NW', visibilityKm: 18, snowDepthCm: 205, newSnow24hCm: 16, avalancheLevel: 2 },
      { sector: 'Valluga', summitTempC: -10, baseTempC: -2, windKmh: 32, windDirection: 'NW', visibilityKm: 12, snowDepthCm: 275, newSnow24hCm: 22, avalancheLevel: 3 },
    ],
    webcams: [
      { id: 'sa-cam-galzig', name: 'Galzig Panorama', sector: 'Galzig', elevationM: 2185, visibility: 'Clear', windKmh: 18, tempC: -5, updatedAt: '2m ago', skyHue: '#38bdf8' },
      { id: 'sa-cam-valluga', name: 'Valluga Summit', sector: 'Valluga', elevationM: 2811, visibility: 'Partly Cloudy', windKmh: 32, tempC: -10, updatedAt: '3m ago', skyHue: '#60a5fa' },
    ],
    peaks: [
      { name: 'Valluga', lng: 10.2122, lat: 47.1578, elevationM: 2811 },
    ],
  });
}

export const TOP_5_RESORT_GRAPHS: ResortGraph[] = [
  buildZermattCervinia(),
  buildWhistlerBlackcomb(),
  buildVail(),
  buildChamonix(),
  buildStAnton(),
];
