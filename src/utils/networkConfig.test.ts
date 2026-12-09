import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SUBNET_MASK,
  hasCompleteManualIp,
  isValidIpv4,
  normalizeIpv4Input,
  suggestGatewayFromIp,
} from './networkConfig';

describe('networkConfig IPv4 helpers', () => {
  it('validates strict dotted-quad IPv4 addresses and trims whitespace', () => {
    expect(isValidIpv4('192.168.1.50')).toBe(true);
    expect(isValidIpv4(' 10.0.0.1 ')).toBe(true);
    expect(isValidIpv4('0.0.0.0')).toBe(true);
    expect(isValidIpv4('255.255.255.0')).toBe(true);

    expect(normalizeIpv4Input('  192.168.1.50 \n')).toBe('192.168.1.50');

    expect(isValidIpv4('')).toBe(false);
    expect(isValidIpv4('192.168.1')).toBe(false);
    expect(isValidIpv4('192.168.1.256')).toBe(false);
    expect(isValidIpv4('192.168.01.1')).toBe(false);
    expect(isValidIpv4('192.168.1.1\nssid: hacked')).toBe(false);
    expect(isValidIpv4('panel.local')).toBe(false);
  });

  it('suggests .1 gateway from valid IPv4 except when host is already .1', () => {
    expect(suggestGatewayFromIp('192.168.1.50')).toBe('192.168.1.1');
    expect(suggestGatewayFromIp(' 10.20.30.40 ')).toBe('10.20.30.1');
    expect(suggestGatewayFromIp('192.168.1.1')).toBeNull();
    expect(suggestGatewayFromIp('192.168.1.')).toBeNull();
  });

  it('requires valid staticIp, gateway, and subnet for hasCompleteManualIp', () => {
    expect(hasCompleteManualIp(undefined)).toBe(false);
    expect(
      hasCompleteManualIp({
        staticIp: '192.168.1.50',
        gateway: '',
        subnet: DEFAULT_SUBNET_MASK,
      })
    ).toBe(false);
    expect(
      hasCompleteManualIp({
        staticIp: '192.168.1.50',
        gateway: '192.168.1.1',
        subnet: DEFAULT_SUBNET_MASK,
      })
    ).toBe(true);
    expect(
      hasCompleteManualIp({
        staticIp: '192.168.1.50',
        gateway: '192.168.1.1',
        subnet: DEFAULT_SUBNET_MASK,
        dns1: '1.1.1.1',
      })
    ).toBe(true);
  });
});
