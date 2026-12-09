export const DEFAULT_SUBNET_MASK = '255.255.255.0';

export interface ManualIpFields {
  staticIp?: string;
  gateway?: string;
  subnet?: string;
  dns1?: string;
}

export function normalizeIpv4Input(value: string): string {
  return value.trim();
}

export function isValidIpv4(value: string): boolean {
  const normalized = normalizeIpv4Input(value);
  const match = normalized.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) {
    return false;
  }

  for (let i = 1; i <= 4; i += 1) {
    const octet = match[i];
    if (!/^(0|[1-9]\d{0,2})$/.test(octet)) {
      return false;
    }
    const num = Number(octet);
    if (num < 0 || num > 255) {
      return false;
    }
  }

  return true;
}

export function suggestGatewayFromIp(ip: string): string | null {
  if (!isValidIpv4(ip)) {
    return null;
  }
  const [a, b, c, d] = normalizeIpv4Input(ip).split('.');
  if (d === '1') {
    return null;
  }
  return `${a}.${b}.${c}.1`;
}

export function hasCompleteManualIp(
  manualIp?: ManualIpFields
): manualIp is { staticIp: string; gateway: string; subnet: string; dns1?: string } {
  if (!manualIp) {
    return false;
  }
  return (
    isValidIpv4(manualIp.staticIp ?? '') &&
    isValidIpv4(manualIp.gateway ?? '') &&
    isValidIpv4(manualIp.subnet ?? '')
  );
}
