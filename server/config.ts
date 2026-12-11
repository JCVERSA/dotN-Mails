import crypto from 'node:crypto';
import path from 'node:path';
import { z } from 'zod';

const RawEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  HOST: z.string().min(1).default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  APP_URL: z
    .string()
    .url('APP_URL must be a valid URL (e.g. https://mail.example.com)')
    .default('http://localhost:3000'),
  SQLITE_DB_PATH: z.string().min(1).default('./data/dotv.db'),
  ENCRYPTION_KEY: z.string().optional(),
  SESSION_SECRET: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  OWNER_GOOGLE_EMAIL: z.string().optional(),
});

const NormalizedEmailSchema = z.string().email();

export interface ServerConfig {
  nodeEnv: 'development' | 'production' | 'test';
  isProduction: boolean;
  host: string;
  port: number;
  appUrl: string;
  sqliteDbPath: string;
  encryptionKey: Buffer;
  sessionSecret: string;
  googleClientId: string;
  googleClientSecret: string;
  ownerGoogleEmail: string | null;
  oauthConfigured: boolean;
}

/**
 * Decode a 32-byte AES-256-GCM key from either a 64-char hex string
 * or a base64 string encoding 32 bytes.
 */
export function decodeEncryptionKey(raw: string): Buffer {
  const trimmed = raw.trim();
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }
  const b64 = Buffer.from(trimmed, 'base64');
  if (b64.length === 32) {
    return b64;
  }
  throw new Error(
    'ENCRYPTION_KEY must be exactly 32 bytes (64 hex characters or 44-character base64).'
  );
}

/**
 * Validate and normalize an owner Google email address.
 */
export function parseOwnerEmail(raw: string | undefined): string | null {
  if (!raw || raw.trim().length === 0) {
    return null;
  }
  const normalized = raw.trim().toLowerCase();
  if (
    normalized === 'owner@example.com' ||
    normalized === 'your-owner-email@gmail.com' ||
    normalized === 'my_owner_email'
  ) {
    return null;
  }
  const check = NormalizedEmailSchema.safeParse(normalized);
  if (!check.success) {
    throw new Error(
      'OWNER_GOOGLE_EMAIL must be a valid email address.'
    );
  }
  return check.data;
}

/**
 * Parse and validate server configuration at startup.
 * Never logs secret values on failure.
 */
export function loadServerConfig(
  env: NodeJS.ProcessEnv = process.env
): ServerConfig {
  const parsed = RawEnvSchema.safeParse(env);
  if (!parsed.success) {
    const fields = parsed.error.issues
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${fields}`);
  }

  const data = parsed.data;
  const isProduction = data.NODE_ENV === 'production';
  if (isProduction && new URL(data.APP_URL).protocol !== 'https:') {
    throw new Error('APP_URL must use HTTPS in production.');
  }

  let encryptionKey: Buffer;
  if (data.ENCRYPTION_KEY && data.ENCRYPTION_KEY.trim().length > 0) {
    encryptionKey = decodeEncryptionKey(data.ENCRYPTION_KEY);
  } else if (isProduction) {
    throw new Error(
      'ENCRYPTION_KEY is required in production (32-byte hex or base64).'
    );
  } else {
    // Deterministic dev/test key when .env is not present locally
    encryptionKey = crypto
      .createHash('sha256')
      .update('dotv-mails-dev-only-key-do-not-use-in-prod')
      .digest();
  }

  let sessionSecret: string;
  if (data.SESSION_SECRET && data.SESSION_SECRET.trim().length > 0) {
    if (data.SESSION_SECRET.trim().length < 32) {
      throw new Error('SESSION_SECRET must be at least 32 characters.');
    }
    sessionSecret = data.SESSION_SECRET.trim();
  } else if (isProduction) {
    throw new Error(
      'SESSION_SECRET is required in production (at least 32 characters).'
    );
  } else {
    sessionSecret = 'dotv-mails-dev-only-session-secret-32-bytes-minimum';
  }

  const googleClientId = (data.GOOGLE_CLIENT_ID ?? '').trim();
  const googleClientSecret = (data.GOOGLE_CLIENT_SECRET ?? '').trim();
  const isPlaceholder = (v: string) =>
    !v ||
    v.startsWith('your-google-') ||
    v === 'MY_CLIENT_ID' ||
    v === 'MY_CLIENT_SECRET';

  const oauthConfigured =
    !isPlaceholder(googleClientId) && !isPlaceholder(googleClientSecret);

  if (isProduction && !oauthConfigured) {
    throw new Error(
      'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are required in production.'
    );
  }

  const ownerGoogleEmail = parseOwnerEmail(data.OWNER_GOOGLE_EMAIL);
  if (isProduction && !ownerGoogleEmail) {
    throw new Error(
      'OWNER_GOOGLE_EMAIL is required in production and must be a valid email address.'
    );
  }

  const sqliteDbPath =
    data.SQLITE_DB_PATH === ':memory:'
      ? ':memory:'
      : path.resolve(process.cwd(), data.SQLITE_DB_PATH);

  return {
    nodeEnv: data.NODE_ENV,
    isProduction,
    host: data.HOST,
    port: data.PORT,
    appUrl: data.APP_URL.replace(/\/+$/, ''),
    sqliteDbPath,
    encryptionKey,
    sessionSecret,
    googleClientId,
    googleClientSecret,
    ownerGoogleEmail,
    oauthConfigured,
  };
}
