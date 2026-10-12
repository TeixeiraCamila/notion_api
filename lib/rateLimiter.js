// Rate limiter proativo para a API do Notion: token bucket POR DOMÍNIO que
// espaça as chamadas para respeitar o limite de ~3 req/s por integração (API key).

// Mapa de buckets: cada domínio (books, entertainment) tem o seu. O login de auth
// roda em books|entertainment, porque precisa do mesmo client que lista os usuários.
const buckets = new Map();

// Cria um bucket de tokens: max_tokens define a rajada permitida e
// refill_per_sec a taxa sustentada. Com (3, 3) o limite é estrito.
function create_bucket(max_tokens, refill_per_sec) {
  return {
    tokens: max_tokens,
    max_tokens,
    refill_per_sec,
    last: Date.now(),
    queue: [], // fila de chamadas aguardando token
  };
}

// Processa a fila liberando chamadas conforme houver tokens; reabastece pelo
// tempo decorrido e reagenda via setTimeout enquanto houver chamadas esperando.
function pump(bucket) {
  const now = Date.now();
  const elapsed = (now - bucket.last) / 1000;

  // Reabastece tokens proporcionalmente ao tempo decorrido, sem exceder o máximo
  bucket.tokens = Math.min(bucket.max_tokens, bucket.tokens + elapsed * bucket.refill_per_sec);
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
    const wait_ms = Math.max(0, ((1 - bucket.tokens) / bucket.refill_per_sec) * 1000);
    setTimeout(() => pump(bucket), wait_ms);
  }
}

// Enfileira uma chamada ao Notion respeitando o limite de 3 req/s do domínio,
// criando o bucket no primeiro uso. `domain` identifica o bucket; `fn` devolve
// a Promise da chamada original.
export function with_rate_limit(domain, fn) {
  return new Promise((resolve, reject) => {
    // Cria o bucket do domínio no primeiro uso
    if (!buckets.has(domain)) buckets.set(domain, create_bucket(3, 3));

    const bucket = buckets.get(domain);
    bucket.queue.push({ fn, resolve, reject });
    pump(bucket);
  });
}
