import { beforeEach, describe, expect, it } from 'vitest';
import { createNewProject } from '../types/project';
import { generatePanelYaml } from '../utils/yamlGenerator';
import { STORAGE_KEY, serializeProjectToJson } from './projectStorage';
import {
  HA_TOKEN_STORAGE_KEY,
  HA_URL_STORAGE_KEY,
  clearHaCredentials,
  formatHaHostDisplay,
  normalizeHaBaseUrl,
  readHaCredentials,
  saveHaCredentials,
  toHaWebSocketUrl,
  validateHaBaseUrl,
} from './haCredentialsStorage';

describe('haCredentialsStorage', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('uses dedicated localStorage keys separate from project storage', () => {
    expect(HA_URL_STORAGE_KEY).not.toBe(STORAGE_KEY);
    expect(HA_TOKEN_STORAGE_KEY).not.toBe(STORAGE_KEY);
    expect(HA_URL_STORAGE_KEY).not.toBe(HA_TOKEN_STORAGE_KEY);
  });

  it('normalizes trailing slashes, ws/wss schemes, and /api/states or /api/websocket suffixes', () => {
    expect(normalizeHaBaseUrl('  http://homeassistant.local:8123/  ')).toBe(
      'http://homeassistant.local:8123'
    );
    expect(normalizeHaBaseUrl('https://ha.example.com/api/states/')).toBe(
      'https://ha.example.com'
    );
    expect(normalizeHaBaseUrl('https://ha.example.com/api')).toBe(
      'https://ha.example.com'
    );
    expect(normalizeHaBaseUrl('ws://homeassistant.local:8123/api/websocket/')).toBe(
      'http://homeassistant.local:8123'
    );
    expect(normalizeHaBaseUrl('wss://ha.example.com/hass/api/websocket')).toBe(
      'https://ha.example.com/hass'
    );
  });

  it('converts validated HTTP(S) base URLs to WebSocket /api/websocket URLs preserving base paths', () => {
    expect(toHaWebSocketUrl('http://homeassistant.local:8123')).toBe(
      'ws://homeassistant.local:8123/api/websocket'
    );
    expect(toHaWebSocketUrl('https://ha.example.com/subpath')).toBe(
      'wss://ha.example.com/subpath/api/websocket'
    );
  });

  it('validates http and https URLs and rejects invalid inputs', () => {
    expect(validateHaBaseUrl('http://192.168.1.50:8123/')).toEqual({
      ok: true,
      url: 'http://192.168.1.50:8123',
    });
    expect(validateHaBaseUrl('https://my-home.ui.nabu.casa/api/states')).toEqual({
      ok: true,
      url: 'https://my-home.ui.nabu.casa',
    });

    expect(validateHaBaseUrl('wss://ha.example.com/api/websocket')).toEqual({
      ok: true,
      url: 'https://ha.example.com',
    });

    expect(validateHaBaseUrl('')).toMatchObject({ ok: false });
    expect(validateHaBaseUrl('homeassistant.local:8123')).toMatchObject({ ok: false });
    expect(validateHaBaseUrl('ftp://homeassistant.local')).toMatchObject({ ok: false });
  });

  it('saves, reads, formats host, and clears HA credentials cleanly', () => {
    expect(readHaCredentials()).toBeNull();

    const saved = saveHaCredentials({
      url: 'https://ha.example.com:8123/api/states/',
      token: '  eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.test  ',
    });

    expect(saved).toEqual({
      url: 'https://ha.example.com:8123',
      token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.test',
    });
    expect(localStorage.getItem(HA_URL_STORAGE_KEY)).toBe('https://ha.example.com:8123');
    expect(localStorage.getItem(HA_TOKEN_STORAGE_KEY)).toBe(
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.test'
    );
    expect(readHaCredentials()).toEqual(saved);
    expect(formatHaHostDisplay(saved.url)).toBe('ha.example.com:8123');

    clearHaCredentials();
    expect(readHaCredentials()).toBeNull();
    expect(localStorage.getItem(HA_URL_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(HA_TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('never leaks stored HA credentials into project JSON or YAML exports', () => {
    const secretUrl = 'https://secret-ha.example.com:8123';
    const secretToken = 'super-secret-ha-bearer-token-12345';
    saveHaCredentials({ url: secretUrl, token: secretToken });

    const project = createNewProject({ name: 'Churrasqueira' });
    const json = serializeProjectToJson(project);
    const yaml = generatePanelYaml(project);

    expect(json).not.toContain(secretUrl);
    expect(json).not.toContain(secretToken);
    expect(yaml).not.toContain(secretUrl);
    expect(yaml).not.toContain(secretToken);
  });
});
