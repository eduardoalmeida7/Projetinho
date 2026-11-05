# PuxaFila — Esfiharia Aladim — SPEC

Evolução do arquivo original `puxafila.html` (backup intacto em `/app/original/puxafila.html`) para sistema multiusuário:
React/TS (Vite) + FastAPI + MongoDB centralizado. O CSS original foi portado 1:1 (`frontend/src/puxafila.css`); extensões no mesmo padrão em `puxafila-ext.css`. Campainha original extraída para `frontend/public/campainha.mp3`.

## Perfis (validados no backend via `lib/auth.require`; admin passa em tudo)
- admin: tudo + Sistema (demo, backup/restauração, reset, configurações, usuários)
- operador (caixa): pedidos CRUD/cancelar/anexos, fila (visualizar), expedição (visualizar), histórico/auditoria, relatórios, mensagens
- cozinha: quadro Cozinha (RECEBIDO→EM_PREPARO→PRONTO→liberar)
- expedicao: fila/chamadas, motoqueiros CRUD, nota fiscal, saída, simulação GPS, finalizar, mensagens, histórico
- entregador: /entregador — vê posição na fila, recebe chamada (som), confirma/recusa, compartilha GPS real, finaliza

## Fluxo do pedido
RECEBIDO → EM_PREPARO → PRONTO → AGUARDANDO_ENTREGADOR → ENTREGADOR_CHAMADO → ENTREGADOR_ASSOCIADO → SAIU_PARA_ENTREGA → EM_ROTA (1ª localização) → ENTREGUE; CANCELADO (motivo obrigatório) de qualquer estado não final.
Cada mudança grava `historico[{status, em, por}]`. Edição só até AGUARDANDO_ENTREGADOR. `numero` único (índice único + checagem → 409).

## Fila / chamada
Fila = entregadores ativos+DISPONIVEL ordenados por `fila_entrada_em`. POST /api/calls {pedido_id} pega atomicamente o 1º da fila (toque 1), entregador → RECEBENDO. Ring até `toques_chamada` (default 3). Confirm → ENTREGADOR_ASSOCIADO. Sem resposta/recusa → entregador volta ao FINAL da fila, pedido volta a AGUARDANDO; botão "Chamar o próximo". Uma chamada ativa por pedido (409). Setting `exigir_todas_chamadas` reproduz a regra original (3 toques antes de associar), default false.
Entregar → entregador DISPONIVEL no final da fila, rastreamento encerrado e pontos de GPS apagados (privacidade).

## Documentos
`files` collection (binário no Mongo, ≤5 MB, validação por assinatura PDF/PNG/JPG/WEBP). Campos independentes: `doc_pedido`, `doc_nota`, `outros_docs[]`. GET /api/files/{id} exige login (entregador só do próprio pedido).

## GPS
Link público `/rastreio/{token}` (token aleatório 32 chars) — mostra só 1º nome, endereço, último ponto e linha do tempo; nada após encerrar. Real: página do entregador (navigator.geolocation). Simulação: botão na Expedição (setting `gps_simulacao`), pontos com origem SIMULADO e banner "MODO SIMULAÇÃO".

## WhatsApp
`lib/messaging.py` gera mensagens (CONFIRMACAO, PREPARO, PRONTO, SAIDA, RASTREIO, ENTREGUE, CANCELADO). Sem `WHATSAPP_TOKEN` + `WHATSAPP_PHONE_NUMBER_ID` no backend/.env → status PENDENTE (nunca “enviado”). ENVIADO só com wamid da Meta. Operador pode abrir wa.me e marcar ENVIADO_MANUAL (auditado).

## Coleções
users, orders, couriers, calls, messages, files, locations, audit (append-only, sem rota de delete), settings{id:"global"}.

## Relatórios
GET /api/reports/summary?periodo=hoje|ontem|7d|30d|custom&inicio&fim&entregador_id&status (fuso America/Sao_Paulo, base `recebido_em`). Export /api/reports/export?tipo=pedidos|entregas|entregadores|cancelamentos|faturamento|tempos&formato=csv|pdf.

## Sistema
Backup JSON v2 (`puxafila-backup-v2`), restauração v2 (substitui dados operacionais, auditoria só é complementada) e importação do JSON legado do puxafila.html (motoqueiros/pedidos/historico, mescla). Demo: 4 motoqueiros "(DEMO)" + pedidos D1001 (aguardando entregador), D1002 (em preparo), D1003 (recebido), todos `is_demo`.

## Seed
Usuários de `memory/test_credentials.md` + motoqueiro "Entregador Teste" (id courier-teste) vinculado ao usuário entregador.

## Iteração 2
- Auditoria (Histórico → Auditoria): filtros periodo=todos|hoje|ontem|7d|30d|custom (inicio/fim), ação, usuário; GET /api/audit e export GET /api/audit/export?formato=csv|pdf (operador, expedicao, admin).
- Cronômetros de espera (components/Elapsed.tsx) na Cozinha, Fila e Expedição; limites em settings `limite_cozinha_min` (20) e `limite_expedicao_min` (10); amarelo ≥75%, vermelho "ATRASADO".
- Painel TV: rota /painel (operador/expedição/admin), chamada ativa em destaque com campainha, próximos da fila, aguardando saída, em entrega.
- Documento de casos de uso: /app/docs/casos_de_uso.md (atores, diagramas Mermaid, UC01–UC20, matriz de permissões, regras de negócio).
- WhatsApp real: depende de WHATSAPP_TOKEN + WHATSAPP_PHONE_NUMBER_ID em backend/.env (opcional WHATSAPP_GRAPH_VERSION).
