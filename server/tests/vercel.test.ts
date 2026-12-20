import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { resetDownloadsCache } from '../src/routes/downloads.js';
import { signShareToken, verifySignedShareToken } from '../src/routes/share.js';
import { MemoryStore } from '../src/store.js';
import { createVercelApp } from '../src/vercelHandler.js';

describe('Vercel Serverless Handler, MemoryStore & Downloads', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    resetDownloadsCache();
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('persists and reloads MemoryStore state from snapshot file', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alpinesync-mem-'));
    tempDirs.push(dir);
    const snapshotPath = path.join(dir, 'state.json');

    const storeA = new MemoryStore({ snapshotPath });
    storeA.ensureGroup('ALPINE-2026', 'zermatt-cervinia', 'Zermatt Crew');
    storeA.setOpsOverride('zermatt-cervinia', 'gant-blauherd-gondola', 'wind_hold');
    storeA.insertMeetupPin({
      id: 'pin_1',
      groupCode: 'ALPINE-2026',
      resortId: 'zermatt-cervinia',
      nodeId: 'findlerhof',
      label: 'Findlerhof',
      createdBy: 'Maya Chen',
      lng: 7.77,
      lat: 46.003,
      elevationM: 2050,
      createdAtMs: 1_700_000_000_000,
    });
    storeA.insertRunLog({
      id: 'run_1',
      resortId: 'zermatt-cervinia',
      startedAtMs: 1_700_000_000_000,
      endedAtMs: 1_700_000_300_000,
      verticalM: 450,
      distanceM: 2800,
      topSpeedKmh: 52,
      runsCount: 1,
      liftsCount: 1,
      track: [
        {
          lng: 7.78,
          lat: 46.01,
          elevationM: 2500,
          speedKmh: 45,
          bearingDeg: 220,
          state: 'descending',
          timestampMs: 1_700_000_100_000,
        },
      ],
    });
    storeA.close();

    const storeB = new MemoryStore({ snapshotPath });
    expect(storeB.getGroup('ALPINE-2026')?.name).toBe('Zermatt Crew');
    expect(storeB.getOpsOverrides('zermatt-cervinia')['gant-blauherd-gondola']).toBe(
      'wind_hold',
    );
    expect(storeB.getMeetupPins('ALPINE-2026')).toHaveLength(1);
    expect(storeB.getRunLog('run_1')?.verticalM).toBe(450);
    expect(storeB.deleteRunLog('run_1')).toBe(true);
    expect(storeB.getRunLog('run_1')).toBeNull();
  });

  it('returns realtimeMode: "poll" from GET /api/health on Vercel handler', async () => {
    const app = createVercelApp({ snapshotPath: null });
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.service).toBe('alpinesync-server');
    expect(res.body.realtimeMode).toBe('poll');
  });

  it('recovers signed share tokens across cold starts and rejects tampered/expired tokens', async () => {
    const appA = createVercelApp({ snapshotPath: null });
    const createRes = await request(appA).post('/api/share').send({
      groupCode: 'ALPINE-2026',
      resortId: 'zermatt-cervinia',
      createdBy: 'Maya Chen',
      ttlMinutes: 60,
    });
    expect(createRes.status).toBe(201);
    const token = createRes.body.token as string;
    expect(token.startsWith('v1.')).toBe(true);
    expect(token.split('.')).toHaveLength(3);

    // Cold-start instance with empty MemoryStore
    const appB = createVercelApp({ snapshotPath: null });
    const recoverRes = await request(appB).get(`/api/share/${token}`);
    expect(recoverRes.status).toBe(200);
    expect(recoverRes.body.session.token).toBe(token);
    expect(recoverRes.body.session.groupCode).toBe('ALPINE-2026');
    expect(recoverRes.body.snapshot.members).toHaveLength(0);

    // Tampered signature -> 404
    const parts = token.split('.');
    const tampered = `${parts[0]}.${parts[1]}.aaaaaaaa`;
    expect(verifySignedShareToken(tampered)).toBeNull();
    const tamperedRes = await request(appB).get(`/api/share/${tampered}`);
    expect(tamperedRes.status).toBe(404);

    // Expired signed token -> 410 even on cold start
    const expiredToken = signShareToken({
      groupCode: 'ALPINE-2026',
      resortId: 'zermatt-cervinia',
      createdBy: 'Maya Chen',
      expiresAtMs: Date.now() - 60_000,
    });
    const expiredRes = await request(appB).get(`/api/share/${expiredToken}`);
    expect(expiredRes.status).toBe(410);
  });

  it('starts groups with zero fake members and records real opt-in telemetry via /poll', async () => {
    const app = createVercelApp({ snapshotPath: null });
    const initialPoll = await request(app).get('/api/groups/ALPINE-2026/poll');
    expect(initialPoll.status).toBe(200);
    expect(initialPoll.body.members).toHaveLength(0);

    const optInRes = await request(app)
      .post('/api/groups/ALPINE-2026/opt-in')
      .send({
        memberId: 'rider-1',
        memberName: 'Alex Rider',
        resortId: 'zermatt-cervinia',
        sharingActive: true,
        lng: 7.775,
        lat: 46.006,
        elevationM: 2240,
      });
    expect(optInRes.status).toBe(200);

    const pollRes = await request(app).get('/api/groups/ALPINE-2026/poll');
    expect(pollRes.status).toBe(200);
    expect(pollRes.body.members).toHaveLength(1);
    expect(pollRes.body.members[0].name).toBe('Alex Rider');
  });

  it('serves /api/downloads dynamically from GitHub /releases/latest with 302 redirects', async () => {
    const requestedUrls: string[] = [];
    const mockFetch = (async (input: RequestInfo | URL) => {
      requestedUrls.push(String(input));
      return new Response(
        JSON.stringify({
          tag_name: 'v1.1.0',
          published_at: '2026-02-01T12:00:00Z',
          html_url: 'https://github.com/mcaskey/alpinesync/releases/tag/v1.1.0',
          assets: [
            {
              name: 'AlpineSync-android.apk',
              browser_download_url:
                'https://github.com/mcaskey/alpinesync/releases/download/v1.1.0/AlpineSync-android.apk',
              size: 19_200_000,
              digest: 'sha256:deadbeef1234',
            },
            {
              name: 'AlpineSync-ios.ipa',
              browser_download_url:
                'https://github.com/mcaskey/alpinesync/releases/download/v1.1.0/AlpineSync-ios.ipa',
              size: 25_100_000,
              digest: 'sha256:cafebabe5678',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const app = createVercelApp({ snapshotPath: null, fetchImpl: mockFetch });

    const manifestRes = await request(app).get('/api/downloads');
    expect(manifestRes.status).toBe(200);
    expect(requestedUrls[0]).toBe(
      'https://api.github.com/repos/mcaskey/alpinesync/releases/latest',
    );
    expect(manifestRes.body.version).toBe('1.1.0');
    expect(manifestRes.body.tag).toBe('v1.1.0');
    expect(manifestRes.body.android.published).toBe(true);
    expect(manifestRes.body.android.sizeBytes).toBe(19_200_000);
    expect(manifestRes.body.android.sha256).toBe('deadbeef1234');
    expect(manifestRes.body.ios.published).toBe(true);
    expect(manifestRes.body.ios.sizeBytes).toBe(25_100_000);
    expect(manifestRes.body.ios.sha256).toBe('cafebabe5678');
    expect(manifestRes.body.ios.mobileconfigPath).toBe(
      '/downloads/AlpineSync-iOS.mobileconfig',
    );

    const androidRedirect = await request(app).get('/api/downloads/android');
    expect(androidRedirect.status).toBe(302);
    expect(androidRedirect.headers.location).toBe(
      'https://github.com/mcaskey/alpinesync/releases/download/v1.1.0/AlpineSync-android.apk',
    );

    const iosRedirect = await request(app).get('/api/downloads/ios');
    expect(iosRedirect.status).toBe(302);
    expect(iosRedirect.headers.location).toBe(
      'https://github.com/mcaskey/alpinesync/releases/download/v1.1.0/AlpineSync-ios.ipa',
    );
  });

  it('falls back cleanly when GitHub release is not yet published', async () => {
    const mockFetch404 = (async () =>
      new Response('Not Found', { status: 404 })) as typeof fetch;

    const app = createVercelApp({
      snapshotPath: null,
      fetchImpl: mockFetch404,
    });
    const res = await request(app).get('/api/downloads');
    expect(res.status).toBe(200);
    expect(res.body.version).toBe('1.6.0');
    expect(res.body.android.published).toBe(false);
    expect(res.body.android.url).toBe(
      'https://github.com/mcaskey/alpinesync/releases/download/v1.6.0/AlpineSync-android.apk',
    );
    expect(res.body.ios.published).toBe(false);
    expect(res.body.ios.mobileconfigPath).toBe(
      '/downloads/AlpineSync-iOS.mobileconfig',
    );
  });

  it('supports custom group creation, opt-in toggle, meetup pin deletion, stateless spectator lunch pins, and clockMin on Vercel handler', async () => {
    const app = createVercelApp({ snapshotPath: null });

    const createGroup = await request(app).post('/api/groups').send({
      groupCode: 'vail-summit',
      resortId: 'vail',
      memberName: 'Casey Stone',
      sharingActive: true,
    });
    expect(createGroup.status).toBe(200);
    expect(createGroup.body.groupCode).toBe('VAIL-SUMMIT');
    expect(createGroup.body.resortId).toBe('vail');
    expect(
      (createGroup.body.members as Array<{ id: string; sharingActive: boolean }>).find(
        (m) => m.id === 'user-self',
      )?.sharingActive,
    ).toBe(true);

    const optOut = await request(app)
      .post('/api/groups/VAIL-SUMMIT/opt-in')
      .send({
        memberId: 'user-self',
        sharingActive: false,
      });
    expect(optOut.status).toBe(200);
    expect(optOut.body.member.sharingActive).toBe(false);

    // Stateless signed share token recovery on cold-started Vercel instance for POST /api/share/:token/meetup
    const statelessToken = signShareToken({
      groupCode: 'VAIL-SUMMIT',
      resortId: 'vail',
      createdBy: 'Casey Stone',
      expiresAtMs: Date.now() + 60 * 60 * 1000,
    });
    const vailPack = await request(app).get('/api/resorts/vail/pack');
    const targetNodeId = vailPack.body.graph.nodes[0].id as string;

    const lunchPinRes = await request(app)
      .post(`/api/share/${statelessToken}/meetup`)
      .send({
        nodeId: targetNodeId,
        label: 'Two Elk Family Lunch',
        note: 'Meet near gondola top',
        createdBy: 'Grandma',
      });
    expect(lunchPinRes.status).toBe(201);
    expect(lunchPinRes.body.pin.createdBy).toBe('Grandma');
    expect(lunchPinRes.body.pin.groupCode).toBe('VAIL-SUMMIT');

    const groupPoll = await request(app).get(
      '/api/groups/VAIL-SUMMIT/poll?resortId=vail',
    );
    expect(groupPoll.status).toBe(200);
    expect(groupPoll.body.meetupPins).toHaveLength(1);

    const pinId = lunchPinRes.body.pin.id as string;
    const deleteRes = await request(app).delete(
      `/api/groups/VAIL-SUMMIT/meetup/${pinId}`,
    );
    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.deleted).toBe(true);

    const afterDeletePoll = await request(app).get(
      '/api/groups/VAIL-SUMMIT/poll?resortId=vail',
    );
    expect(afterDeletePoll.body.meetupPins).toHaveLength(0);

    // Cross-border last-lift clockMin override on Vercel /poll
    const lastLiftPoll = await request(app).get(
      '/api/groups/ALPINE-2026/poll?resortId=zermatt-cervinia&clockMin=885',
    );
    expect(lastLiftPoll.status).toBe(200);
    expect(lastLiftPoll.body.lastLiftAlerts.length).toBeGreaterThan(0);
  });
});
