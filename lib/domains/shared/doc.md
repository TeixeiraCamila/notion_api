# Domínio `shared`

Utilitários compartilhados entre domínios — sem rotas, sem service, sem Notion.
Montado em nenhum lugar: apenas importado pelos `schema.js`/`controller.js`.

## Arquivos

| Arquivo | O que faz | Exports |
|---|---|---|
| `validation.js` | Padroniza a resposta de erro do Zod em todos os domínios | `format_zod_error(error)` |

## `format_zod_error`

Converte um `ZodError` (retorno de `safeParse`) no formato global de resposta:

```json
{
  "error": "Erro de validação",
  "message": "primeira mensagem",
  "details": [{ "path": "campo", "message": "mensagem do campo" }]
}
```

- Usa `error.issues` e **não** `error.errors`: o apelido `errors` foi removido
  no Zod 4 e ler `issues` evita que o 400 perca a mensagem específica.
- As mensagens vêm em pt-BR porque os schemas definem `error`/`message`
  customizados (sem isso o Zod devolve "Invalid input" em inglês).

## Observações

- Centraliza o que antes estava duplicado em `books/schema.js` e
  `entertainment/schema.js`.
- Relacionado: `lib/errors.js` (raiz de `lib/`) define as classes de erro
  (`ValidationError` → 400, `AuthenticationError` → 401 etc.) tratadas pelo
  `errorHandler` global — outro compartilhado, mas fora de `lib/domains/`.
