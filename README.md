# Dataverse ER Diagram

Portal web para montar diagramas ER de tabelas do Dataverse (alternativa ao ERD Creator do XrmToolBox).

## Rodar

```bash
npm install
cp config.example.json config.json   # preencha ambientes + credenciais (arquivo ignorado pelo git)
npm run dev                          # API :3001 + Web http://localhost:5173
```

## Recursos
- Autocomplete de tabelas e solutions, ambientes dev/qa/hml/prd.
- Lookups com seta da coluna até a tabela alvo; polimórficos em âmbar/tracejado.
- Choices com opções, marcados como global (com nome) ou local.
- Relações N:1 e N:N; filtro de colunas Todas/Custom/Sistema; ocultar auditoria.
- Salvar/abrir em qualquer pasta (extensão `.dverd`, conteúdo JSON). Exporta JSON, Markdown, Mermaid e PNG.
- Re-sincronizar: recarrega metadados e lista colunas novas, removidas e alteradas.

## Segurança
Credenciais ficam só no backend (`config.json`, nunca enviado ao browser). Só são feitas leituras de metadados.
