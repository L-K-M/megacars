// Server origin routing: same-origin by default (the web build), everything
// through VITE_SERVER_ORIGIN when one is configured (native builds).

import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiUrl, shareOrigin, WEB_GAME_ORIGIN, wsUrl } from './server.ts';

const PAGE = { protocol: 'https:', host: 'example.org', origin: 'https://example.org' };

describe('server origin', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('no VITE_SERVER_ORIGIN: everything stays on this origin', () => {
    vi.stubGlobal('location', PAGE);
    expect(apiUrl('/api/daily')).toBe('/api/daily');
    expect(apiUrl('/api/tracks?sort=top&page=0')).toBe('/api/tracks?sort=top&page=0');
    expect(wsUrl()).toBe('wss://example.org/ws');
    expect(shareOrigin()).toBe('https://example.org');
  });

  it('an http page gets a ws WebSocket, as before', () => {
    vi.stubGlobal('location', { protocol: 'http:', host: 'localhost:5173', origin: 'http://localhost:5173' });
    expect(wsUrl()).toBe('ws://localhost:5173/ws');
  });

  it('VITE_SERVER_ORIGIN routes api, WebSocket and share links there', () => {
    vi.stubGlobal('location', PAGE);
    vi.stubEnv('VITE_SERVER_ORIGIN', 'https://example.org');
    expect(apiUrl('/api/records')).toBe('https://example.org/api/records');
    expect(apiUrl('/api/tracks/abc/like')).toBe('https://example.org/api/tracks/abc/like');
    expect(wsUrl()).toBe('wss://example.org/ws');
    expect(shareOrigin()).toBe('https://example.org');
  });

  it('a trailing slash and an http origin both work', () => {
    vi.stubGlobal('location', PAGE);
    vi.stubEnv('VITE_SERVER_ORIGIN', 'http://example.org/');
    expect(apiUrl('/api/daily')).toBe('http://example.org/api/daily');
    expect(wsUrl()).toBe('ws://example.org/ws');
    expect(shareOrigin()).toBe('http://example.org');
  });

  it('an offline native build shares links to the public web game', () => {
    vi.stubGlobal('location', { protocol: 'app:', host: 'megacars', origin: 'app://megacars' });
    vi.stubEnv('VITE_NATIVE', '1');
    expect(shareOrigin()).toBe(WEB_GAME_ORIGIN);
    expect(apiUrl('/api/daily')).toBe('/api/daily');
  });

  it('a native build with a server shares links to that server', () => {
    vi.stubGlobal('location', { protocol: 'https:', host: 'localhost', origin: 'https://localhost' });
    vi.stubEnv('VITE_NATIVE', '1');
    vi.stubEnv('VITE_SERVER_ORIGIN', 'https://example.org');
    expect(shareOrigin()).toBe('https://example.org');
  });
});
