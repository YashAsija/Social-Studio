import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const BASE_URL = 'http://127.0.0.1:3000';

describe('API Testing: Express Endpoints, Security Headers, Auth & Error Handling', () => {
  it('serves GET /api/health with 200 OK and baseline security headers', async () => {
    const resp = await fetch(`${BASE_URL}/api/health`);
    assert.equal(resp.status, 200);
    assert.equal(resp.headers.get('x-powered-by'), null);
    assert.equal(resp.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(resp.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');

    const body = (await resp.json()) as { status: string; service: string; timestamp: string };
    assert.equal(body.status, 'ok');
    assert.equal(body.service, 'social-studio');
    assert.ok(!Number.isNaN(Date.parse(body.timestamp)));
  });

  it('returns structured 404 JSON for unknown /api/* routes instead of HTML fallback', async () => {
    const getResp = await fetch(`${BASE_URL}/api/nonexistent-phase1-route`);
    assert.equal(getResp.status, 404);
    assert.match(getResp.headers.get('content-type') || '', /application\/json/i);
    const getBody = (await getResp.json()) as { error: string };
    assert.equal(getBody.error, 'API endpoint not found.');

    const postResp = await fetch(`${BASE_URL}/api/nonexistent-phase1-route`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ test: true }),
    });
    assert.equal(postResp.status, 404);
    assert.match(postResp.headers.get('content-type') || '', /application\/json/i);
  });

  it('returns clean 400 JSON when given a malformed JSON request body', async () => {
    const resp = await fetch(`${BASE_URL}/api/workspaces/extract-brand`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"sourceType": "website", broken-json',
    });
    assert.equal(resp.status, 400);
    assert.match(resp.headers.get('content-type') || '', /application\/json/i);
    const body = (await resp.json()) as { error: string };
    assert.equal(body.error, 'Invalid JSON request body.');
  });

  it('rejects unauthenticated requests across all protected API endpoints with 401 JSON', async () => {
    const protectedEndpoints: Array<{ method: string; path: string; body?: string }> = [
      { method: 'GET', path: '/api/me' },
      { method: 'GET', path: '/api/workspaces' },
      { method: 'POST', path: '/api/workspaces', body: JSON.stringify({ name: 'Unauth' }) },
      {
        method: 'POST',
        path: '/api/workspaces/extract-brand',
        body: JSON.stringify({ sourceType: 'website', url: 'https://example.com' }),
      },
      { method: 'GET', path: '/api/vault' },
      { method: 'POST', path: '/api/vault', body: JSON.stringify({ name: 'X' }) },
      { method: 'GET', path: '/api/projects' },
      { method: 'GET', path: '/api/analytics' },
      { method: 'GET', path: '/api/social/status' },
      { method: 'GET', path: '/api/social/activity-logs' },
      { method: 'GET', path: '/api/social/publish-logs' },
      { method: 'GET', path: '/api/calendar' },
      { method: 'GET', path: '/api/workspaces/not-a-uuid/export' },
    ];

    for (const ep of protectedEndpoints) {
      const resp = await fetch(`${BASE_URL}${ep.path}`, {
        method: ep.method,
        headers: ep.body ? { 'Content-Type': 'application/json' } : undefined,
        body: ep.body,
      });
      assert.equal(resp.status, 401, `Expected 401 for ${ep.method} ${ep.path}, got ${resp.status}`);
      assert.match(resp.headers.get('content-type') || '', /application\/json/i);
      const data = (await resp.json()) as { error?: string };
      assert.ok(typeof data.error === 'string' && data.error.length > 0);
    }
  });

  it('rejects forged or malformed Bearer tokens with 401 JSON', async () => {
    const resp = await fetch(`${BASE_URL}/api/me`, {
      headers: { Authorization: 'Bearer not-a-valid-firebase-jwt-token' },
    });
    assert.equal(resp.status, 401);
    const body = (await resp.json()) as { error?: string };
    assert.ok(body.error);

    const patchResp = await fetch(`${BASE_URL}/api/workspaces/invalid-uuid-param`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer forged.token.value',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: 'Should fail auth first' }),
    });
    assert.equal(patchResp.status, 401);
  });

  it('serves the SPA root HTML on GET / with Social Studio title and security headers', async () => {
    const resp = await fetch(`${BASE_URL}/`);
    assert.equal(resp.status, 200);
    assert.equal(resp.headers.get('x-powered-by'), null);
    assert.equal(resp.headers.get('x-content-type-options'), 'nosniff');
    const html = await resp.text();
    assert.match(html, /<title>Social Studio/i);
  });
});
