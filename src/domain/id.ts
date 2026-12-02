/**
 * HTTP (Tailscale IP / LAN IP などの非セキュアコンテキスト) でも
 * 例外を出さずにユニーク ID を生成するユーティリティ。
 */
export function generateId(prefix: string, length = 8): string {
  const c = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;

  if (c && typeof c.randomUUID === 'function') {
    return `${prefix}-${c.randomUUID().replace(/-/g, '').slice(0, length)}`;
  }

  if (c && typeof c.getRandomValues === 'function') {
    const bytes = new Uint8Array(Math.ceil(length / 2));
    c.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${prefix}-${hex.slice(0, length)}`;
  }

  const rand = Math.random().toString(36).slice(2) + Date.now().toString(36);
  return `${prefix}-${rand.slice(0, length)}`;
}

/** structuredClone 非対応環境への安全なフォールバック付きディープクローン */
export function safeDeepClone<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
}
