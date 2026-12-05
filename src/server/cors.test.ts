import { describe, expect, it } from 'vitest';
import { corsHeaders, parseCorsOrigins } from './cors.ts';

const APPS = parseCorsOrigins(' app://megacars, https://localhost/ ,');

describe('CORS for native builds', () => {
  it('parses the origin list (spaces, trailing slashes, empty entries)', () => {
    expect([...APPS]).toEqual(['app://megacars', 'https://localhost']);
    expect(parseCorsOrigins(undefined).size).toBe(0);
    expect(parseCorsOrigins('').size).toBe(0);
  });

  it('unset: no CORS headers for anyone', () => {
    expect(corsHeaders(parseCorsOrigins(undefined), 'app://megacars', '/api/daily')).toBeNull();
  });

  it('allowed origins get CORS on the public API', () => {
    const h = corsHeaders(APPS, 'app://megacars', '/api/records');
    expect(h?.['access-control-allow-origin']).toBe('app://megacars');
    expect(h?.['access-control-allow-methods']).toBe('GET, HEAD, POST');
    expect(h?.['access-control-allow-headers']).toBe('content-type');
    expect(h?.vary).toBe('origin');
    expect(corsHeaders(APPS, 'https://localhost', '/api/tracks/abc/like')).not.toBeNull();
  });

  it('other origins, other paths and the stats page get none', () => {
    expect(corsHeaders(APPS, 'https://evil.example', '/api/daily')).toBeNull();
    expect(corsHeaders(APPS, undefined, '/api/daily')).toBeNull();
    expect(corsHeaders(APPS, 'app://megacars', '/index.html')).toBeNull();
    expect(corsHeaders(APPS, 'app://megacars', '/api/stats')).toBeNull();
    expect(corsHeaders(APPS, 'app://megacars', '/api/stats/raw')).toBeNull();
  });
});
