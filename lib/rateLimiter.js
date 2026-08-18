// Rate limiter proativo para a API do Notion.
// O Notion limita ~3 requests/segundo por integração (API key).
// Este módulo usa um token bucket POR DOMÍNIO para espaçar as chamadas
// e respeitar esse limite, evitando respostas 429 antes mesmo que ocorram.

// Mapa de buckets: cada domínio (books, entertainment, users) tem o seu.
const buckets = new Map();

/**
 * Cria um novo bucket de tokens.
 * - maxTokens: capacidade máxima de tokens (rajada permitida)
 * - refillPerSec: tokens repostos por segundo (taxa sustentada)
 * Com (3, 3) o limite é estrito: no máximo 3 requests por segundo.
 */
function createBucket(maxTokens, refillPerSec) {
  return {
    tokens: maxTokens,
    maxTokens,
    refillPerSec,
    last: Date.now(),
    queue: [], // fila de chamadas aguardando token
  };
}

/**
 * Processa a fila do bucket liberando chamadas conforme houver tokens.
 * Reabastece tokens com base no tempo decorrido e agenda a próxima rodada
 * via setTimeout enquanto houver chamadas esperando.
 */
function pump(bucket) {
  const now = Date.now();
  const elapsed = (now - bucket.last) / 1000;

  // Reabastece tokens proporcionalmente ao tempo decorrido, sem exceder o máximo
  bucket.tokens = Math.min(bucket.maxTokens, bucket.tokens + elapsed * bucket.refillPerSec);
  bucket.last = now;

  // Executa chamadas enquanto houver token disponível
  while (bucket.tokens >= 1 && bucket.queue.length > 0) {
    const { fn, resolve, reject } = bucket.queue.shift();
    bucket.tokens -= 1;
    fn().then(resolve, reject);
  }

  // Se ainda há chamadas na fila, agenda o próximo pump no tempo necessário
  // para repor o token que falta (1 token / taxa = intervalo entre chamadas)
  if (bucket.queue.length > 0) {
    const waitMs = Math.max(0, ((1 - bucket.tokens) / bucket.refillPerSec) * 1000);
    setTimeout(() => pump(bucket), waitMs);
  }
}

/**
 * Enfileira uma chamada ao Notion respeitando o limite de 3 req/s do domínio.
 * @param {string} domain - domínio que identifica o bucket (books, entertainment, users)
 * @param {Function} fn - função que retorna a Promise da chamada ao Notion
 * @returns {Promise} mesma Promise da chamada original
 */
export function withRateLimit(domain, fn) {
  return new Promise((resolve, reject) => {
    // Cria o bucket do domínio no primeiro uso
    if (!buckets.has(domain)) buckets.set(domain, createBucket(3, 3));

    const bucket = buckets.get(domain);
    bucket.queue.push({ fn, resolve, reject });
    pump(bucket);
  });
}
