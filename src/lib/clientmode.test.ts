import { describe, expect, test } from 'bun:test';
import {
  CLIENT_WEB,
  CLIENT_ANDROID,
  CLIENT_SMB_ANDROID,
  deviceIdentityOptions,
  getClientMode,
  rvoAvailable,
  setClientMode,
} from './clientmode.ts';

describe('client mode gate', () => {
  test('normalizes config values', () => {
    for (const [input, want] of [
      ['web', CLIENT_WEB],
      ['android', CLIENT_ANDROID],
      ['smb_android', CLIENT_SMB_ANDROID],
      ['', CLIENT_WEB],
      ['nonsense', CLIENT_WEB],
    ] as const) {
      expect(setClientMode(input)).toBe(want);
      expect(getClientMode()).toBe(want);
    }
  });

  test('device identity is only forwarded for phone-class sessions', () => {
    setClientMode('web');
    expect(deviceIdentityOptions()).toEqual({});
    expect(rvoAvailable()).toBe(false);
    setClientMode('android');
    expect(deviceIdentityOptions().deviceBrowser).toBe('android');
    expect(rvoAvailable()).toBe(true);
    setClientMode('web');
  });
});
