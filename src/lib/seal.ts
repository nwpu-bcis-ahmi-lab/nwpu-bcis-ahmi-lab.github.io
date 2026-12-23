/** 用口令加密一段文字（构建时），以及在浏览器里解开。PBKDF2 + AES-GCM，都是自带的 WebCrypto，不引入依赖 */
type Bytes = Uint8Array<ArrayBuffer>;
const toText = (b: Bytes) => btoa(Array.from(b, (c) => String.fromCharCode(c)).join(''));
const toBytes = (s: string): Bytes => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(key: string, salt: Bytes) {
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 200_000 }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function seal(text: string, key: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await derive(key, salt), new TextEncoder().encode(text));
  return [salt, iv, new Uint8Array(data)].map(toText).join('.');
}

/** 口令不对时返回 null */
export async function unseal(sealed: string, key: string): Promise<string | null> {
  try {
    const [salt, iv, data] = sealed.trim().split('.').map(toBytes);
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await derive(key, salt), data));
  } catch {
    return null;
  }
}
