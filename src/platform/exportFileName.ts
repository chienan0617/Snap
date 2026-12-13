const DEFAULT_HEX_SUFFIX_LENGTH = 4;

/**
 * Generates a lowercase hexadecimal random string (default 4 chars, e.g. "a3f9").
 * Uses Web Crypto `getRandomValues` when available with a `Math.random` fallback.
 */
export function generateHexSuffix(length = DEFAULT_HEX_SUFFIX_LENGTH): string {
  const safeLength = Math.max(1, Math.floor(length));
  const byteCount = Math.ceil(safeLength / 2);
  let hex = '';

  if (
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.getRandomValues === 'function'
  ) {
    const bytes = new Uint8Array(byteCount);
    globalThis.crypto.getRandomValues(bytes);
    for (let i = 0; i < bytes.length; i += 1) {
      hex += bytes[i].toString(16).padStart(2, '0');
    }
  } else {
    for (let i = 0; i < byteCount; i += 1) {
      hex += Math.floor(Math.random() * 256)
        .toString(16)
        .padStart(2, '0');
    }
  }

  return hex.slice(0, safeLength);
}

/**
 * Builds an exported filename with a `-<4-char hex>` suffix placed right before `.ext`.
 * Normalizes leading dots on `ext`, strips a redundant trailing `.ext` from `baseName`,
 * and falls back to `ca-studio` if `baseName` is empty.
 */
export function formatExportFileNameWithHex(
  baseName: string,
  ext: string,
  hexSuffix: string = generateHexSuffix(),
): string {
  const normalizedExt = ext.trim().replace(/^\.+/, '');
  let normalizedBase = baseName.trim().replace(/\.+$/, '');

  if (normalizedExt) {
    const escapedExt = normalizedExt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    normalizedBase = normalizedBase.replace(new RegExp(`\\.${escapedExt}$`, 'i'), '');
  }

  const safeBase = normalizedBase || 'ca-studio';
  const withHex = `${safeBase}-${hexSuffix}`;
  return normalizedExt ? `${withHex}.${normalizedExt}` : withHex;
}
