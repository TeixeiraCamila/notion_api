# Próximos Passos - Backend

## 🔧 Infraestrutura
- [ ] Adicionar Docker para desenvolvimento
- [ ] Configurar CI/CD (GitHub Actions)
- [ ] Health check mais robusto (`/health` detalhado)

## 🔐 Segurança
- [ ] Rate limiting por IP
- [ ] Autenticação JWT (se necessário expor API)
- [ ] Logging estruturado (formato JSON)

## ⚡ Performance
- [ ] Otimizar queries do Notion (selecionar só campos necessários)
- [ ] Cache por tipo de query (não só global)
- [ ] Paginação otimizada com paralelismo

## 🏗️ Arquitetura
- [ ] Migrar para TypeScript
- [ ] Adicionar testes unitários (Jest/Vitest)
- [ ] Middleware de logging centralizado
- [ ] Separar validação em camada própria

## 📊 Features
- [ ] Busca avançada (filtros compostos)
- [ ] Endpoint de estatísticas agregadas
- [ ] Export/import JSON
- [ ] Webhooks (notificações em mudanças)

## 📈 Monitoramento
- [ ] Integrar Sentry para erros
- [ ] Métricas de performance (response time)
- [ ] Dashboard de saúde da API

## 📚 API
- [ ] Documentação (OpenAPI/Swagger)
- [ ] Versionamento (v1, v2)
- [ ] Padronizar responses (envelope { data, meta })

---

## Prioridade Recomendada

1. **Testes + TypeScript** - Qualidade de código
2. **Performance** - Cache otimizado
3. **Documentação**
4. **Segurança** - Rate limiting