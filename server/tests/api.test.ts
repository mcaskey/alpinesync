import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createAppServer, type AppServerInstance } from '../src/index.js';

function waitForWsEvent<T extends { type: string }>(
  ws: WebSocket,
  predicate: (event: T) => boolean,
  timeoutMs = 3000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.off('message', onMessage);
      reject(new Error('Timed out waiting for WebSocket event'));
    }, timeoutMs);

    const onMessage = (raw: WebSocket.RawData) => {
      try {
        const parsed = JSON.parse(raw.toString('utf8')) as T;
        if (predicate(parsed)) {
          clearTimeout(timer);
          ws.off('message', onMessage);
          resolve(parsed);
        }
      } catch {
        // Ignore malformed frames
      }
    };

    ws.on('message', onMessage);
  });
}

describe('AlpineSync Server API & WebSocket Hub', () => {
  let instance: AppServerInstance;
  let baseUrl: string;
  let wsUrl: string;
  let tempClientDist: string;

  beforeAll(async () => {
    tempClientDist = fs.mkdtempSync(path.join(os.tmpdir(), 'alpinesync-dist-'));
    fs.writeFileSync(
      path.join(tempClientDist, 'index.html'),
      '<!doctype html><html><body>AlpineSync SPA</body></html>',
      'utf8',
    );

    instance = createAppServer({
      dbPath: ':memory:',
      startSimulator: false,
      clientDistPath: tempClientDist,
    });

    await new Promise<void>((resolve) => {
      instance.server.listen(0, '127.0.0.1', () => resolve());
    });

    const address = instance.server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Failed to bind test server');
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
    wsUrl = `ws://127.0.0.1:${address.port}/ws`;
  });

  afterAll(async () => {
    await instance.close();
    fs.rmSync(tempClientDist, { recursive: true, force: true });
  });

  it('serves GET /api/health', async () => {
    const res = await request(baseUrl).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.service).toBe('alpinesync-server');
  });

  it('serves SPA fallback for / and /share/:token without intercepting /api/*', async () => {
    const rootRes = await request(baseUrl).get('/');
    expect(rootRes.status).toBe(200);
    expect(rootRes.text).toContain('AlpineSync SPA');

    const sharePageRes = await request(baseUrl).get('/share/demo-token');
    expect(sharePageRes.status).toBe(200);
    expect(sharePageRes.text).toContain('AlpineSync SPA');
  });

  it('seeds ALPINE-2026 with Maya, Liam, and Elena and supports HTTP polling', async () => {
    const res = await request(baseUrl).get('/api/groups/ALPINE-2026');
    expect(res.status).toBe(200);
    expect(res.body.groupCode).toBe('ALPINE-2026');
    expect(res.body.resortId).toBe('zermatt-cervinia');
    expect(res.body.members).toHaveLength(3);

    const names = (res.body.members as Array<{ name: string }>).map(
      (m) => m.name,
    );
    expect(names).toEqual(
      expect.arrayContaining(['Maya Chen', 'Liam Novak', 'Elena Rossi']),
    );

    const pollRes = await request(baseUrl).get('/api/groups/ALPINE-2026/poll');
    expect(pollRes.status).toBe(200);
    expect(pollRes.body.members).toHaveLength(3);
  });

  it('persists telemetry and meetup pins via REST', async () => {
    const telRes = await request(baseUrl)
      .post('/api/groups/ALPINE-2026/telemetry')
      .send({
        memberId: 'maya',
        lng: 7.779,
        lat: 46.009,
        elevationM: 2410,
        speedKmh: 21,
        bearingDeg: 65,
        batteryPct: 84,
      });
    expect(telRes.status).toBe(200);
    expect(telRes.body.ok).toBe(true);
    expect(telRes.body.member.elevationM).toBe(2410);

    const pinRes = await request(baseUrl)
      .post('/api/groups/ALPINE-2026/meetup')
      .send({
        resortId: 'zermatt-cervinia',
        nodeId: 'findlerhof',
        label: 'Findlerhof Lunch',
        note: 'Sunny terrace table',
        createdBy: 'Liam Novak',
        lng: 7.7705,
        lat: 46.0031,
        elevationM: 2050,
      });
    expect(pinRes.status).toBe(201);
    expect(pinRes.body.label).toBe('Findlerhof Lunch');

    const groupRes = await request(baseUrl).get('/api/groups/ALPINE-2026');
    expect(groupRes.body.meetupPins.length).toBeGreaterThanOrEqual(1);
  });

  it('creates and validates expiring spectator share sessions (200 / 404 / 410)', async () => {
    const createRes = await request(baseUrl).post('/api/share').send({
      groupCode: 'ALPINE-2026',
      resortId: 'zermatt-cervinia',
      createdBy: 'Maya Chen',
      ttlMinutes: 120,
    });
    expect(createRes.status).toBe(201);
    expect(createRes.body.token).toBeTruthy();
    expect(createRes.body.urlPath).toBe(`/share/${createRes.body.token}`);

    const getRes = await request(baseUrl).get(
      `/api/share/${createRes.body.token}`,
    );
    expect(getRes.status).toBe(200);
    expect(getRes.body.session.token).toBe(createRes.body.token);
    expect(getRes.body.snapshot.members).toHaveLength(3);

    const missingRes = await request(baseUrl).get('/api/share/nonexistent');
    expect(missingRes.status).toBe(404);

    const expiredCreate = await request(baseUrl).post('/api/share').send({
      groupCode: 'ALPINE-2026',
      resortId: 'zermatt-cervinia',
      expiresAtMs: Date.now() - 10_000,
    });
    expect(expiredCreate.status).toBe(201);

    const expiredGet = await request(baseUrl).get(
      `/api/share/${expiredCreate.body.token}`,
    );
    expect(expiredGet.status).toBe(410);
  });

  it('updates ops status, submits wait samples, and toggles simulator', async () => {
    const opsRes = await request(baseUrl).post('/api/ops/status').send({
      resortId: 'zermatt-cervinia',
      edgeId: 'gant-blauherd-gondola',
      status: 'wind_hold',
    });
    expect(opsRes.status).toBe(200);
    expect(opsRes.body.opsOverrides['gant-blauherd-gondola']).toBe('wind_hold');

    const waitRes = await request(baseUrl).post('/api/ops/wait-sample').send({
      resortId: 'zermatt-cervinia',
      liftId: 'gant-blauherd-gondola',
      dwellSec: 540,
    });
    expect(waitRes.status).toBe(201);
    expect(waitRes.body.ok).toBe(true);
    expect(waitRes.body.estimate.liftId).toBe('gant-blauherd-gondola');

    const simRes = await request(baseUrl).post('/api/ops/simulator').send({
      tick: true,
    });
    expect(simRes.status).toBe(200);
    expect(simRes.body.members).toHaveLength(3);
  });

  it('persists and deletes run logs with track points', async () => {
    const createRes = await request(baseUrl)
      .post('/api/runs')
      .send({
        resortId: 'zermatt-cervinia',
        verticalM: 520,
        distanceM: 3400,
        topSpeedKmh: 58.4,
        runsCount: 1,
        liftsCount: 1,
        track: [
          {
            lng: 7.786,
            lat: 46.012,
            elevationM: 2570,
            speedKmh: 12,
            bearingDeg: 220,
            state: 'descending',
            timestampMs: Date.now() - 120_000,
          },
          {
            lng: 7.77,
            lat: 46.003,
            elevationM: 2050,
            speedKmh: 58.4,
            bearingDeg: 235,
            state: 'descending',
            timestampMs: Date.now(),
          },
        ],
      });
    expect(createRes.status).toBe(201);
    const runId = createRes.body.id as string;

    const listRes = await request(baseUrl).get('/api/runs');
    expect(listRes.status).toBe(200);
    expect(
      (listRes.body as Array<{ id: string }>).some((r) => r.id === runId),
    ).toBe(true);

    const delRes = await request(baseUrl).delete(`/api/runs/${runId}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.deleted).toBe(true);

    const delMissing = await request(baseUrl).delete(`/api/runs/${runId}`);
    expect(delMissing.status).toBe(404);
  });

  it('supports WebSocket subscribe, compact <120B telemetry, and live broadcasts', async () => {
    const ws = new WebSocket(wsUrl);
    await new Promise<void>((resolve, reject) => {
      ws.once('open', () => resolve());
      ws.once('error', reject);
    });

    const snapshotPromise = waitForWsEvent<{
      type: string;
      groupCode: string;
      members: unknown[];
    }>(ws, (e) => e.type === 'group_snapshot');

    ws.send(
      JSON.stringify({
        type: 'subscribe',
        groupCode: 'ALPINE-2026',
        resortId: 'zermatt-cervinia',
      }),
    );

    const snapshot = await snapshotPromise;
    expect(snapshot.groupCode).toBe('ALPINE-2026');
    expect(snapshot.members).toHaveLength(3);

    const compactPacket = JSON.stringify({
      t: 'tel',
      g: 'ALPINE-2026',
      m: 'liam',
      x: 7.775,
      y: 46.006,
      z: 2240,
      s: 42,
      b: 240,
    });
    expect(Buffer.byteLength(compactPacket, 'utf8')).toBeLessThan(120);

    const memberUpdatePromise = waitForWsEvent<{
      type: string;
      member: { id: string; elevationM: number };
    }>(ws, (e) => e.type === 'member_update' && e.member.id === 'liam');

    ws.send(compactPacket);
    const memberUpdate = await memberUpdatePromise;
    expect(memberUpdate.member.elevationM).toBe(2240);

    const opsPromise = waitForWsEvent<{
      type: string;
      edgeId: string;
      status: string;
    }>(ws, (e) => e.type === 'ops_update');

    await request(baseUrl).post('/api/ops/status').send({
      resortId: 'zermatt-cervinia',
      edgeId: 'gant-blauherd-gondola',
      status: 'open',
    });

    const opsEvent = await opsPromise;
    expect(opsEvent.edgeId).toBe('gant-blauherd-gondola');
    expect(opsEvent.status).toBe('open');

    ws.close();
  });

  it('exposes 50 resorts, resort pack, routing, intercept, and SOS endpoints', async () => {
    const resortsRes = await request(baseUrl).get('/api/resorts');
    expect(resortsRes.status).toBe(200);
    expect(Array.isArray(resortsRes.body)).toBe(true);
    expect(resortsRes.body.length).toBe(50);

    const packRes = await request(baseUrl).get(
      '/api/resorts/zermatt-cervinia/pack',
    );
    expect(packRes.status).toBe(200);
    expect(packRes.body.resortId).toBe('zermatt-cervinia');
    expect(packRes.body.graph.nodes.length).toBeGreaterThan(0);

    const nodes = packRes.body.graph.nodes as Array<{ id: string }>;
    const routeRes = await request(baseUrl)
      .post('/api/route')
      .send({
        resortId: 'zermatt-cervinia',
        fromNodeId: nodes[0].id,
        toNodeId: nodes[nodes.length - 1].id,
        preferences: {
          avoidBlack: false,
          avoidDoubleBlack: true,
          avoidDragLifts: false,
          pisteOnly: false,
        },
      });
    expect(routeRes.status).toBe(200);
    expect(typeof routeRes.body.found).toBe('boolean');

    const interceptRes = await request(baseUrl)
      .post('/api/route/intercept')
      .send({
        resortId: 'zermatt-cervinia',
        selfNodeId: nodes[0].id,
        friendId: 'liam',
        friendNodeId: nodes[Math.min(1, nodes.length - 1)].id,
        preferences: {
          avoidBlack: false,
          avoidDoubleBlack: true,
          avoidDragLifts: false,
          pisteOnly: false,
        },
      });
    expect(interceptRes.status).toBe(200);
    expect(typeof interceptRes.body.found).toBe('boolean');

    const sosRes = await request(baseUrl).post('/api/sos').send({
      resortId: 'zermatt-cervinia',
      lng: 7.775,
      lat: 46.006,
      elevationM: 2240,
    });
    expect(sosRes.status).toBe(200);
    expect(sosRes.body.resortId).toBe('zermatt-cervinia');
    expect(sosRes.body.patrolPhone).toBeTruthy();
  });

  it('creates custom resort groups, isolates SQLite group members, and enforces opt-in session privacy', async () => {
    const createVail = await request(baseUrl).post('/api/groups').send({
      groupCode: 'vail powder 99',
      resortId: 'vail',
      memberName: 'Alex Rivera',
      sharingActive: false,
    });
    expect(createVail.status).toBe(200);
    expect(createVail.body.groupCode).toBe('VAIL-POWDER-99');
    expect(createVail.body.resortId).toBe('vail');
    expect(createVail.body.sessionExpiresAtMs).toBeGreaterThan(Date.now());

    const vailMembers = createVail.body.members as Array<{
      id: string;
      name: string;
      resortId: string;
      sharingActive: boolean;
      lng: number;
    }>;
    // 4 seeded demo riders + caller user-self
    expect(vailMembers.length).toBeGreaterThanOrEqual(5);
    const selfInitial = vailMembers.find((m) => m.id === 'user-self');
    expect(selfInitial).toBeDefined();
    expect(selfInitial?.name).toBe('Alex Rivera');
    expect(selfInitial?.resortId).toBe('vail');
    expect(selfInitial?.sharingActive).toBe(false);

    // Second custom group on another resort must not collide in SQLite
    const createWhistler = await request(baseUrl).post('/api/groups').send({
      groupCode: 'whistler-crew',
      resortId: 'whistler-blackcomb',
      memberName: 'Jordan Lee',
      sharingActive: true,
    });
    expect(createWhistler.status).toBe(200);
    expect(createWhistler.body.groupCode).toBe('WHISTLER-CREW');
    expect(createWhistler.body.resortId).toBe('whistler-blackcomb');

    const vailCheck = await request(baseUrl).get('/api/groups/VAIL-POWDER-99');
    expect(
      (vailCheck.body.members as Array<{ id: string; name: string }>).find(
        (m) => m.id === 'user-self',
      )?.name,
    ).toBe('Alex Rivera');

    // Opt-in ON activates live pin
    const optInOn = await request(baseUrl)
      .post('/api/groups/VAIL-POWDER-99/opt-in')
      .send({
        memberId: 'user-self',
        memberName: 'Alex Rivera',
        resortId: 'vail',
        sharingActive: true,
        lng: -106.355,
        lat: 39.606,
        elevationM: 3120,
      });
    expect(optInOn.status).toBe(200);
    expect(optInOn.body.ok).toBe(true);
    expect(optInOn.body.member.sharingActive).toBe(true);
    expect(optInOn.body.member.elevationM).toBe(3120);
    expect(optInOn.body.sessionExpiresAtMs).toBeGreaterThan(Date.now());

    // Opt-in OFF pauses live location sharing and blocks live coordinate overwrites
    const optInOff = await request(baseUrl)
      .post('/api/groups/VAIL-POWDER-99/opt-in')
      .send({
        memberId: 'user-self',
        memberName: 'Alex Rivera',
        resortId: 'vail',
        sharingActive: false,
      });
    expect(optInOff.status).toBe(200);
    expect(optInOff.body.ok).toBe(true);
    expect(optInOff.body.member.sharingActive).toBe(false);

    const blockedTel = await request(baseUrl)
      .post('/api/groups/VAIL-POWDER-99/telemetry')
      .send({
        memberId: 'user-self',
        lng: -106.31,
        lat: 39.64,
        elevationM: 3450,
        speedKmh: 45,
        bearingDeg: 180,
      });
    expect(blockedTel.status).toBe(200);
    expect(blockedTel.body.member.sharingActive).toBe(false);
    expect(blockedTel.body.member.elevationM).not.toBe(3450);
  });

  it('deletes completed meetup pins, coordinates spectator lunch pins, and honors clockMin on /poll', async () => {
    const pinRes = await request(baseUrl)
      .post('/api/groups/ALPINE-2026/meetup')
      .send({
        resortId: 'zermatt-cervinia',
        nodeId: 'chez-vrony',
        label: 'Chez Vrony Espresso',
        createdBy: 'Maya Chen',
      });
    expect(pinRes.status).toBe(201);
    const pinId = pinRes.body.id as string;

    const delPinRes = await request(baseUrl).delete(
      `/api/groups/ALPINE-2026/meetup/${pinId}`,
    );
    expect(delPinRes.status).toBe(200);
    expect(delPinRes.body.deleted).toBe(true);

    const delAgainRes = await request(baseUrl).delete(
      `/api/groups/ALPINE-2026/meetup/${pinId}`,
    );
    expect(delAgainRes.status).toBe(404);

    // Spectator lunch meetup coordination + live WS broadcast
    const shareRes = await request(baseUrl).post('/api/share').send({
      groupCode: 'ALPINE-2026',
      resortId: 'zermatt-cervinia',
      createdBy: 'Maya Chen',
      ttlMinutes: 90,
    });
    expect(shareRes.status).toBe(201);
    const token = shareRes.body.token as string;

    const ws = new WebSocket(wsUrl);
    await new Promise<void>((resolve, reject) => {
      ws.once('open', () => resolve());
      ws.once('error', reject);
    });
    const subSnap = waitForWsEvent<{ type: string }>(
      ws,
      (e) => e.type === 'group_snapshot',
    );
    ws.send(
      JSON.stringify({
        type: 'subscribe',
        groupCode: 'ALPINE-2026',
        resortId: 'zermatt-cervinia',
      }),
    );
    await subSnap;

    const wsPinPromise = waitForWsEvent<{
      type: string;
      pin: { id: string; label: string; createdBy: string };
    }>(ws, (e) => e.type === 'meetup_pin');

    const spectatorMeetupRes = await request(baseUrl)
      .post(`/api/share/${token}/meetup`)
      .send({
        nodeId: 'findlerhof',
        label: 'Family Lunch at Findlerhof',
        note: 'Pedestrian path from Sunnegga',
      });
    expect(spectatorMeetupRes.status).toBe(201);
    expect(spectatorMeetupRes.body.pin.nodeId).toBe('findlerhof');
    expect(spectatorMeetupRes.body.pin.createdBy).toBe('Spectator Companion');
    expect(typeof spectatorMeetupRes.body.pin.lng).toBe('number');
    expect(typeof spectatorMeetupRes.body.pin.lat).toBe('number');

    const wsPinEvent = await wsPinPromise;
    expect(wsPinEvent.pin.id).toBe(spectatorMeetupRes.body.pin.id);
    expect(wsPinEvent.pin.label).toBe('Family Lunch at Findlerhof');
    ws.close();

    // Invalid and expired share token checks on POST /api/share/:token/meetup
    const badTokenRes = await request(baseUrl)
      .post('/api/share/invalid-token/meetup')
      .send({ nodeId: 'findlerhof', label: 'Lunch' });
    expect(badTokenRes.status).toBe(404);

    const expiredShare = await request(baseUrl).post('/api/share').send({
      groupCode: 'ALPINE-2026',
      resortId: 'zermatt-cervinia',
      expiresAtMs: Date.now() - 5_000,
    });
    const expiredMeetupRes = await request(baseUrl)
      .post(`/api/share/${expiredShare.body.token}/meetup`)
      .send({ nodeId: 'findlerhof', label: 'Late Lunch' });
    expect(expiredMeetupRes.status).toBe(410);

    // Resort-timezone-aware clockMin override on /poll (14:45 = 885 min)
    const afternoonPoll = await request(baseUrl).get(
      '/api/groups/ALPINE-2026/poll?resortId=zermatt-cervinia&clockMin=885',
    );
    expect(afternoonPoll.status).toBe(200);
    expect(afternoonPoll.body.lastLiftAlerts.length).toBeGreaterThan(0);

    const morningPoll = await request(baseUrl).get(
      '/api/groups/ALPINE-2026/poll?resortId=zermatt-cervinia&clockMin=540',
    );
    expect(morningPoll.status).toBe(200);
    expect(morningPoll.body.lastLiftAlerts).toHaveLength(0);
  });
});
