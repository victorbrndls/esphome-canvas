export interface ZipEntryInput {
  path: string;
  data: Uint8Array | string;
  lastModified?: Date;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

/**
 * Computes an IEEE 802.3 CRC-32 checksum for the given byte array.
 */
export function computeCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function normalizeZipPath(rawPath: string): string {
  const normalized = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized) {
    throw new Error('ZIP entry path must not be empty.');
  }
  const segments = normalized.split('/');
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    throw new Error(`Invalid ZIP entry path "${rawPath}".`);
  }
  return normalized;
}

function toArrayBufferUint8Array(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(new ArrayBuffer(bytes.byteLength));
  copy.set(bytes);
  return copy;
}

function concatUint8Arrays(chunks: Uint8Array[]): Uint8Array {
  let totalLength = 0;
  for (const chunk of chunks) {
    totalLength += chunk.byteLength;
  }
  const combined = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}

async function runDeflateTransform(
  stream: CompressionStream | DecompressionStream,
  input: Uint8Array
): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();
  const payload = toArrayBufferUint8Array(input);

  const writeTask = (async () => {
    await writer.write(payload);
    await writer.close();
  })();

  const readTask = (async () => {
    const chunks: Uint8Array[] = [];
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      if (value) {
        chunks.push(value);
      }
    }
    return concatUint8Arrays(chunks);
  })();

  const [, output] = await Promise.all([writeTask, readTask]);
  return output;
}

async function deflateRaw(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof globalThis.CompressionStream !== 'function') {
    return null;
  }
  try {
    return await runDeflateTransform(new CompressionStream('deflate-raw'), bytes);
  } catch {
    return null;
  }
}

async function inflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof globalThis.DecompressionStream !== 'function') {
    throw new Error('DecompressionStream("deflate-raw") is not available in this runtime.');
  }
  return runDeflateTransform(new DecompressionStream('deflate-raw'), bytes);
}

function encodeDosDateTime(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.min(2107, Math.max(1980, date.getFullYear()));
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);

  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { dosTime, dosDate };
}

interface PreparedEntry {
  nameBytes: Uint8Array;
  method: number;
  crc32: number;
  compressedBytes: Uint8Array;
  uncompressedSize: number;
  dosTime: number;
  dosDate: number;
  localHeaderOffset: number;
}

/**
 * Builds a PKZIP 2.0 archive purely client-side using Web CompressionStream('deflate-raw')
 * with automatic STORE (method 0) fallback.
 */
export async function createZipArchive(entries: ZipEntryInput[]): Promise<Uint8Array> {
  const prepared: PreparedEntry[] = [];
  const parts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const normalizedPath = normalizeZipPath(entry.path);
    const nameBytes = textEncoder.encode(normalizedPath);
    const rawBytes =
      typeof entry.data === 'string' ? textEncoder.encode(entry.data) : entry.data;
    const crc32 = computeCrc32(rawBytes);
    const { dosTime, dosDate } = encodeDosDateTime(entry.lastModified ?? new Date());

    const deflated = rawBytes.byteLength > 0 ? await deflateRaw(rawBytes) : null;
    const useDeflate = deflated !== null && deflated.byteLength < rawBytes.byteLength;
    const method = useDeflate ? 8 : 0;
    const compressedBytes = useDeflate ? deflated : rawBytes;

    const localHeader = new Uint8Array(30 + nameBytes.byteLength);
    const view = new DataView(localHeader.buffer);
    view.setUint32(0, 0x04034b50, true); // Local file header signature
    view.setUint16(4, 20, true); // Version needed to extract (2.0)
    view.setUint16(6, 0x0800, true); // General purpose bit flag (UTF-8 filename)
    view.setUint16(8, method, true); // Compression method
    view.setUint16(10, dosTime, true);
    view.setUint16(12, dosDate, true);
    view.setUint32(14, crc32, true);
    view.setUint32(18, compressedBytes.byteLength, true);
    view.setUint32(22, rawBytes.byteLength, true);
    view.setUint16(26, nameBytes.byteLength, true);
    view.setUint16(28, 0, true); // Extra field length
    localHeader.set(nameBytes, 30);

    prepared.push({
      nameBytes,
      method,
      crc32,
      compressedBytes,
      uncompressedSize: rawBytes.byteLength,
      dosTime,
      dosDate,
      localHeaderOffset: offset,
    });

    parts.push(localHeader, compressedBytes);
    offset += localHeader.byteLength + compressedBytes.byteLength;
  }

  const centralDirectoryStart = offset;
  let centralDirectorySize = 0;

  for (const item of prepared) {
    const centralHeader = new Uint8Array(46 + item.nameBytes.byteLength);
    const view = new DataView(centralHeader.buffer);
    view.setUint32(0, 0x02014b50, true); // Central directory file header signature
    view.setUint16(4, 20, true); // Version made by
    view.setUint16(6, 20, true); // Version needed to extract
    view.setUint16(8, 0x0800, true); // General purpose bit flag (UTF-8 filename)
    view.setUint16(10, item.method, true);
    view.setUint16(12, item.dosTime, true);
    view.setUint16(14, item.dosDate, true);
    view.setUint32(16, item.crc32, true);
    view.setUint32(20, item.compressedBytes.byteLength, true);
    view.setUint32(24, item.uncompressedSize, true);
    view.setUint16(28, item.nameBytes.byteLength, true);
    view.setUint16(30, 0, true); // Extra field length
    view.setUint16(32, 0, true); // File comment length
    view.setUint16(34, 0, true); // Disk number start
    view.setUint16(36, 0, true); // Internal file attributes
    view.setUint32(38, 0, true); // External file attributes
    view.setUint32(42, item.localHeaderOffset, true);
    centralHeader.set(item.nameBytes, 46);

    parts.push(centralHeader);
    centralDirectorySize += centralHeader.byteLength;
  }

  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true); // End of central directory signature
  eocdView.setUint16(4, 0, true); // Number of this disk
  eocdView.setUint16(6, 0, true); // Disk where central directory starts
  eocdView.setUint16(8, prepared.length, true); // Entries on this disk
  eocdView.setUint16(10, prepared.length, true); // Total entries
  eocdView.setUint32(12, centralDirectorySize, true);
  eocdView.setUint32(16, centralDirectoryStart, true);
  eocdView.setUint16(20, 0, true); // ZIP comment length
  parts.push(eocd);

  return concatUint8Arrays(parts);
}

/**
 * Unpacks a PKZIP 2.0 archive and verifies CRC-32 checksums and sizes for each entry.
 */
export async function readZipArchive(zipBytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);

  let eocdOffset = -1;
  const minEocdStart = Math.max(0, zipBytes.byteLength - 22 - 0xffff);
  for (let i = zipBytes.byteLength - 22; i >= minEocdStart; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Invalid ZIP archive: End of Central Directory record not found.');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const centralDirOffset = view.getUint32(eocdOffset + 16, true);

  const files = new Map<string, Uint8Array>();
  let cursor = centralDirOffset;

  for (let i = 0; i < totalEntries; i += 1) {
    if (view.getUint32(cursor, true) !== 0x02014b50) {
      throw new Error(`Invalid ZIP archive: corrupt Central Directory header at offset ${cursor}.`);
    }

    const method = view.getUint16(cursor + 10, true);
    const expectedCrc = view.getUint32(cursor + 16, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const expectedUncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const name = textDecoder.decode(zipBytes.subarray(cursor + 46, cursor + 46 + nameLen));
    cursor += 46 + nameLen + extraLen + commentLen;

    if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
      throw new Error(`Invalid ZIP archive: corrupt Local File Header for "${name}".`);
    }
    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compressedPayload = zipBytes.subarray(dataStart, dataStart + compressedSize);

    let uncompressed: Uint8Array;
    if (method === 0) {
      uncompressed = compressedPayload.slice();
    } else if (method === 8) {
      uncompressed = await inflateRaw(compressedPayload);
    } else {
      throw new Error(`Unsupported ZIP compression method ${method} for "${name}".`);
    }

    if (uncompressed.byteLength !== expectedUncompressedSize) {
      throw new Error(
        `Size mismatch for "${name}": expected ${expectedUncompressedSize}, got ${uncompressed.byteLength}.`
      );
    }
    const actualCrc = computeCrc32(uncompressed);
    if (actualCrc !== expectedCrc) {
      throw new Error(
        `CRC-32 mismatch for "${name}": expected 0x${expectedCrc.toString(16)}, got 0x${actualCrc.toString(16)}.`
      );
    }

    files.set(name, uncompressed);
  }

  return files;
}
