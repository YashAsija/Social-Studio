import 'dotenv/config';
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createPool } from '../src/db/index.ts';

const BASE_URL = 'http://127.0.0.1:3000';

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx];
}

after(async () => {
  await createPool().end();
});

describe('Phase 4: Security & Compliance Verification (DAST, Headers, Validation & Rate Limits)', () => {
  it('verifies security headers, HSTS over HTTPS proxy, API no-store CSP, and strict non-wildcard CORS', async () => {
    const resp = await fetch(`${BASE_URL}/api/health`, {
      headers: {
        'X-Forwarded-Proto': 'https',
        Origin: 'https://untrusted-external.example',
      },
    });
    assert.equal(resp.status, 200);
    assert.equal(resp.headers.get('x-powered-by'), null);
    assert.equal(resp.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(resp.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.equal(resp.headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=()');
    assert.equal(
      resp.headers.get('strict-transport-security'),
      'max-age=31536000; includeSubDomains',
    );
    assert.equal(resp.headers.get('cache-control'), 'no-store');
    assert.equal(
      resp.headers.get('content-security-policy'),
      "default-src 'none'; frame-ancestors 'none'",
    );
    assert.equal(resp.headers.get('access-control-allow-origin'), null);
  });

  it('rejects injection-like route payloads safely without server errors or file disclosure', async () => {
    const apiProbes = [
      "/api/projects/' OR 1=1 --",
      '/api/workspaces/%3Cscript%3Ealert(1)%3C%2Fscript%3E/export',
      '/api/vault/%2e%2e%2f%2e%2e%2fetc%2fpasswd',
    ];
    for (const p of apiProbes) {
      const resp = await fetch(`${BASE_URL}${p}`);
      assert.ok(
        resp.status === 401 || resp.status === 404 || resp.status === 400,
        `Unexpected status ${resp.status} for probe ${p}`,
      );
      assert.ok(resp.status < 500, `Server error on probe ${p}`);
      const text = await resp.text();
      assert.equal(text.includes('root:x:'), false);
    }

    // Even a client-normalized traversal path must never disclose OS files
    const normalizedResp = await fetch(`${BASE_URL}/api/vault/../../etc/passwd`);
    const normalizedBody = await normalizedResp.text();
    assert.equal(normalizedBody.includes('root:x:'), false);
  });

  it('enforces sliding-window API rate limits and returns 429 with Retry-After', async () => {
    const testClientIp = `198.51.100.${10 + Math.floor(Math.random() * 100)}`;
    let hit429 = false;
    let retryAfterHeader: string | null = null;
    let sawRateHeaders = false;

    for (let i = 0; i < 28; i++) {
      const resp = await fetch(`${BASE_URL}/api/workspaces/extract-brand`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': testClientIp,
        },
        body: JSON.stringify({ sourceType: 'website', url: 'https://example.com' }),
      });

      if (resp.headers.get('x-ratelimit-limit')) sawRateHeaders = true;
      if (resp.status === 429) {
        hit429 = true;
        retryAfterHeader = resp.headers.get('retry-after');
        const body = (await resp.json()) as { error: string };
        assert.match(body.error, /Too many/i);
        break;
      }
      assert.equal(resp.status, 401);
    }

    assert.equal(sawRateHeaders, true, 'Expected X-RateLimit-* headers');
    assert.equal(hit429, true, 'Expected 429 Too Many Requests after exceeding AI route limit');
    assert.ok(Number(retryAfterHeader) >= 1, 'Expected Retry-After header >= 1s');
  });
});

describe('Phase 5: Speed, Traffic & Reliability (Load, Spike, Stress, Soak & Recovery)', () => {
  it('Load Test: sustains normal and peak concurrent traffic with 100% success and low latency', async () => {
    const latencies: number[] = [];

    // Normal load: 5 waves x 10 concurrent = 50 requests
    // Peak load: 4 waves x 25 concurrent = 100 requests
    const waves = [10, 10, 10, 10, 10, 25, 25, 25, 25];
    for (const concurrency of waves) {
      const results = await Promise.all(
        Array.from({ length: concurrency }, async () => {
          const t0 = performance.now();
          const resp = await fetch(`${BASE_URL}/api/health`);
          await resp.text();
          return { status: resp.status, ms: performance.now() - t0 };
        }),
      );
      for (const r of results) {
        assert.equal(r.status, 200);
        latencies.push(r.ms);
      }
    }

    latencies.sort((a, b) => a - b);
    const p50 = percentile(latencies, 50);
    const p95 = percentile(latencies, 95);
    const p99 = percentile(latencies, 99);
    console.log(
      `[Phase 5 Load] 150 reqs | p50=${p50.toFixed(1)}ms p95=${p95.toFixed(1)}ms p99=${p99.toFixed(1)}ms`,
    );
    assert.ok(p95 < 500, `Expected p95 < 500ms, got ${p95.toFixed(1)}ms`);
  });

  it('Spike Test: handles a sudden 60-request burst without errors and recovers cleanly', async () => {
    const tStart = performance.now();
    const responses = await Promise.all(
      Array.from({ length: 60 }, () => fetch(`${BASE_URL}/api/health`)),
    );
    const totalMs = performance.now() - tStart;

    for (const resp of responses) {
      assert.equal(resp.status, 200);
      await resp.text();
    }

    // Immediate post-spike baseline check
    const tRec = performance.now();
    const recResp = await fetch(`${BASE_URL}/api/health?check=db`);
    const recMs = performance.now() - tRec;
    assert.equal(recResp.status, 200);
    console.log(
      `[Phase 5 Spike] 60 concurrent burst in ${totalMs.toFixed(1)}ms | DB recovery probe=${recMs.toFixed(1)}ms`,
    );
    assert.ok(recMs < 1000);
  });

  it('Stress & Shedding Test: gracefully sheds abusive client burst via 429 while isolating healthy clients', async () => {
    const noisyIp = `198.51.100.${120 + Math.floor(Math.random() * 60)}`;
    const healthyIp = `198.51.100.${190 + Math.floor(Math.random() * 60)}`;

    const burstStatuses = await Promise.all(
      Array.from({ length: 40 }, async () => {
        const r = await fetch(`${BASE_URL}/api/studio/generate`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Forwarded-For': noisyIp,
          },
          body: JSON.stringify({ prompt: 'stress test' }),
        });
        await r.text();
        return r.status;
      }),
    );

    const count5xx = burstStatuses.filter((s) => s >= 500).length;
    const count429 = burstStatuses.filter((s) => s === 429).length;
    assert.equal(count5xx, 0, 'Zero 5xx server errors under stress burst');
    assert.ok(count429 > 0, 'Rate limiter must shed excess stress load with 429');

    // Healthy client IP must remain completely unaffected
    const healthyResp = await fetch(`${BASE_URL}/api/me`, {
      headers: { 'X-Forwarded-For': healthyIp },
    });
    assert.equal(healthyResp.status, 401);
    console.log(
      `[Phase 5 Stress] 40-req abusive burst -> ${count429} shed (429), 0 server errors; healthy client unaffected`,
    );
  });

  it('Endurance (Mini-Soak) & DB Pool Recovery: sustains repeated DB + HTTP rounds with bounded memory and fault tolerance', async () => {
    const pool = createPool();
    const heapBefore = process.memoryUsage().heapUsed;

    for (let round = 0; round < 10; round++) {
      const [httpRes, dbRes] = await Promise.all([
        fetch(`${BASE_URL}/api/health?check=db`),
        pool.query('SELECT 1 AS ok'),
      ]);
      assert.equal(httpRes.status, 200);
      await httpRes.text();
      assert.equal(dbRes.rows[0]?.ok, 1);
    }

    // Failover/Recovery simulation: trigger a PostgreSQL syntax/data error on one query
    // and verify the pool immediately recovers for subsequent queries
    await assert.rejects(() => pool.query('SELECT * FROM nonexistent_table_phase5_probe'));
    const recovered = await pool.query('SELECT 1 AS recovered');
    assert.equal(recovered.rows[0]?.recovered, 1);

    const heapAfter = process.memoryUsage().heapUsed;
    const deltaMb = (heapAfter - heapBefore) / (1024 * 1024);
    console.log(
      `[Phase 5 Soak & Recovery] 10 sustained DB+HTTP waves + fault recovery passed | heap delta=${deltaMb.toFixed(2)} MB`,
    );
    assert.ok(deltaMb < 50, `Unexpected heap growth: ${deltaMb.toFixed(2)} MB`);
  });
});
