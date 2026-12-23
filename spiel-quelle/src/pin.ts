import type { PinHash } from './game/accounts';

const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

/** Langsamer Prüfwert (PBKDF2) mit Zufallszusatz. Die PIN selbst wird nirgends gespeichert. */
async function derive(pin: string, salt: string): Promise<string> {
  const text = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', text.encode(pin), 'PBKDF2', false, ['deriveBits']);
  return toHex(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: text.encode(salt), iterations: 210_000 }, key, 256)));
}
export async function hashPin(pin: string): Promise<PinHash> {
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  return { salt, hash: await derive(pin, salt) };
}
export const checkPin = async (pin: string, h: PinHash) => (await derive(pin, h.salt)) === h.hash;
