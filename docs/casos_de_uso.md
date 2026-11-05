# PuxaFila — Esfiharia Aladim
## Casos de Uso e Fluxo de Funcionamento

> Este material faz parte da atividade da aula de Engenharia de Requisitos. Ele transforma os requisitos RF001–RF020 em casos de uso e mostra quem executa cada operação no sistema que foi construído.

---

## 1. Atores

| Ator | Perfil no sistema | Responsabilidade principal |
|---|---|---|
| **Administrador** | `admin` | Usuários, configurações, backup/restauração, demonstração; acessa tudo |
| **Operador / Caixa** | `operador` | Cadastra, edita, consulta e cancela pedidos; anexa o pedido original; consulta relatórios e mensagens |
| **Cozinha** | `cozinha` | Inicia o preparo, marca o pedido pronto e libera para a expedição |
| **Expedição** | `expedicao` | Gerencia motoqueiros, chama entregadores, anexa a nota fiscal, registra a saída e finaliza entregas |
| **Entregador** | `entregador` | Recebe a chamada, confirma ou recusa, compartilha a localização e finaliza a entrega |
| **Cliente** (externo) | sem login | Recebe as mensagens e acompanha a entrega pelo link de rastreamento |
| **WhatsApp Business API** (sistema externo) | — | Entrega as mensagens ao cliente, quando estiver configurada |
| **GPS do celular** (sistema externo) | — | Fornece as coordenadas do entregador, com a permissão dele |

---

## 2. Diagrama de casos de uso (visão geral)

```mermaid
flowchart LR
  ADM([Administrador])
  OP([Operador/Caixa])
  CZ([Cozinha])
  EX([Expedição])
  EN([Entregador])
  CL([Cliente])
  WA[[WhatsApp API]]
  GPS[[GPS do celular]]

  subgraph PuxaFila
    UC01((UC01 Autenticar))
    UC02((UC02 Cadastrar pedido))
    UC03((UC03 Editar pedido))
    UC04((UC04 Cancelar pedido))
    UC05((UC05 Consultar pedidos))
    UC06((UC06 Anexar documentos))
    UC07((UC07 Atualizar preparação))
    UC08((UC08 Gerenciar motoqueiros))
    UC09((UC09 Chamar entregador))
    UC10((UC10 Confirmar/recusar chamada))
    UC11((UC11 Registrar saída))
    UC12((UC12 Compartilhar localização))
    UC13((UC13 Acompanhar entrega))
    UC14((UC14 Finalizar entrega))
    UC15((UC15 Enviar mensagens ao cliente))
    UC16((UC16 Consultar relatórios))
    UC17((UC17 Consultar auditoria))
    UC18((UC18 Backup e restauração))
    UC19((UC19 Gerenciar usuários e configurações))
    UC20((UC20 Painel da loja na TV))
  end

  ADM --- UC18 & UC19
  OP --- UC02 & UC03 & UC04 & UC05 & UC06 & UC16 & UC17 & UC20
  CZ --- UC07
  EX --- UC08 & UC09 & UC06 & UC11 & UC14 & UC17 & UC20
  EN --- UC10 & UC12 & UC14
  CL --- UC13
  UC15 --- WA
  UC12 --- GPS
  ADM -.herda todos.- OP
```

*O Administrador pode executar todos os casos de uso. Todos os atores internos passam pelo UC01 (Autenticar).*

---

## 3. Fluxo operacional do pedido (diagrama de estados)

```mermaid
stateDiagram-v2
  [*] --> RECEBIDO: Caixa cadastra (UC02)
  RECEBIDO --> EM_PREPARO: Cozinha inicia (UC07)
  EM_PREPARO --> PRONTO: Cozinha marca pronto
  PRONTO --> AGUARDANDO_ENTREGADOR: Cozinha/Expedição libera
  AGUARDANDO_ENTREGADOR --> ENTREGADOR_CHAMADO: Expedição chama o 1º da fila (UC09)
  ENTREGADOR_CHAMADO --> AGUARDANDO_ENTREGADOR: Sem resposta ou recusa
  ENTREGADOR_CHAMADO --> ENTREGADOR_ASSOCIADO: Entregador confirma (UC10)
  ENTREGADOR_ASSOCIADO --> SAIU_PARA_ENTREGA: Expedição registra saída + nota (UC11)
  SAIU_PARA_ENTREGA --> EM_ROTA: 1ª localização recebida (UC12)
  SAIU_PARA_ENTREGA --> ENTREGUE: Finalizar (UC14)
  EM_ROTA --> ENTREGUE: Finalizar (UC14)
  ENTREGUE --> [*]
  RECEBIDO --> CANCELADO: Caixa cancela com motivo (UC04)
  EM_PREPARO --> CANCELADO
  PRONTO --> CANCELADO
  AGUARDANDO_ENTREGADOR --> CANCELADO
  ENTREGADOR_ASSOCIADO --> CANCELADO
  SAIU_PARA_ENTREGA --> CANCELADO
  CANCELADO --> [*]
```

## 4. Estados do entregador

```mermaid
stateDiagram-v2
  [*] --> DISPONIVEL: Cadastrado ativo (entra no fim da fila)
  DISPONIVEL --> RECEBENDO: Chamado (1º da fila)
  RECEBENDO --> DISPONIVEL: Sem resposta / recusa (volta ao FIM da fila)
  RECEBENDO --> EM_ENTREGA: Saída registrada
  EM_ENTREGA --> DISPONIVEL: Entrega finalizada (volta ao FIM da fila)
  DISPONIVEL --> INATIVO: Desativado
  INATIVO --> DISPONIVEL: Reativado (fim da fila)
```

---

## 5. Diagrama de sequência — da chamada à entrega

```mermaid
sequenceDiagram
  actor EX as Expedição
  participant S as PuxaFila (servidor)
  actor EN as Entregador
  actor CL as Cliente
  participant WA as WhatsApp API

  EX->>S: Chamar entregador (pedido aguardando)
  S->>S: Pega o 1º ativo e disponível da fila (operação atômica)
  S-->>EX: Chamada ativa (toque 1) + campainha
  S-->>EN: Alerta no celular (campainha)
  alt Entregador confirma
    EN->>S: Confirmar recebimento
    S-->>EX: Pedido "Entregador associado"
  else Sem resposta / recusa
    EX->>S: Registrar sem resposta
    S->>S: Entregador vai para o fim da fila
    EX->>S: Chamar o próximo
  end
  EX->>S: Anexar nota fiscal + registrar saída
  S->>S: Gera link seguro de rastreamento
  S->>WA: Mensagens "Saiu para entrega" e "Link de rastreamento"
  WA-->>CL: WhatsApp (somente se configurado; senão fica PENDENTE)
  loop a cada N segundos
    EN->>S: Envia localização (GPS, com permissão)
  end
  CL->>S: Abre o link de rastreamento
  S-->>CL: Mapa + última posição + andamento
  EN->>S: Finalizar entrega
  S->>S: Encerra o rastreamento, apaga o trajeto e devolve o entregador ao fim da fila
  S->>WA: Mensagem "Pedido entregue"
```

---

## 6. Especificação dos casos de uso

Formato: **Ator · Pré-condição · Fluxo principal · Fluxos alternativos · Pós-condição · Requisitos atendidos**

### UC01 — Autenticar
- **Ator:** todos os perfis internos
- **Pré-condição:** usuário cadastrado e ativo
- **Fluxo principal:** 1) Informa e-mail e senha. 2) O sistema confere a senha (armazenada com hash bcrypt). 3) Cria a sessão (cookie protegido) e abre a tela do perfil.
- **Alternativos:** A1) Senha errada → mensagem de erro. A2) 5 erros seguidos → bloqueio por 5 minutos. A3) Usuário desativado → acesso negado.
- **Pós-condição:** sessão válida por 12 h; login registrado na auditoria.
- **Requisitos:** RNF003, RNF004

### UC02 — Cadastrar pedido
- **Ator:** Operador/Caixa
- **Pré-condição:** autenticado
- **Fluxo principal:** 1) Clica em "Novo pedido"; o sistema sugere o próximo número. 2) Informa cliente, telefone/WhatsApp, endereço, complemento, referência, valor e observações. 3) Opcionalmente anexa o pedido original (PDF/imagem até 5 MB). 4) Salva.
- **Alternativos:** A1) Número já existe → bloqueado ("Já existe um pedido com o número…"). A2) Campo obrigatório inválido → mensagem. A3) Arquivo não é PDF/imagem ou passa de 5 MB → recusado.
- **Pós-condição:** pedido com status RECEBIDO; mensagem de confirmação gerada para o cliente; auditoria "PEDIDO_CRIADO".
- **Requisitos:** RF001, RF005, RF015, RNF008, RNF009

### UC03 — Editar pedido
- **Ator:** Operador/Caixa
- **Pré-condição:** pedido em RECEBIDO, EM_PREPARO, PRONTO ou AGUARDANDO_ENTREGADOR
- **Fluxo principal:** 1) Abre "Editar". 2) Altera os dados. 3) Salva; a auditoria guarda o valor anterior e o novo.
- **Alternativos:** A1) Pedido já associado ou finalizado → edição bloqueada. A2) Novo número duplicado → bloqueado.
- **Requisitos:** RF002, RF014, RNF007

### UC04 — Cancelar pedido
- **Ator:** Operador/Caixa
- **Pré-condição:** pedido não entregue nem cancelado
- **Fluxo principal:** 1) Abre o pedido → "Cancelar pedido". 2) Informa o motivo (obrigatório). 3) Confirma.
- **Pós-condição:** status CANCELADO; o entregador (se houver) é liberado para o fim da fila; o rastreamento é encerrado; mensagem ao cliente; auditoria.
- **Requisitos:** RF003, RF014

### UC05 — Consultar pedidos
- **Ator:** Operador, Expedição
- **Fluxo:** busca por número, cliente, telefone ou endereço e filtra por status; abre o detalhe com a linha do tempo, os documentos, as mensagens e a auditoria do pedido.
- **Requisitos:** RF004

### UC06 — Anexar documentos
- **Atores:** Operador (pedido original, nota, outros); Expedição (nota fiscal, outros)
- **Fluxo principal:** escolhe o tipo → seleciona o arquivo → o sistema valida o conteúdo real do arquivo e guarda em um campo próprio.
- **Regra:** o pedido original e a nota fiscal ficam em campos separados, então um não substitui o outro. Substituir um documento é registrado como "DOCUMENTO_SUBSTITUIDO".
- **Requisitos:** RF005, RF006, RNF011

### UC07 — Atualizar preparação
- **Ator:** Cozinha (a Expedição também pode liberar um pedido PRONTO)
- **Fluxo principal:** no quadro da cozinha, toca em "Iniciar preparo" → "Marcar pronto" → "Liberar para expedição". Cada cartão mostra um cronômetro que fica vermelho quando passa do limite configurado.
- **Alternativos:** A1) Outro usuário já mudou o status → aviso "Atualize a tela" (o servidor confere o status esperado).
- **Pós-condição:** horário de cada etapa registrado; mensagens "em preparação" e "pronto" geradas.
- **Requisitos:** fluxo operacional §4, RF014

### UC08 — Gerenciar motoqueiros
- **Ator:** Expedição
- **Fluxo:** cadastra nome, telefone e placa; edita; ativa ou desativa; consulta a posição na fila e o histórico de entregas.
- **Regras:** não é possível desativar um entregador que está atendendo; placa não pode repetir; quem é reativado entra no fim da fila.
- **Requisitos:** RF007, RF008

### UC09 — Chamar entregador
- **Ator:** Expedição
- **Pré-condição:** pedido AGUARDANDO_ENTREGADOR e pelo menos um entregador ativo e disponível
- **Fluxo principal:** 1) Clica em "Chamar". 2) O servidor pega o 1º da fila de forma atômica (evita dois pedidos para o mesmo entregador). 3) Toca a campainha (balcão, celular do entregador e TV). 4) A Expedição pode repetir até N toques, com contador visível.
- **Alternativos:** A1) Chamada já ativa para o pedido → bloqueada. A2) Sem resposta ou recusa → registrado; o entregador vai para o fim da fila; botão "Chamar o próximo".
- **Requisitos:** RF009, RF010, RF011

### UC10 — Confirmar ou recusar chamada
- **Ator:** Entregador (ou a Expedição em nome dele)
- **Fluxo:** a tela do entregador mostra o alerta → "Confirmar recebimento" (pedido passa a ENTREGADOR_ASSOCIADO) ou "Recusar" (volta ao fim da fila).
- **Requisitos:** RF010, RF011

### UC11 — Registrar saída para entrega
- **Ator:** Expedição
- **Pré-condição:** entregador associado
- **Fluxo principal:** 1) Anexa a nota fiscal ou o comprovante. 2) "Registrar saída". 3) O sistema gera o link seguro de rastreamento e as mensagens de saída e de rastreamento.
- **Alternativos:** A1) Sem nota anexada → o sistema pede confirmação antes de continuar.
- **Requisitos:** RF012, RF016, RF017

### UC12 — Compartilhar localização
- **Ator:** Entregador · **Sistema externo:** GPS do celular
- **Fluxo:** toca em "Compartilhar minha localização" → o navegador pede permissão → as coordenadas são enviadas a cada N segundos.
- **Alternativos:** A1) Permissão negada → aviso. A2) **Modo de teste:** a Expedição usa "Simular GPS"; essas posições sempre aparecem marcadas como SIMULAÇÃO.
- **Requisitos:** RF017, RNF012

### UC13 — Acompanhar entrega
- **Ator:** Cliente (sem login)
- **Fluxo:** abre o link → vê o andamento, o primeiro nome do entregador, a placa e o mapa com a última posição.
- **Regras:** posição antiga é marcada como "desatualizada"; depois de entregue ou cancelado, nenhuma localização é mostrada.
- **Requisitos:** RF016, RF017, RNF012

### UC14 — Finalizar entrega
- **Atores:** Expedição ou o próprio Entregador
- **Pós-condição:** status ENTREGUE; o entregador volta para o **fim** da fila; o rastreamento é encerrado e o trajeto apagado; mensagem ao cliente; entra no histórico.
- **Requisitos:** RF013, RF014

### UC15 — Enviar mensagens ao cliente
- **Ator:** Sistema (automático), com acompanhamento do Operador/Expedição
- **Fluxo:** cada etapa gera uma mensagem. Se a WhatsApp API estiver configurada, ela é enviada e só aparece como "ENVIADO" quando a Meta confirma o recebimento.
- **Alternativos:** A1) Sem integração → fica PENDENTE; o operador pode abrir no WhatsApp, enviar manualmente e marcar "ENVIADO MANUALMENTE" (registrado na auditoria).
- **Requisitos:** RF015

### UC16 — Consultar relatórios e indicadores
- **Ator:** Operador, Administrador
- **Fluxo:** escolhe o período (hoje, ontem, 7 dias, 30 dias, personalizado), o entregador e o status → vê os indicadores → exporta em CSV ou PDF (pedidos, entregas, produtividade, cancelamentos, faturamento, tempos).
- **Requisitos:** RF018, RF019

### UC17 — Consultar auditoria
- **Ator:** Operador, Expedição, Administrador
- **Fluxo:** filtra por período (hoje, ontem, 7 dias, 30 dias, datas personalizadas), ação e usuário → exporta em CSV ou PDF.
- **Regra:** não existe nenhuma operação para apagar ou editar registros de auditoria.
- **Requisitos:** RF014, RNF007

### UC18 — Backup e restauração
- **Ator:** Administrador
- **Fluxo:** exporta um JSON completo; restaura um backup (a auditoria nunca é apagada, só complementada); importa o JSON do antigo puxafila.html, que é mesclado sem duplicar pedidos.
- **Requisitos:** RF020, RNF006

### UC19 — Gerenciar usuários e configurações
- **Ator:** Administrador
- **Fluxo:** cria e edita usuários, perfis e vínculo com o motoqueiro; configura toques, som, volume, repetição, simulação de GPS e limites de atraso.
- **Requisitos:** RNF004

### UC20 — Painel da loja (TV)
- **Ator:** Operador ou Expedição (abre na TV da loja)
- **Fluxo:** tela cheia com quem foi chamado (com campainha), os próximos da fila, os pedidos aguardando saída e as entregas em andamento, com cronômetros.
- **Requisitos:** RF009, RNF010

---

## 7. Matriz de permissões (quem faz cada operação)

| Operação | Admin | Caixa | Cozinha | Expedição | Entregador | Cliente |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| Cadastrar, editar e cancelar pedido | ✅ | ✅ | | | | |
| Consultar pedidos | ✅ | ✅ | ✅ (cozinha) | ✅ | só o próprio | |
| Anexar pedido original | ✅ | ✅ | | | | |
| Anexar nota fiscal | ✅ | ✅ | | ✅ | | |
| Atualizar preparação | ✅ | | ✅ | só liberar | | |
| Cadastrar motoqueiro | ✅ | | | ✅ | | |
| Chamar entregador | ✅ | | | ✅ | | |
| Confirmar ou recusar chamada | ✅ | | | ✅ | ✅ (própria) | |
| Registrar saída | ✅ | | | ✅ | | |
| Enviar GPS real | | | | | ✅ | |
| Simular GPS (teste) | ✅ | | | ✅ | | |
| Finalizar entrega | ✅ | | | ✅ | ✅ (própria) | |
| Ver rastreamento | ✅ | ✅ | | ✅ | | ✅ (link) |
| Relatórios | ✅ | ✅ | | | | |
| Auditoria | ✅ | ✅ | | ✅ | | |
| Backup, usuários e configurações | ✅ | | | | | |

> Todas as permissões são verificadas **no servidor**. Esconder um botão na tela não é suficiente: uma chamada direta à API sem permissão recebe o erro 403.

---

## 8. Regras de negócio

| Código | Regra |
|---|---|
| RN01 | O número do pedido é único (garantido por índice no banco) |
| RN02 | O pedido só pode ser editado até ficar "Aguardando entregador" |
| RN03 | O cancelamento exige motivo |
| RN04 | Só entregadores ativos e disponíveis entram na fila, ordenada pela hora de entrada |
| RN05 | A chamada sempre vai para o 1º da fila; um entregador nunca recebe dois pedidos ao mesmo tempo |
| RN06 | Sem resposta, recusa ou entrega finalizada → o entregador volta para o fim da fila |
| RN07 | Só pode existir uma chamada ativa por pedido |
| RN08 | Mensagem só aparece como "ENVIADA" quando o provedor confirma |
| RN09 | Localização simulada é sempre marcada como SIMULAÇÃO |
| RN10 | Ao encerrar a entrega, o link de rastreamento deixa de mostrar a localização e o trajeto é apagado |
| RN11 | A auditoria só recebe novos registros; nunca é apagada nem editada |

---

## 9. Próxima atividade sugerida
1. Escolher **3 casos de uso** e escrever os cenários de teste (dado / quando / então).
2. Relacionar cada caso de uso aos **25 critérios de aceitação** da especificação.
3. Discutir em grupo: qual perfil deveria poder **reabrir** um pedido entregue por engano? (requisito ainda não definido)
