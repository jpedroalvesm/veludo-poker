# Veludo Poker

Texas Hold'em sem limite para jogar sozinho, contra adversários controlados por IA, ou com amigos pela internet, usando o seu próprio computador como servidor. As fichas são virtuais e não têm valor em dinheiro.

- **Solo**: cash game, torneio, heads-up e treinamento contra bots. Funciona sem internet.
- **Online**: salas privadas de 2 a 10 participantes, só com pessoas ou com pessoas e bots. Seus amigos não instalam nada: abrem um link no computador ou no celular.

![Mesa online no computador](capturas/mesa-online.jpg)

## Começar em 3 passos (Windows)

Só quem vai abrir o jogo faz isto. Extraia o ZIP inteiro antes (botão direito, **Extrair tudo**).

1. Abra **`instalar.bat`**. Ele confere o que falta e orienta a instalação. É só na primeira vez.
2. Abra **`iniciar-online.bat`**. Em alguns segundos aparece um quadro com o endereço para seus amigos, e o jogo abre no seu navegador.
3. No jogo, escolha **Online**, **Criar uma sala** e **Convidar**. Cole o convite na conversa com seus amigos.

Para jogar só no seu computador, ou com quem está no mesmo Wi-Fi, use **`iniciar-local.bat`**. Para fechar tudo, **`encerrar.bat`**.

> Se o Windows mostrar um aviso de segurança ao abrir os arquivos `.bat`, é porque vieram da internet. Escolha **Executar** (ou **Mais informações** e **Executar assim mesmo**).

## O que precisa estar instalado

| Programa | Para quê | Como instalar |
|---|---|---|
| Node.js 22.13 ou mais novo | Roda o servidor do jogo | O `instalar.bat` oferece a instalação. Ou baixe a versão **LTS** em [nodejs.org](https://nodejs.org) e aceite as opções padrão |
| cloudflared | Cria o endereço público. Só é preciso para jogar pela internet | O `instalar.bat` oferece a instalação. As outras formas estão abaixo |

Os dois são gratuitos e não pedem cadastro.

### Instalar o Node.js à mão

1. Entre em [nodejs.org](https://nodejs.org) e baixe a versão **LTS** para Windows.
2. Abra o arquivo baixado e avance com as opções padrão.
3. Feche as janelas do Veludo que estiverem abertas e abra o `instalar.bat` de novo.

### Instalar o cloudflared à mão

Pelo instalador da Microsoft, no Prompt de Comando:

```bash
winget install --id Cloudflare.cloudflared
```

Ou sem instalador:

1. Baixe `cloudflared-windows-amd64.exe` na [página oficial de versões](https://github.com/cloudflare/cloudflared/releases/latest).
2. Mude o nome do arquivo para `cloudflared.exe`.
3. Coloque-o na pasta do Veludo Poker, ao lado do `iniciar-online.bat`.

### Computador necessário

- Windows 10 ou 11 de 64 bits.
- 4 GB de memória. O servidor usa cerca de 80 MB com uma mesa de 10; o resto é o navegador.
- Cerca de 100 MB livres, além do Node.js.
- Internet com pelo menos 2 Mbps de **envio**. Com 10 na mesa, cada pessoa recebeu cerca de 10 KB por segundo nas medições.

Quem é convidado só precisa de um navegador atual (Chrome, Edge, Firefox ou Safari) no computador, tablet ou celular.

## Jogar com amigos

### Criar a sala

1. Com o `iniciar-online.bat` aberto, entre em **Online** e **Criar uma sala**.
2. Escolha apelido e retrato. Se quiser, dê nome e senha à sala.
3. Defina as regras: modo, lugares (2 a 10), blinds, fichas iniciais, ante, recompra, tempo por jogada, reserva de lugar e velocidade.
4. Na sala, toque em **Convidar**. O convite já leva o código. Quem preferir entra no endereço e digita as 6 letras e números em **Entrar com código**.
5. Adicione bots, se quiser, escolhendo estilo e dificuldade.
6. Quando todos tocarem em **Estou pronto**, toque em **Começar a partida**.

As regras podem mudar até o início. Depois de cada partida, todos voltam à sala, com o placar acumulado.

### O que o anfitrião pode fazer

- Mudar regras e senha, e chamar ou tirar bots, antes da partida.
- Silenciar alguém no chat, remover da sala ou passar a função de anfitrião.
- Encerrar a partida (menu da mesa).

Quem foi removido não volta com a mesma identidade. Se insistir por outro navegador, proteja a sala com senha.

Se o anfitrião sair, outra pessoa assume na hora. Se ele só perder a conexão, a troca acontece depois de 20 segundos.

### Se alguém cair

O lugar, as cartas e as fichas ficam reservados pelo tempo definido na sala (5 minutos, no padrão). Na vez de quem caiu, o tempo corre: quando acaba, a mesa passa por ele se for permitido, ou desiste. Ao voltar, a pessoa recebe a situação atual da mesa. Recarregar a página ou fechar e abrir o navegador também funciona.

Se todas as pessoas caírem, a mesa espera. Depois de 10 minutos sem ninguém, a sala fecha.

### Bom saber

- **Duas abas do mesmo navegador são a mesma pessoa.** Para testar sozinho com dois jogadores, use uma janela anônima ou outro navegador.
- **Não deixe o computador dormir** durante o jogo. Em Configurações do Windows, Sistema, Energia, aumente o tempo de suspensão.
- **O servidor é o seu computador.** Se ele desligar, a partida para. As salas ficam guardadas entre uma mão e outra e voltam se você reabrir o servidor em até 24 horas; a mão que estava em andamento é anulada e as fichas voltam ao que eram antes dela.

## O endereço da Cloudflare

O `iniciar-online.bat` usa o Quick Tunnel, um túnel temporário e gratuito da Cloudflare. Ele dispensa abrir portas no roteador, IP fixo, domínio e hospedagem. Em troca:

- **O endereço muda** toda vez que o jogo é aberto. Mande o convite novo a cada dia de jogo.
- **Não há garantia de funcionamento.** A Cloudflare oferece esse túnel para testes e experiências, sem compromisso de disponibilidade.
- **Há limite de 200 pedidos simultâneos.** Uma noite de poker fica muito abaixo disso.
- O tráfego passa pela Cloudflare, com HTTPS.

Detalhes na [documentação da Cloudflare](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/).

Se o túnel cair com o jogo aberto, ele é refeito sozinho, com **outro endereço**. A partida continua no servidor. Quem estava fora entra no link novo com o mesmo apelido, toca em **Sou eu, quero meu lugar**, e o anfitrião confirma.

Para abrir o túnel à mão, com o `iniciar-local.bat` já aberto:

```bash
cloudflared tunnel --url http://localhost:3000
```

Quem tem domínio próprio pode criar um túnel permanente na Cloudflare apontando para `http://localhost:3000` e informar o endereço em `PUBLIC_URL`, no arquivo `.env`.

## Encerrar

Qualquer uma destas formas serve:

- abrir o `encerrar.bat`;
- fechar a janela do servidor;
- apertar `Ctrl+C` nela.

O `encerrar.bat` fecha só o que o Veludo abriu. Outros programas em Node.js e outros túneis continuam funcionando.

## Mudar a porta

1. Copie o arquivo `.env.example` e dê à cópia o nome `.env`.
2. Troque a linha `# PORT=3000` por `PORT=3001` (sem o `#`).
3. Encerre e abra o jogo de novo.

O mesmo arquivo traz as outras opções, todas explicadas.

## Problemas comuns

| O que aparece | O que fazer |
|---|---|
| "O Node.js não foi encontrado" depois de instalar | Feche todas as janelas do Prompt e do Veludo e abra de novo. Se continuar, reinicie o computador |
| "A porta 3000 está em uso por outro programa" | Feche o outro programa ou [mude a porta](#mudar-a-porta) |
| "O cloudflared não foi encontrado" | [Instale o cloudflared](#instalar-o-cloudflared-à-mão) e abra o `iniciar-online.bat` de novo |
| "Não foi possível falar com a Cloudflare" | Confira a internet. Redes de empresa, escola ou hotel podem bloquear túneis: tente outra rede ou o celular como roteador |
| "Excesso de túneis criados em pouco tempo" | Espere alguns minutos antes de tentar de novo |
| O link não abre para o amigo | Confira se é o endereço de hoje. Se acabou de ser criado, espere um minuto. Teste no celular, fora do Wi-Fi |
| "Conexão perdida" na tela de todos | O computador do servidor dormiu, desligou ou ficou sem internet |
| "A sala está aberta em outro lugar" | A mesma pessoa abriu o jogo em duas abas. Escolha **Continuar aqui** em uma delas |
| O Windows pergunta sobre o firewall | Permita em redes privadas se quiser jogar com quem está no mesmo Wi-Fi. Pela internet, não faz falta |
| `EPERM` ou `EBUSY` no `instalar.bat` | Abra o `encerrar.bat`, feche programas que usem a pasta e tente de novo |
| "Faltam arquivos do servidor" | Abra o `instalar.bat` |

## Atualizar

- **Jogo**: encerre, extraia a versão nova por cima da pasta atual e abra o `instalar.bat`. Seu `.env` e a pasta `database` são mantidos.
- **Node.js**: instale a versão LTS nova por cima.
- **cloudflared**: `winget upgrade --id Cloudflare.cloudflared`, ou troque o `cloudflared.exe` da pasta.

O progresso do modo Solo fica no navegador, separado para cada endereço. Para levá-lo de um lugar a outro, use **Configurações, Criar cópia** e **Restaurar cópia**.

## Solo sem servidor

O arquivo `dist/veludo-solo.html` é o modo Solo completo em um arquivo só. Abre com dois cliques, sem Node.js nem internet. O jogo original está intacto em `original/veludo-poker.html`.

## Para quem programa

Requer Node.js 22.13 ou mais novo. Em Linux e macOS, os mesmos comandos funcionam.

```bash
npm install
```

| Comando | O que faz |
|---|---|
| `npm start` | Só o servidor |
| `npm run local`, `npm run online`, `npm run encerrar` | O mesmo que os arquivos `.bat` |
| `npm run build` | Refaz `public/` e `dist/` a partir de `client/` e `shared/` |
| `npm test` | Testes do motor, da IA, do servidor e do multiplayer com conexões reais |
| `npm run check` | Confere os tipos |
| `npm run e2e` | Joga pela interface em navegadores de verdade. Precisa do Playwright com Chromium |
| `npm run bench -- levels6 800` | Põe os bots para jogar entre si e mede o resultado |
| `npm run pacote` | Gera o ZIP para distribuir |

A organização do código, o protocolo e as decisões de segurança estão em [docs/ARQUITETURA.md](docs/ARQUITETURA.md).
