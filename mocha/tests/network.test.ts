import { describe, expect, it } from 'vitest';
import { GET } from '@/app/api/network/route';

describe('GET /api/network', () => {
  it('returns an http URL with the request port', async () => {
    const res = GET(new Request('http://localhost:3002/api/network'));
    expect(res.status).toBe(200);
    const json = (await res.json()) as { url: string };
    expect(json.url).toMatch(/^http:\/\//);
    expect(json.url).toContain(':3002');
  });
});
