# Arquitetura

## Visão geral

O motor de poker e a IA do jogo original já eram módulos sem dependência da tela. Eles foram para `shared/` e são os **mesmos arquivos** no modo Solo (rodando no navegador) e no Online (rodando no servidor). Não existem duas versões das regras.

```text
Navegador de cada pessoa                       Computador do anfitrião
┌──────────────────────────┐   intenções    ┌───────────────────────────────┐
│ client/  desenha e pergunta ├──────────────►│ server/  decide e cronometra    │
│          o que recebeu      │◄──────────────┤          usa shared/ (o motor)  │
└──────────────────────────┘  visão própria  └───────────────────────────────┘
```

| Pasta | Responsabilidade |
|---|---|
| `shared/core` | Baralho, embaralhamento, avaliador, potes, posições, validação e andamento de uma mão |
| `shared/game` | Partidas: assentos, blinds, eliminação, prêmios, recompra, entrada e saída no meio |
| `shared/ai` | Visão pública, ranges, simulação, modelo de adversários, perfis e decisão |
| `shared/online/protocol.js` | Nomes dos eventos, limites e opções das salas: o contrato entre os dois lados |
| `server/engine` | `table.js`, a mesa autoritativa; `visibility.js`, o que cada pessoa pode ver; `pacing.js`, o ritmo |
| `server/rooms` | Salas, anfitrião, reserva de lugar, chat, regras e persistência |
| `server/sockets` | Porta de entrada das mensagens: identidade, limites, validação e resposta |
| `server/services` | Sessões, senhas, banco de dados e endereço público |
| `server/middleware`, `server/utils` | Cabeçalhos, limites de uso, limpeza de dados, sorteio criptográfico, registro |
| `client/js/ui` | Telas, mesa, animações, cartas e retratos, usados nos dois modos |
| `client/js/online` | Conexão, sala, mesa online, chat, reconexão e resultados |
| `client/js/state`, `stats`, `storage`, `training`, `audio` | Modo Solo: condução da partida, indicadores, gravação local, treinador e sons |
| `scripts/launcher` | O que os `.bat` executam |
| `original/` | Cópia intacta do arquivo HTML original |

`npm run build` gera `public/` (o que o servidor entrega) e `dist/veludo-solo.html` (o Solo em um arquivo). A pasta `public/` vai pronta no pacote: quem só joga não precisa compilar nada.

## Autoridade do servidor

O navegador envia **intenções** ("quero aumentar para 600"); o servidor decide. Uma ação só vale se:

1. a conexão tem uma sessão válida, e a sessão está na sala;
2. a sessão está sentada, e a vez é dela (o lugar nunca vem na mensagem);
3. o número da vez (`turn`) é o atual, o que elimina cliques atrasados;
4. o identificador da ação (`id`) ainda não foi processado, o que elimina repetições;
5. `shared/core/rules.js` aceita a ação e o valor.

Cada mudança aumenta `version`. O cliente aplica as atualizações em ordem e pede o estado completo (`game:sync`) se perceber um salto.

### O que cada pessoa recebe

`server/engine/visibility.js` monta a visão de cada um **campo por campo, com o que é permitido**; o que não está na lista não sai. O baralho, a semente e os modelos dos bots nunca entram na visão. As cartas dos outros são enviadas como `null` até o showdown, e só aparecem se foram mostradas pelas regras (quem perde sem precisar mostrar continua oculto).

Os testes `security.test.js` e `scripts/e2e/online.mjs` inspecionam tudo o que trafega e comparam com as cartas reais.

## Eventos

Todos os pedidos têm resposta: `{ ok: true, data }` ou `{ ok: false, code, message }`.

| Do navegador | Para quê |
|---|---|
| `player:profile`, `player:ping` | Apelido e retrato; latência |
| `room:create`, `room:peek`, `room:join`, `room:leave` | Criar, consultar, entrar e sair |
| `room:configure`, `room:password`, `room:ready`, `room:kick`, `room:mute`, `room:host` | Regras, senha, pronto e comandos do anfitrião |
| `room:bot-add`, `room:bot-set`, `room:bot-remove` | Bots |
| `room:claim`, `room:claim-answer` | Recuperar o lugar vindo de outro aparelho ou endereço |
| `game:start`, `game:stop`, `game:action`, `game:rebuy`, `game:back`, `game:sync` | Partida |
| `chat:message` | Conversa |

| Do servidor | Conteúdo |
|---|---|
| `player:session` | Identidade e tudo o que é preciso para retomar: sala, conversa e partida |
| `player:replaced` | A mesma pessoa abriu o jogo em outra aba |
| `room:update`, `room:closed`, `room:latency`, `room:claim` | Sala |
| `game:state`, `game:update`, `game:finish` | Estado completo; estado com os lances desde o anterior (nova mão, vez, ação, showdown, fim da mão); fim da partida |
| `chat:message`, `server:address`, `error:notification` | Conversa e avisos do sistema; endereço público; recusas fora de um pedido |

Conexão, queda e retorno (`player:connect`, `player:disconnect`, `player:reconnect` na especificação) são os eventos do próprio Socket.IO somados a `player:session`. Os momentos da mão (`game:turn`, `game:hand:start`, `game:hand:end`, `game:showdown`) chegam juntos em `game:update`, na lista `events`: em uma mensagem só, não há como receber o showdown antes da última carta.

## Segurança

| Risco | Proteção |
|---|---|
| Ver cartas alheias | Lista do que é permitido por pessoa; nada oculto é enviado |
| Forjar ações, fichas ou identidade | As cinco verificações acima; nenhum saldo, lugar ou permissão vem do cliente |
| Roubar uma sessão | Token de 32 bytes aleatórios; o servidor guarda só o SHA-256; retorno sem token exige o aval do anfitrião |
| Adivinhar códigos ou senhas | Cerca de 887 milhões de códigos; tentativas erradas limitadas por endereço; senha com `scrypt` e sal próprio |
| Previsão do baralho | Fisher–Yates com `crypto.randomInt()` |
| XSS no chat e nos nomes | A tela só cria texto, nunca HTML; política de conteúdo (CSP) sem scripts externos nem embutidos |
| Outro site abrir conexão pelo navegador da vítima | `Origin` precisa ser o mesmo endereço da página |
| Inundação de mensagens | Limites por conexão, por endereço, no chat e por tamanho; quem insiste é desligado |
| Caracteres invisíveis e imitação de apelido | Textos normalizados; comparação que ignora acentos e maiúsculas |

O que **não** está coberto: o dono do computador do servidor controla o programa e, com conhecimento técnico, poderia alterá-lo. Jogue com um anfitrião de confiança. Também não há como impedir que duas pessoas combinem jogadas por fora.

## Quedas e retorno

- A sessão fica no navegador. Ao reconectar, `player:session` traz sala, conversa, cartas e tempo restante.
- Quem cai na própria vez tem o relógio correndo. No fim, a mesa passa por ele se for permitido, ou desiste. Na mão seguinte do cash game, não recebe cartas até voltar; em torneio, segue pagando os blinds.
- Quando todas as pessoas caem, a mesa congela até alguém voltar.
- Vencida a reserva, o lugar é liberado. No cash game, as fichas ficam guardadas até o fim da partida e voltam se a pessoa entrar de novo.
- O anfitrião que cai tem 20 segundos antes de a função passar adiante.
- **Persistência**: a sala é gravada em SQLite (o que vem no Node, sem instalar nada) a cada mudança e no fim de cada mão, nunca durante: o baralho não vai para o disco. Ao reabrir, a mão interrompida é anulada e as fichas voltam ao início dela. Salas com mais de 24 horas são descartadas.

## Testes

- `tests/*.test.js`: regras, potes, avaliador, sessões, IA, armazenamento, estatísticas, treinador e geometria da mesa.
- `tests/online/table.test.js`: a mesa autoritativa, com relógio e baralho controlados.
- `tests/online/multiplayer.test.js`, `rooms.test.js`, `reconnect.test.js`, `security.test.js`, `http.test.js`: servidor real e clientes Socket.IO reais.
- `scripts/e2e/solo.mjs` e `online.mjs`: navegadores de verdade, jogando pela interface.

Para acelerar, os testes encurtam as esperas (`scale`); as regras são as mesmas.

## Decisões

- **JavaScript em módulos, com tipos em JSDoc.** Continua o estilo do original; `npm run check` confere os tipos sem etapa de compilação no servidor.
- **Duas dependências em produção**: Express e Socket.IO. O SQLite é o do próprio Node.
- **Estado completo a cada atualização**, em vez de diferenças: poucos KB por jogada e nenhuma chance de as telas divergirem.
- **Tempo restante, não hora marcada**: relógios de computadores diferentes não batem.
- **Endereço de origem da página** para o Socket.IO. Nenhum endereço fixo no cliente; o túnel pode mudar à vontade.
- **`.bat` mínimos** que chamam programas em Node: a parte difícil fica testável, e acentos não quebram no Prompt.
