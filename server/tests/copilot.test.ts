import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVercelApp } from '../src/vercelHandler.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Copilot API routes (/api/copilot/*)', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  describe('GET /api/copilot/status', () => {
    it('reports availability booleans without leaking secrets', async () => {
      delete process.env.GEMINI_API_KEY;
      delete process.env.GOOGLE_GEMINI_API_KEY;
      delete process.env.GOOGLE_API_KEY;
      delete process.env.GOOGLE_METAL_URL;
      delete process.env.SMART_LLM_BASE_URL;

      const app = createVercelApp();
      const resEmpty = await request(app).get('/api/copilot/status');
      expect(resEmpty.status).toBe(200);
      expect(resEmpty.body).toEqual({
        ok: true,
        geminiChatAvailable: false,
        geminiLiveAvailable: false,
        metalConfigured: false,
        chatModel: 'gemini-3.5-flash-lite',
        liveModel: 'gemini-4-live',
      });

      const secretKey = 'AIzaSyTestSecretKeyValue12345';
      const secretMetal = 'https://secret-metal.trycloudflare.com/v1';
      process.env.GEMINI_API_KEY = secretKey;
      process.env.GOOGLE_METAL_URL = secretMetal;
      process.env.GOOGLE_GEMINI_COPILOT_MODEL = 'gemini-4-hydrogen';

      const resActive = await request(app).get('/api/copilot/status');
      expect(resActive.status).toBe(200);
      expect(resActive.body).toEqual({
        ok: true,
        geminiChatAvailable: true,
        geminiLiveAvailable: true,
        metalConfigured: true,
        chatModel: 'gemini-4-hydrogen',
        liveModel: 'gemini-4-live',
      });
      const serialized = JSON.stringify(resActive.body);
      expect(serialized).not.toContain(secretKey);
      expect(serialized).not.toContain(secretMetal);
    });
  });

  describe('POST /api/copilot/places', () => {
    it('validates input and resolves localSpots, Photon, Overpass vegan tags, 25km filter, and deduplication', async () => {
      const fetchMock = vi.fn<typeof fetch>(async (input) => {
        const url = String(input);
        if (url.startsWith('https://photon.komoot.io/api/')) {
          return jsonResponse({
            features: [
              {
                geometry: { coordinates: [7.7495, 46.021] },
                properties: {
                  osm_id: 101,
                  name: 'Alpine Fondue Chalet',
                  osm_value: 'restaurant',
                  street: 'Bahnhofstrasse',
                  city: 'Zermatt',
                },
              },
              {
                geometry: { coordinates: [7.748, 46.0205] },
                properties: {
                  osm_id: 102,
                  name: 'Green Bowl Cafe',
                  osm_value: 'cafe',
                  street: 'Kirchplatz',
                  city: 'Zermatt',
                },
              },
              // Duplicate of Green Bowl Cafe within 80m
              {
                geometry: { coordinates: [7.74805, 46.02052] },
                properties: {
                  osm_id: 103,
                  name: 'Green Bowl Cafe',
                  osm_value: 'cafe',
                },
              },
              // Out of 25km range (>100km away)
              {
                geometry: { coordinates: [8.54, 47.37] },
                properties: {
                  osm_id: 104,
                  name: 'Far Away Vegan Bistro',
                  osm_value: 'restaurant',
                },
              },
            ],
          });
        }
        if (url.startsWith('https://overpass-api.de/api/interpreter')) {
          return jsonResponse({
            elements: [
              {
                id: 555,
                lat: 46.02051,
                lon: 7.74802,
                tags: {
                  name: 'Green Bowl Cafe',
                  amenity: 'cafe',
                  'diet:vegan': 'only',
                },
              },
            ],
          });
        }
        return jsonResponse({}, 404);
      });

      const app = createVercelApp({ fetchImpl: fetchMock });

      const badRes = await request(app).post('/api/copilot/places').send({ query: '' });
      expect(badRes.status).toBe(400);

      const res = await request(app)
        .post('/api/copilot/places')
        .send({
          query: 'vegan lunch',
          placeHints: ['Green Bowl Cafe'],
          mountainName: 'Zermatt',
          center: [7.7491, 46.0207],
          dietary: 'vegan',
          localSpots: [
            {
              name: 'Sunnegga Vegan Terrace',
              subtitle: 'Plant-based bowls & soups',
              lat: 46.0215,
              lng: 7.765,
              kind: 'lodge',
            },
          ],
        });

      expect(res.status).toBe(200);
      const places = res.body.places as Array<{
        name: string;
        distanceM: number;
        dietaryNote?: string;
        source: string;
      }>;
      expect(places.length).toBeGreaterThanOrEqual(3);
      // Far away place must be filtered out
      expect(places.some((p) => p.name.includes('Far Away'))).toBe(false);
      // Deduplicated Green Bowl Cafe (only once) and enriched with Overpass dietaryNote
      const greenBowls = places.filter((p) => p.name === 'Green Bowl Cafe');
      expect(greenBowls).toHaveLength(1);
      expect(greenBowls[0].dietaryNote).toBe('100% Vegan (OSM)');
      // Fondue chalet should be ranked below vegan-friendly options
      const fondueIdx = places.findIndex((p) => p.name === 'Alpine Fondue Chalet');
      const greenIdx = places.findIndex((p) => p.name === 'Green Bowl Cafe');
      expect(greenIdx).toBeLessThan(fondueIdx);
    });

    it('falls back to Nominatim when Photon returns 0 hits', async () => {
      const fetchMock = vi.fn<typeof fetch>(async (input) => {
        const url = String(input);
        if (url.startsWith('https://photon.komoot.io/api/')) {
          return jsonResponse({ features: [] });
        }
        if (url.startsWith('https://nominatim.openstreetmap.org/search')) {
          return jsonResponse([
            {
              place_id: 9001,
              name: 'Chez Vrony',
              display_name: 'Chez Vrony, Findeln, Zermatt',
              lat: '46.008',
              lon: '7.772',
              type: 'restaurant',
            },
          ]);
        }
        return jsonResponse({}, 404);
      });

      const app = createVercelApp({ fetchImpl: fetchMock });
      const res = await request(app)
        .post('/api/copilot/places')
        .send({
          query: 'Chez Vrony',
          mountainName: 'Zermatt',
          center: [7.7491, 46.0207],
        });

      expect(res.status).toBe(200);
      expect(res.body.places).toHaveLength(1);
      expect(res.body.places[0]).toMatchObject({
        name: 'Chez Vrony',
        source: 'nominatim',
      });
    });
  });

  describe('POST /api/copilot/chat', () => {
    it('executes Gemini function calling loop for powder + avalanche layers and falls back to gemini-4-hydrogen on 503', async () => {
      process.env.GEMINI_API_KEY = 'test-gemini-key';
      let geminiCalls = 0;

      const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
        const url = String(input);
        expect((init?.headers as Record<string, string>)['x-goog-api-key']).toBe(
          'test-gemini-key',
        );
        geminiCalls += 1;
        if (geminiCalls === 1 && url.includes('gemini-3.5-flash-lite')) {
          return jsonResponse({ error: { message: 'Temporary overload' } }, 503);
        }
        if (geminiCalls === 2 && url.includes('gemini-4-hydrogen')) {
          return jsonResponse({
            candidates: [
              {
                content: {
                  role: 'model',
                  parts: [
                    {
                      functionCall: {
                        name: 'set_map_layers',
                        args: { show_powder_runs: true, show_avalanche_layers: true },
                      },
                    },
                    {
                      functionCall: {
                        name: 'get_powder_report',
                        args: { limit: 2 },
                      },
                    },
                  ],
                },
              },
            ],
          });
        }
        return jsonResponse({
          candidates: [
            {
              content: {
                role: 'model',
                parts: [
                  {
                    text: 'Enabled powder runs and avalanche slope layers. Stockhorn Bowl has the top powder score today.',
                  },
                ],
              },
            },
          ],
        });
      });

      const app = createVercelApp({ fetchImpl: fetchMock });
      const res = await request(app)
        .post('/api/copilot/chat')
        .send({
          message: 'Show me where the powder is at today, and show the avalanche layers',
          context: {
            activeMountain: { name: 'Zermatt', center: [7.7491, 46.0207] },
            weather: { snow72hCm: 38, summitTempC: -8, windKmh: 42, windDirDeg: 270 },
            powderRuns: [
              { name: 'Stockhorn Bowl', difficulty: 'black', score: 94, aspect: 'E' },
              { name: 'Findeln Trees', difficulty: 'blue', score: 88, aspect: 'NE' },
            ],
          },
        });

      expect(res.status).toBe(200);
      expect(res.body.provider).toBe('gemini');
      expect(res.body.model).toBe('gemini-4-hydrogen');
      expect(res.body.reply).toContain('Stockhorn Bowl');
      expect(res.body.powderRuns).toHaveLength(2);
      expect(res.body.avalancheBrief).toContain('35-45° Prime Avy');
      expect(res.body.avalancheBrief).toContain('wind-loaded E leeward');
      expect(res.body.actions).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            type: 'set_map_layers',
            showPowderRuns: true,
            showAvalancheLayers: true,
          }),
          expect.objectContaining({
            type: 'highlight_powder',
            runNames: ['Stockhorn Bowl', 'Findeln Trees'],
          }),
        ]),
      );
    });

    it('rejects SSRF metalBaseUrl targets and supports valid Metal fallback', async () => {
      delete process.env.GEMINI_API_KEY;
      const fetchMock = vi.fn<typeof fetch>(async (input) => {
        const url = String(input);
        if (url === 'http://127.0.0.1:8081/v1/chat/completions') {
          return jsonResponse({
            model: 'qwen4-35b',
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    reply: 'Switched to 3D terrain mode via Colab Metal.',
                    actions: [{ type: 'set_map_layers', is3D: true }],
                  }),
                },
              },
            ],
          });
        }
        return jsonResponse({}, 404);
      });

      const app = createVercelApp({ fetchImpl: fetchMock });

      const ssrfUrls = [
        'http://169.254.169.254/latest/meta-data',
        'https://169.254.169.254/v1',
        'http://10.0.0.5:8080/v1',
        'http://192.168.1.10:8080/v1',
        'http://172.16.0.12:8080/v1',
        'http://0.0.0.0:8080/v1',
        'file:///etc/passwd',
      ];

      for (const badUrl of ssrfUrls) {
        const badRes = await request(app)
          .post('/api/copilot/chat')
          .send({ message: 'hello', metalBaseUrl: badUrl });
        expect(badRes.status).toBe(400);
      }

      const okRes = await request(app)
        .post('/api/copilot/chat')
        .send({
          message: 'Switch to 3D terrain',
          metalBaseUrl: 'http://127.0.0.1:8081/v1',
          preferMetal: true,
        });

      expect(okRes.status).toBe(200);
      expect(okRes.body.provider).toBe('metal');
      expect(okRes.body.model).toBe('qwen4-35b');
      expect(okRes.body.actions).toEqual([{ type: 'set_map_layers', is3D: true }]);
    });

    it('validates message length, history turns, and enforces 30 req / 10 min rate limit', async () => {
      process.env.GEMINI_API_KEY = 'test-key';
      const fetchMock = vi.fn<typeof fetch>(async () =>
        jsonResponse({
          candidates: [{ content: { role: 'model', parts: [{ text: 'OK' }] } }],
        }),
      );
      const app = createVercelApp({ fetchImpl: fetchMock });

      const overlong = await request(app)
        .post('/api/copilot/chat')
        .send({ message: 'a'.repeat(1001) });
      expect(overlong.status).toBe(400);

      const tooManyTurns = await request(app)
        .post('/api/copilot/chat')
        .send({
          message: 'hi',
          history: Array.from({ length: 13 }, (_, i) => ({
            role: i % 2 === 0 ? 'user' : 'assistant',
            text: 'turn',
          })),
        });
      expect(tooManyTurns.status).toBe(400);

      const rateApp = createVercelApp({ fetchImpl: fetchMock });
      for (let i = 0; i < 30; i++) {
        const r = await request(rateApp).post('/api/copilot/chat').send({ message: `q ${i}` });
        expect(r.status).toBe(200);
      }
      const blocked = await request(rateApp).post('/api/copilot/chat').send({ message: 'q 31' });
      expect(blocked.status).toBe(429);
    });
  });

  describe('POST /api/copilot/live-token', () => {
    it('enforces origin allowlist, mints ephemeral token without leaking API key, and enforces 8 req / 10 min rate limit', async () => {
      const secretKey = 'AIzaLiveSecretTokenKey999';
      process.env.GEMINI_API_KEY = secretKey;

      const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
        expect(String(input)).toBe('https://generativelanguage.googleapis.com/v1beta/auth_tokens');
        expect((init?.headers as Record<string, string>)['x-goog-api-key']).toBe(secretKey);
        return jsonResponse({ name: 'auth_tokens/ephemeral-123' });
      });

      const app = createVercelApp({ fetchImpl: fetchMock });

      const evilRes = await request(app)
        .post('/api/copilot/live-token')
        .set('Origin', 'https://evil.attacker.com');
      expect(evilRes.status).toBe(403);

      const okRes = await request(app)
        .post('/api/copilot/live-token')
        .set('Origin', 'https://alpinesync.vercel.app');
      expect(okRes.status).toBe(200);
      expect(okRes.body).toMatchObject({
        token: 'auth_tokens/ephemeral-123',
        model: 'gemini-4-live',
        wsUrl:
          'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained',
        defaultVoice: 'Aoede',
      });
      expect(typeof okRes.body.expiresAt).toBe('string');
      expect(JSON.stringify(okRes.body)).not.toContain(secretKey);

      const previewRes = await request(app)
        .post('/api/copilot/live-token')
        .set('Origin', 'https://alpinesync-preview-123.vercel.app');
      expect(previewRes.status).toBe(200);

      // 7 more allowed on this app (1 already used by okRes = 8 total)
      const rateApp = createVercelApp({ fetchImpl: fetchMock });
      for (let i = 0; i < 8; i++) {
        const r = await request(rateApp)
          .post('/api/copilot/live-token')
          .set('Origin', 'http://localhost:5173');
        expect(r.status).toBe(200);
      }

      // 9th should be rate limited
      const rateLimited = await request(rateApp).post('/api/copilot/live-token');
      expect(rateLimited.status).toBe(429);
    });
  });
});
