import { createProxyPool, buildProxyUrl } from '../../lib/proxy.js';
import { parseProxyLines, proxyConfigFromEnv } from '../../lib/config.js';

const LINES = 'pe.example.net:8000:user-a:pw-a,pe.example.net:8000:user-b:pw:with:colons, pe.example.net:9000:user-c:pw-c';

describe('parseProxyLines', () => {
  test('parses host:port:user:pass lines, password may hold colons', () => {
    expect(parseProxyLines(LINES)).toEqual([
      { host: 'pe.example.net', port: 8000, username: 'user-a', password: 'pw-a' },
      { host: 'pe.example.net', port: 8000, username: 'user-b', password: 'pw:with:colons' },
      { host: 'pe.example.net', port: 9000, username: 'user-c', password: 'pw-c' },
    ]);
  });

  test('drops malformed lines and empty input', () => {
    expect(parseProxyLines('')).toEqual([]);
    expect(parseProxyLines(undefined)).toEqual([]);
    expect(parseProxyLines('h:1:u,h:x:u:p,:1:u:p,h:2:u:p,,')).toEqual([
      { host: 'h', port: 2, username: 'u', password: 'p' },
    ]);
  });
});

describe('proxyConfigFromEnv with PROXY_LINES', () => {
  test('lines win over PROXY_HOST/PORTS and mirror host/ports', () => {
    const cfg = proxyConfigFromEnv({ PROXY_LINES: LINES, PROXY_HOST: 'old.example', PROXY_PORTS: '10000-10003', PROXY_USERNAME: 'old' });
    expect(cfg.lines).toHaveLength(3);
    expect(cfg.host).toBe('pe.example.net');
    expect(cfg.ports).toEqual([8000, 8000, 9000]);
  });

  test('without PROXY_LINES behaves as before', () => {
    const cfg = proxyConfigFromEnv({ PROXY_HOST: 'gw.example', PROXY_PORTS: '10000-10002', PROXY_USERNAME: 'u', PROXY_PASSWORD: 'p' });
    expect(cfg.lines).toEqual([]);
    expect(cfg.host).toBe('gw.example');
    expect(cfg.ports).toEqual([10000, 10001, 10002]);
  });
});

describe('createProxyPool over lines', () => {
  test('each new session takes the next full line, wrapping', () => {
    const cfg = proxyConfigFromEnv({ PROXY_LINES: LINES });
    const pool = createProxyPool(cfg);
    expect(pool.mode).toBe('round_robin');
    expect(pool.size).toBe(3);
    expect(pool.canRotateSessions).toBe(false);
    expect(pool.getLaunchProxy()).toEqual({ server: 'http://pe.example.net:8000', username: 'user-a', password: 'pw-a' });
    expect(pool.getNext().username).toBe('user-a');
    expect(pool.getNext()).toEqual({ server: 'http://pe.example.net:8000', username: 'user-b', password: 'pw:with:colons' });
    expect(pool.getNext()).toEqual({ server: 'http://pe.example.net:9000', username: 'user-c', password: 'pw-c' });
    expect(pool.getNext().username).toBe('user-a');
  });

  test('buildProxyUrl uses the first line', () => {
    const cfg = proxyConfigFromEnv({ PROXY_LINES: LINES });
    expect(buildProxyUrl(createProxyPool(cfg), cfg)).toBe('http://user-a:pw-a@pe.example.net:8000');
  });

  test('port pool unchanged when no lines', () => {
    const pool = createProxyPool({ strategy: 'round_robin', host: 'h', ports: [1, 2], lines: [], username: 'u', password: 'p' });
    expect(pool.getNext().server).toBe('http://h:1');
    expect(pool.getNext().server).toBe('http://h:2');
  });
});
