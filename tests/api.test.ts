import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'http';
import { createApp } from '../server.ts';

describe('Backend API Security & Health Endpoints', () => {
  let server: Server;
  let baseUrl = '';

  beforeAll(async () => {
    const app = await createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr !== 'string') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('returns 200 OK on /api/health', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean };
    expect(json.ok).toBe(true);
  });

  it('rejects unauthenticated requests to all protected AI and upload endpoints', async () => {
    const protectedEndpoints = [
      '/api/ai/analyze-item',
      '/api/ai/match-items',
      '/api/ai/detective-chat',
      '/api/ai/compare-claim',
      '/api/uploads',
    ];

    for (const endpoint of protectedEndpoints) {
      const res = await fetch(`${baseUrl}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      expect(res.status).toBe(401);
    }
  });

  it('blocks path traversal attempts on /api/uploads/:filename', async () => {
    const res = await fetch(`${baseUrl}/api/uploads/..%2Fpackage.json`);
    expect(res.status).toBe(400);
  });
});
