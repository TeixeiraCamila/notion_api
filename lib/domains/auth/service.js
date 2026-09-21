// Service do domínio auth — valida credencial contra usuários reais do Notion
// e contra o AUTH_ACCESS_CODE do servidor; emite sessão JWT assinada.
import crypto from 'node:crypto';
import { get_client, get_user_client, limited_client_call } from '../../client.js';
import { AuthenticationError } from '../../errors.js';
import { sign_token } from './token.js';

const ACCESS_CODE = process.env.AUTH_ACCESS_CODE;

// Mesmo domínio do rate limiter usado em shared/users.js — respeita o limite
// real da integração Notion (3 req/s) que alimenta as consultas de usuário.
function get_users_domain() {
  if (get_client('books')) return 'books';
  if (get_client('entertainment')) return 'entertainment';
  return 'users';
}

// Comparação de strings em tempo constante (evita timing attack no código).
function text_matches(a, b) {
  const buffer_a = Buffer.from(String(a));
  const buffer_b = Buffer.from(String(b));
  return buffer_a.length === buffer_b.length && crypto.timingSafeEqual(buffer_a, buffer_b);
}

/**
 * Autentica pelo email/nome de um usuário real (person) do workspace Notion
 * mais o código de acesso armazenado no servidor. Quem passa o código é a dona.
 *
 * @param {{ name?: string, email?: string, codigo: string }} credentials
 * @returns {Promise<{ token: string, user: object }>}
 */
export async function login({ name, email, codigo }) {
  const notion = get_user_client();
  if (!notion) {
    throw new AuthenticationError('Nenhum cliente Notion disponível');
  }

  const domain = get_users_domain();
  const { results } = await limited_client_call(domain, () =>
    notion.users.list({ page_size: 100 })
  );

  const person = results.find((user) => {
    if (user.type !== 'person') return false;
    if (email) return user.person?.email?.toLowerCase() === email.toLowerCase();
    return user.name?.toLowerCase() === name.toLowerCase();
  });

  if (!person) {
    throw new AuthenticationError('Esse email não está no arquivo.');
  }

  if (!ACCESS_CODE || !text_matches(codigo, ACCESS_CODE)) {
    throw new AuthenticationError('O código não confere.');
  }

  const user = {
    id: person.id,
    name: person.name,
    email: person.person?.email || null,
    avatar_url: person.avatar_url || null,
    nivel: 'dona',
  };

  const token = sign_token({ sub: person.id, name: person.name, nivel: 'dona' });

  return { token, user };
}
