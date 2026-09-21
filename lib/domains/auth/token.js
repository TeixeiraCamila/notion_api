// Utilitário de token de sessão — JWT HS256 assinado com HMAC (node:crypto, sem dependências).
// Stateless: sobrevive a cold starts no Vercel (diferente de cache em memória).
import crypto from 'node:crypto';
import { AuthenticationError } from '../../errors.js';

const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 dias

function encode(part) {
  return Buffer.from(JSON.stringify(part)).toString('base64url');
}

function decode(str) {
  return JSON.parse(Buffer.from(str, 'base64url').toString('utf8'));
}

function sign(input, secret) {
  return crypto.createHmac('sha256', secret).update(input).digest('base64url');
}

// Assina um JWT com payload + iat/exp. O secret vem de AUTH_JWT_SECRET.
export function sign_token(payload, secret = process.env.AUTH_JWT_SECRET) {
  if (!secret) {
    throw new AuthenticationError('Autenticação não configurada no servidor');
  }

  const iat = Math.floor(Date.now() / 1000);
  const header = encode({ alg: 'HS256', typ: 'JWT' });
  const body = encode({
    ...payload,
    iat,
    exp: iat + Math.floor(TOKEN_TTL_MS / 1000),
  });
  const signature = sign(`${header}.${body}`, secret);

  return `${header}.${body}.${signature}`;
}

// Verifica assinatura (timing-safe), expiração e retorna o payload decodificado.
export function verify_token(token, secret = process.env.AUTH_JWT_SECRET) {
  if (!secret) {
    throw new AuthenticationError('Autenticação não configurada no servidor');
  }

  const [header, body, signature] = String(token).split('.');
  if (!header || !body || !signature) {
    throw new AuthenticationError('Token inválido');
  }

  const expected = sign(`${header}.${body}`, secret);
  const received = Buffer.from(signature);
  const expected_buffer = Buffer.from(expected);
  if (
    received.length !== expected_buffer.length ||
    !crypto.timingSafeEqual(received, expected_buffer)
  ) {
    throw new AuthenticationError('Token inválido');
  }

  const payload = decode(body);
  if (payload.exp * 1000 < Date.now()) {
    throw new AuthenticationError('Sessão expirada');
  }

  return payload;
}
