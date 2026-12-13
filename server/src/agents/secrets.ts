// Cifra de credenciais dos agentes (AES-256-GCM). O segredo nunca sai do backend.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config, env } from '../config.ts';

let cachedKey: Buffer | null = null;

function key(): Buffer {
  if (cachedKey) return cachedKey;
  let raw = env('SECRET_KEY');
  if (!raw) {
    const file = path.join(config.dataDir, 'secret.key');
    if (fs.existsSync(file)) raw = fs.readFileSync(file, 'utf8').trim();
    else {
      raw = randomBytes(32).toString('hex');
      fs.mkdirSync(config.dataDir, { recursive: true });
      fs.writeFileSync(file, raw, { mode: 0o600 });
    }
  }
  cachedKey = createHash('sha256').update(raw).digest();
  return cachedKey;
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join(':');
}

export function decryptSecret(enc: string): string {
  const [v, iv, tag, data] = enc.split(':');
  if (v !== 'v1' || !iv || !tag || data === undefined) throw new Error('Segredo armazenado em formato inválido.');
  const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
}
