import { OAuth2Client } from 'google-auth-library';
import { z } from 'zod';

export type OAuthIntent =
  | 'login'
  | 'connect_account'
  | 'reconnect_account'
  | 'unlock';

/**
 * Strictly read-only Gmail scope for mailbox access.
 * Never request gmail.modify, gmail.compose, gmail.send, or mail.google.com.
 */
export const GMAIL_READONLY_SCOPE =
  'https://www.googleapis.com/auth/gmail.readonly';

export const OIDC_IDENTITY_SCOPES = 'openid email profile';

export const GMAIL_OAUTH_SCOPES = `${OIDC_IDENTITY_SCOPES} ${GMAIL_READONLY_SCOPE}`;

// Google's token response may normalize OIDC aliases to userinfo URLs.
const ALLOWED_MAIL_SCOPES = new Set(['openid','email','profile',GMAIL_READONLY_SCOPE,
  'https://www.googleapis.com/auth/userinfo.email','https://www.googleapis.com/auth/userinfo.profile']);
export function assertReadonlyMailScopes(scope: string | undefined): void {
  const scopes = scope?.trim().split(/\s+/).filter(Boolean) ?? [];
  if (!scopes.includes(GMAIL_READONLY_SCOPE) || scopes.some(s => !ALLOWED_MAIL_SCOPES.has(s))) {
    throw new OAuthProviderError('invalid_granted_scope','Google authorization must be limited to read-only Gmail.');
  }
}

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke';
const GOOGLE_USERINFO_ENDPOINT =
  'https://openidconnect.googleapis.com/v1/userinfo';

const ALLOWED_GOOGLE_ISSUERS = new Set([
  'https://accounts.google.com',
  'accounts.google.com',
]);

export interface BuildAuthUrlParams {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
  intent: OAuthIntent;
  loginHint?: string;
}

export function buildGoogleAuthorizationUrl(params: BuildAuthUrlParams): string {
  const url = new URL(GOOGLE_AUTH_ENDPOINT);
  url.searchParams.set('client_id', params.clientId);
  url.searchParams.set('redirect_uri', params.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('state', params.state);
  url.searchParams.set('code_challenge', params.codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');

  if (params.intent === 'unlock') {
    // Unlock uses OIDC identity verification ONLY — never requests Gmail scopes
    // or offline refresh tokens, and never adds an account.
    url.searchParams.set('scope', OIDC_IDENTITY_SCOPES);
    url.searchParams.set('prompt', 'select_account');
  } else if (params.intent === 'reconnect_account') {
    url.searchParams.set('scope', GMAIL_OAUTH_SCOPES);
    url.searchParams.set('access_type', 'offline');
    url.searchParams.set('prompt', 'consent');
  } else {
    // 'login' and 'connect_account'
    url.searchParams.set('scope', GMAIL_OAUTH_SCOPES);
    url.searchParams.set('access_type', 'offline');
    url.searchParams.set('prompt', 'select_account consent');
  }

  if (params.loginHint) {
    url.searchParams.set('login_hint', params.loginHint);
  }

  return url.toString();
}

export interface TokenExchangeResult {
  accessToken: string;
  refreshToken?: string;
  expiresIn: number;
  scope: string;
  idToken?: string;
}

export interface VerifiedGoogleIdentity {
  sub: string;
  email: string;
  emailVerified: true;
  name?: string;
}

export interface RefreshTokenResult {
  accessToken: string;
  refreshToken?: string;
  expiresIn: number;
  scope?: string;
}

export class OAuthProviderError extends Error {
  readonly code: string;
  readonly isInvalidGrant: boolean;

  constructor(code: string, message: string, isInvalidGrant = false) {
    super(message);
    this.name = 'OAuthProviderError';
    this.code = code;
    this.isInvalidGrant = isInvalidGrant;
  }
}

export interface GoogleOAuthProvider {
  exchangeCode(params: {
    code: string;
    codeVerifier: string;
    redirectUri: string;
  }): Promise<TokenExchangeResult>;
  fetchVerifiedIdentity(
    accessToken: string,
    idToken?: string
  ): Promise<VerifiedGoogleIdentity>;
  refreshAccessToken(refreshToken: string): Promise<RefreshTokenResult>;
  revokeToken(token: string): Promise<boolean>;
}

const TokenResponseSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  expires_in: z.number().int().positive().default(3600),
  scope: z.string().default(''),
  id_token: z.string().min(1).optional(),
});

const IdTokenClaimsSchema = z.object({
  iss: z.string().min(1),
  aud: z.union([z.string().min(1), z.array(z.string().min(1))]),
  sub: z.string().min(1),
  email: z.string().email(),
  email_verified: z.boolean().optional(),
  exp: z.number().int(),
  iat: z.number().int().optional(),
  name: z.string().optional(),
});

const UserInfoSchema = z.object({
  sub: z.string().min(1),
  email: z.string().email(),
  email_verified: z.boolean(),
  name: z.string().optional(),
});

/**
 * Cryptographically verifies a Google OIDC `id_token` JWT using
 * `google-auth-library` (`OAuth2Client.verifyIdToken`) against Google's
 * federated public keys, checking signature, issuer, audience, expiration,
 * and `email_verified === true`.
 */
export async function verifyGoogleIdToken(
  idToken: string,
  expectedClientId: string,
  oauth2Client: OAuth2Client = new OAuth2Client({clientId: expectedClientId, transporterOptions:{timeout:10_000, retry:false}})
): Promise<VerifiedGoogleIdentity> {
  if (!idToken || typeof idToken !== 'string') {
    throw new OAuthProviderError(
      'missing_id_token',
      'Missing Google OIDC ID token.'
    );
  }
  if (!expectedClientId || typeof expectedClientId !== 'string') {
    throw new OAuthProviderError(
      'missing_client_id',
      'Google OAuth client ID is required for ID token verification.'
    );
  }

  let payloadUnknown: unknown;
  try {
    const ticket = await oauth2Client.verifyIdToken({
      idToken,
      audience: expectedClientId,
    });
    payloadUnknown = ticket.getPayload();
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/expired|Token used too late/i.test(msg)) {
      throw new OAuthProviderError(
        'expired_id_token',
        'Google OIDC ID token has expired.'
      );
    }
    if (/audience|Wrong recipient/i.test(msg)) {
      throw new OAuthProviderError(
        'invalid_id_token_audience',
        'Google OIDC ID token audience does not match client ID.'
      );
    }
    if (/issuer|Invalid token signature|Wrong issuer/i.test(msg)) {
      if (/issuer/i.test(msg)) {
        throw new OAuthProviderError(
          'invalid_id_token_issuer',
          'Google OIDC ID token issuer is invalid.'
        );
      }
      throw new OAuthProviderError(
        'invalid_id_token_signature',
        'Google OIDC ID token signature verification failed.'
      );
    }
    throw new OAuthProviderError(
      'invalid_id_token_signature',
      'Google OIDC ID token cryptographic verification failed.'
    );
  }

  const parsed = IdTokenClaimsSchema.safeParse(payloadUnknown);
  if (!parsed.success) {
    throw new OAuthProviderError(
      'invalid_id_token_claims',
      'Google OIDC ID token claims are missing or malformed.'
    );
  }

  const claims = parsed.data;

  if (!ALLOWED_GOOGLE_ISSUERS.has(claims.iss)) {
    throw new OAuthProviderError(
      'invalid_id_token_issuer',
      'Google OIDC ID token issuer is invalid.'
    );
  }

  const audMatches = Array.isArray(claims.aud)
    ? claims.aud.includes(expectedClientId)
    : claims.aud === expectedClientId;
  if (!audMatches) {
    throw new OAuthProviderError(
      'invalid_id_token_audience',
      'Google OIDC ID token audience does not match client ID.'
    );
  }

  if (claims.exp * 1000 <= Date.now()) {
    throw new OAuthProviderError(
      'expired_id_token',
      'Google OIDC ID token has expired.'
    );
  }

  if (claims.email_verified !== true) {
    throw new OAuthProviderError(
      'unverified_email',
      'Google account email address is not verified.'
    );
  }

  return {
    sub: claims.sub,
    email: claims.email.trim().toLowerCase(),
    emailVerified: true,
    name: claims.name,
  };
}

export interface RealGoogleOAuthProviderOptions {
  oauth2Client?: OAuth2Client;
  verifyUserInfo?: boolean;
}

export class RealGoogleOAuthProvider implements GoogleOAuthProvider {
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly oauth2Client: OAuth2Client;
  private readonly verifyUserInfo: boolean;

  constructor(
    clientId: string,
    clientSecret: string,
    options: RealGoogleOAuthProviderOptions = {}
  ) {
    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.oauth2Client =
      options.oauth2Client ?? new OAuth2Client({clientId, clientSecret, transporterOptions:{timeout:10_000, retry:false}});
    this.verifyUserInfo = options.verifyUserInfo ?? true;
  }

  async exchangeCode(params: {
    code: string;
    codeVerifier: string;
    redirectUri: string;
  }): Promise<TokenExchangeResult> {
    const body = new URLSearchParams({
      client_id: this.clientId,
      client_secret: this.clientSecret,
      code: params.code,
      code_verifier: params.codeVerifier,
      grant_type: 'authorization_code',
      redirect_uri: params.redirectUri,
    });

    const response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: AbortSignal.timeout(10_000),
    });

    const raw: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const oauthErr =
        typeof raw === 'object' &&
        raw !== null &&
        typeof (raw as Record<string, unknown>).error === 'string'
          ? ((raw as Record<string, unknown>).error as string)
          : 'token_exchange_failed';
      throw new OAuthProviderError(
        oauthErr,
        'Failed to exchange Google authorization code.',
        oauthErr === 'invalid_grant'
      );
    }

    const parsed = TokenResponseSchema.safeParse(raw);
    if (!parsed.success) {
      throw new OAuthProviderError(
        'invalid_token_response',
        'Google returned an unexpected token payload.'
      );
    }

    return {
      accessToken: parsed.data.access_token,
      refreshToken: parsed.data.refresh_token,
      expiresIn: parsed.data.expires_in,
      scope: parsed.data.scope,
      idToken: parsed.data.id_token,
    };
  }

  async fetchVerifiedIdentity(
    accessToken: string,
    idToken?: string
  ): Promise<VerifiedGoogleIdentity> {
    if (!idToken) {
      throw new OAuthProviderError(
        'missing_id_token',
        'Google token response did not include an OIDC ID token.'
      );
    }

    // 1. Cryptographically verify the OIDC ID token (signature, iss, aud, exp, email_verified)
    const idTokenIdentity = await verifyGoogleIdToken(
      idToken,
      this.clientId,
      this.oauth2Client
    );

    if (!this.verifyUserInfo) {
      return idTokenIdentity;
    }

    // 2. Cross-check UserInfo endpoint for profile metadata & subject/email consistency
    const response = await fetch(GOOGLE_USERINFO_ENDPOINT, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10_000),
    });

    const raw: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      throw new OAuthProviderError(
        'userinfo_failed',
        'Failed to verify Google account identity.'
      );
    }

    const parsed = UserInfoSchema.safeParse(raw);
    if (!parsed.success) {
      throw new OAuthProviderError(
        'invalid_userinfo',
        'Google userinfo response did not match expected schema.'
      );
    }

    if (parsed.data.email_verified !== true) {
      throw new OAuthProviderError(
        'unverified_email',
        'Google account email address is not verified.'
      );
    }

    const normalizedUserInfoEmail = parsed.data.email.trim().toLowerCase();
    if (
      parsed.data.sub !== idTokenIdentity.sub ||
      normalizedUserInfoEmail !== idTokenIdentity.email
    ) {
      throw new OAuthProviderError(
        'identity_mismatch',
        'Google UserInfo identity did not match verified ID token claims.'
      );
    }

    return {
      sub: idTokenIdentity.sub,
      email: idTokenIdentity.email,
      emailVerified: true,
      name: parsed.data.name ?? idTokenIdentity.name,
    };
  }

  async refreshAccessToken(refreshToken: string): Promise<RefreshTokenResult> {
    const body = new URLSearchParams({
      client_id: this.clientId,
      client_secret: this.clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    });

    const response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: AbortSignal.timeout(10_000),
    });

    const raw: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const oauthErr =
        typeof raw === 'object' &&
        raw !== null &&
        typeof (raw as Record<string, unknown>).error === 'string'
          ? ((raw as Record<string, unknown>).error as string)
          : 'refresh_failed';
      throw new OAuthProviderError(
        oauthErr,
        'Google token refresh failed.',
        oauthErr === 'invalid_grant'
      );
    }

    const parsed = TokenResponseSchema.safeParse(raw);
    if (!parsed.success) {
      throw new OAuthProviderError(
        'invalid_refresh_response',
        'Google returned an invalid token refresh response.'
      );
    }

    return {
      accessToken: parsed.data.access_token,
      refreshToken: parsed.data.refresh_token,
      expiresIn: parsed.data.expires_in,
      scope: parsed.data.scope,
    };
  }

  async revokeToken(token: string): Promise<boolean> {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4000);
      try {
        const body = new URLSearchParams({ token });
        const response = await fetch(GOOGLE_REVOKE_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: body.toString(),
          signal: controller.signal,
        });
        return response.ok;
      } finally {
        clearTimeout(timeout);
      }
    } catch {
      return false;
    }
  }
}
