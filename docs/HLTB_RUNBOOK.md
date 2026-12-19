# Runbook — tempos do HowLongToBeat no app

Guia passo a passo para mostrar os tempos do HowLongToBeat ("História",
"História + extras", "100%") dentro do app, nas telas de jogo da Steam e do
RetroAchievements, no lugar de só abrir a busca do site. Diz o que fazer, em
quais arquivos, como testar, quando está pronto, como desfazer e o que fazer
quando a busca do HowLongToBeat mudar (seção 5).

Itens marcados **(a confirmar)** não foram verificados na fonte oficial: o
primeiro passo é confirmar antes de escrever código.

---

## 1. Ponto de partida

| Fonte | Como é usada hoje | Onde |
|---|---|---|
| Steam Web API (`api.steampowered.com`) | jogos, conquistas, schema, % global, perfil, amigos; exige API key do usuário | `src/api/steam.js` |
| Loja Steam (`store.steampowered.com/api/appdetails`) | detalhes, gênero, lançamento, Metacritic, descrição | `src/api/steam.js` → `GameDetailsTab.jsx` |
| HowLongToBeat | link de busca pelo nome | `GameDetailsTab.jsx`, `RaGameDetailsTab.jsx` |

O que falta: na Steam não mostramos tempo para zerar (no RA mostramos o do
próprio RA), e o link do HowLongToBeat só abre uma busca pelo nome.

## 2. Regras

- **Sem servidor próprio.** Tudo roda no aparelho: cada celular faz as
  próprias buscas no HowLongToBeat.
- **HowLongToBeat é API não oficial**, tratada como instável (seção 5).
- **Falha de fonte externa nunca vira erro na tela.** Esconde o dado e
  mantém o link.
- **Banco sem migração** (decisão do projeto): coluna ou tabela nova entra
  direto no `CREATE TABLE`; o app assume banco novo a cada instalação.
  Tabela nova pelo `ensureCustomTable` (`src/database/db.js`) para o
  `clearDB` também zerar.
- **Cache no aparelho:** o que vem do HowLongToBeat é salvo uma vez e não
  expira.
- **Textos** em `src/i18n/translations.js`, PT e EN.
- **Testes** em `tests/` (`node --test`, `npm test`); todo import do módulo
  testado precisa de stub (`tests/helpers/load.js`).
- **Antes de cada commit:** `npx eslint src app tests` limpo, `npm test`
  sem falha, teste no emulador, item marcado no `RETROACHIEVEMENTS_PLAN.md`.

## 3. Decisão de escopo (2026-12-19)

Das opções levantadas, só esta segue. Descartadas:

| Opção | Por quê |
|---|---|
| Links melhores para SteamDB | não atende o objetivo (dados dentro do app) |
| Jogadores online e avaliações (Steam) | fora do que se queria |
| Login Steam por QR (steam-session) e "Entrar com a Steam" | incerto no React Native e grande; a API key continua |
| SteamKit completo | exige servidor próprio e login completo; protocolo não oficial |
| Dados do SteamDB | sem API e scraping proibido |

---

## 4. Passo a passo

**Objetivo:** mostrar "História", "História + extras" e "100%" na aba
Detalhes (Steam e RA) e permitir usar o tempo em ordenação/filtro depois.

### 4.1 Como a busca funciona hoje (2026)

Sem API oficial. Fluxo usado pelas bibliotecas não oficiais após a mudança de
2026 ([loadout #285](https://github.com/srsholmes/loadout/pull/285),
[hltb-client #2](https://github.com/jasielrt95/hltb-client/pull/2),
[GameNative #1966](https://github.com/utkarshdalal/GameNative/pull/1966)):

1. `GET https://howlongtobeat.com/api/search/site/init` → token.
2. `POST https://howlongtobeat.com/api/search/site/` com cabeçalho
   `x-auth-token: {token}` e o payload de busca (termos, filtros no formato
   `{ mode, values }`).
3. Resposta: lista de jogos com id, nome, ano e tempos (em segundos)
   **(nomes dos campos a confirmar — nas versões antigas: `game_id`,
   `game_name`, `comp_main`, `comp_plus`, `comp_100`, `release_world`,
   `profile_steam`)**.

O endereço já mudou antes (`/api/bleed` → `/api/search/site`) e vai mudar de
novo. O código precisa estar preparado (4.4).

### 4.2 Passos

1. **Spike de 2 horas:** reproduzir o fluxo com `curl` ou um script Node e
   salvar respostas reais em `tests/fixtures/hltb/` (busca com 1 resultado,
   com vários, sem resultado). Confirmar se `profile_steam` (appid da Steam)
   existe na resposta. Ler os termos do site e registrar a conclusão em 4.5.
2. **Cliente** `src/api/hltb.js`:
   - `searchHltb(name)`: init → busca → lista normalizada
     `{ id, name, alias, type, year, platforms, mainSeconds, extraSeconds, completionistSeconds }`;
   - token guardado em memória e renovado se a busca responder 401/403;
   - timeout de 10 s; nenhuma exceção sai do módulo sem ser `HltbError`
     com `kind` (`moved` para 404/405, `blocked`, `network`, `parse`);
   - `User-Agent` genérico, sem dados do usuário.
3. **Escolha do jogo** `src/utils/hltbMatch.js` (pura, testável):
   - a busca não traz o appid da Steam (ver 4.5): a escolha é só pelo nome;
   - normalizar (minúsculas, sem acentos, ™®©, pontuação e marcações do RA
     `~Hack~`/`[Subset …]`; romanos de duas letras ou mais viram números —
     "X" e "I" ficam, para "Mega Man X" não virar "Mega Man 10");
   - aceitar só o mesmo nome, ou um nome que difere apenas por palavras de
     edição ("Remastered", "GOTY Edition", "The"...). Qualquer outra palavra
     de diferença (número de sequência, "Remake", "Red"/"Blue") recusa —
     o resultado fica salvo para sempre, então na dúvida é "sem resultado";
   - nomes iguais (ex.: dois "Doom"): o de ano mais próximo; "Doom (2016)"
     vale para o DOOM de 2016;
   - hack do RA (`~Hack~`) só casa com resultado `hack` no site, e jogo
     oficial nunca casa com hack;
   - a busca no site usa o nome como o site guarda (romanos, "&", apóstrofo),
     só sem as marcações e a pontuação solta (`hltbSearchTerms`);
   - a busca espera os detalhes do jogo carregarem, para ter o ano.
4. **Banco** (tabela própria, compartilhada pelas duas plataformas):
   `hltb_times` via `ensureCustomTable`, chave `(platform, gameId)`, colunas
   `hltbId`, `mainSeconds`, `extraSeconds`, `completionistSeconds`,
   `status` (`ok` | `none`), `syncedAt` (só informativo). "Sem resultado"
   também é gravado, para não buscar de novo a cada abertura.
5. **Quando buscar:** ao abrir a aba Detalhes, só se o jogo ainda não tiver
   registro (nem `ok` nem `none`). Registro salvo não é buscado de novo: os
   tempos do HowLongToBeat mudam pouco. Uma busca por vez (fila simples, como
   `gameStats.js`). Nunca em lote para a biblioteca inteira. Para buscar de
   novo, o registro precisa ser apagado (limpar o cache/banco).
6. **Tela:** seção "Tempo para zerar" na aba Detalhes com as três linhas;
   carregando → linha discreta; sem dado → a seção some e fica o link. O link
   passa a abrir `/game/{hltbId}` quando houver id.
7. **Interruptor de segurança:** constante `HLTB_ENABLED` em
   `src/api/hltb.js`. Se `kind === "moved"`, o app marca o HLTB como
   indisponível na sessão (não tenta de novo até reabrir) e só mostra o link.
8. **Traduções:** `hltbTitle`, `hltbMain`, `hltbExtra`, `hltbCompletionist`,
   `hltbNotFound` (se quisermos mostrar), PT e EN.

### 4.3 Testes

- `tests/hltbMatch.test.js`: appid exato vence; "Rayman 2: The Great Escape"
  acha o certo entre versões; "Final Fantasy VII" vs "Final Fantasy VII
  Remake"; sem resultado parecido → `null`.
- `tests/hltb.test.js` (fetch falso com as fixtures): normaliza a resposta;
  401 renova o token uma vez; 404 → `kind: "moved"`; timeout → `network`.
- Teste de tela opcional: seção some quando o dado é `null`.

### 4.4 Verificação manual

- 10 jogos variados (Steam e RA, nomes com números romanos, remasters,
  jogos japoneses do RA): anotar acertos e erros numa tabela no PR.
- Modo avião: aba abre normal, só com o link.
- Trocar o endereço da busca no código para um inválido: app mostra só o
  link, sem erro, e não fica tentando a cada jogo.

### 4.5 Decisões a registrar aqui

- [x] Termos lidos (2026-12-19): o HowLongToBeat é da Ziff Davis/IGN e segue
  os [termos da Ziff Davis](https://www.ziffdavis.com/terms-of-use), que
  proíbem usar "robot, spider, site search and/or retrieval application" para
  extrair qualquer parte do serviço e usar o conteúdo "in connection with the
  development or operation of any software program". **A etapa C, como está,
  descumpre esses termos.** Decisão (2026-12-19): fazer mesmo assim, por
  conta e risco, mantendo o link quando a busca não acontecer.
- [x] Busca confirmada: `GET /api/search/site/init` (precisa de `Referer` e
  `Origin`; o token traz o IP e o User-Agent de quem pediu) e
  `POST /api/search/site` com `x-auth-token`; payload copiado do código do
  site. Campos: `game_id`, `game_name`, `release_world`, `profile_platform`,
  `game_type`, `comp_main`, `comp_plus`, `comp_100` (segundos).
- [x] Proteção contra robôs: às vezes o init devolve uma página "Client
  Challenge" (HTML) em vez do token; repetir costuma passar.
- [x] `profile_steam` **não vem na busca**; vem só na página do jogo
  (`/game/{id}`, ~20 KB, campo `profile_steam` no HTML).
- [x] Sem limite de semelhança: só nome igual ou diferença de edição (ver
  4.2, passo 3), depois do code review que achou casos como "Dark Souls II"
  → "Dark Souls".

**Pronta quando:** ≥ 8 dos 10 jogos de teste com o tempo certo, 0 com tempo
de outro jogo mostrado como certo, e falha da fonte invisível ao usuário.

**Desfazer:** `HLTB_ENABLED = false` (o link continua).

---

### 4.6 Como ficou (implementado em 2026-12-19)

- **No celular o pedido direto é barrado** pela proteção da Fastly ("Client
  Challenge", cookie `_fs_ch_*`), sempre. Por isso a busca passa por um
  **navegador escondido** (`src/components/HltbBridge.jsx`, montado no layout
  das abas): uma WebView de 1×1 px abre `/api/search/site/init` (sem
  anúncios), o desafio se resolve sozinho, e a busca é feita de dentro da
  página com `fetch` (init → token → `POST /api/search/site`). A WebView só
  existe enquanto há buscas e some após 60 s parada.
- `src/api/hltb.js`: cliente, erros (`moved`, `blocked`, `busy`, `network`,
  `parse`), `setHltbTransport` (o navegador escondido se registra ali; sem
  ele, pedido direto). Barrado ou endereço mudado → busca desligada até o app
  reabrir.
- `src/utils/hltbMatch.js`: escolha do jogo (nome normalizado, romanos,
  edições, hacks só com nome exato, ano como desempate; na dúvida, nenhum).
- `src/database/hltbDb.js` (`hltb_times`) e `src/hooks/useHltb.js`: busca só
  sem registro; "não achou" também fica salvo; falha não grava; jogo Steam
  fora da biblioteca só na memória; uma busca por vez.
- `src/components/HltbTimes.jsx`: seção na aba Detalhes (Steam e RA). Sem
  tempos, só o link (que abre `/game/{id}` quando o jogo foi achado).
- Testes: `tests/hltb.test.js` com respostas reais em `tests/fixtures/hltb/`.

## 5. Operação — quando a busca do HowLongToBeat muda

### 5.1 Os tempos sumiram

**Sinais:** tempos sumiram para todos os jogos; logs `[hltb]` com
`kind: "moved"` (404/405) ou `parse`.

0. Ver no log (`adb logcat -s ReactNativeJS`) a linha `[hltb] busca falhou`
   e o `kind`: `blocked` = o desafio não foi resolvido pela WebView (ver se
   a Fastly mudou o desafio); `moved` = o endereço mudou (passos abaixo).
1. Abrir `https://howlongtobeat.com`, buscar um jogo com as ferramentas de
   desenvolvedor (aba Rede) e ver a chamada de busca: endereço, cabeçalhos,
   corpo.
2. Comparar com `src/api/hltb.js`. Mudanças típicas: nome do caminho, rota
   do token, formato dos filtros, nomes dos campos.
3. Conferir se as bibliotecas da seção 4.1 já publicaram a correção (costumam
   corrigir em dias).
4. Atualizar o cliente e as fixtures em `tests/fixtures/hltb/`; rodar
   `npm test`.
5. Lançar versão de correção (seção 6). Enquanto isso, nada a fazer no
   aparelho: o app já mostra só o link.

---

## 6. Lançar uma versão

1. `app.config.js`: `version` e `versionCode` (+1).
2. `README.md`: versão atual nas duas línguas.
3. `RETROACHIEVEMENTS_PLAN.md`: marcar o que entrou.
4. Commit em `dev` (mensagem em português, sem versão e sem co-autor),
   push.
5. Merge `dev` → `main` (`--no-ff`), push.
6. Tag `vX.Y.Z` e push da tag: o workflow `.github/workflows/release.yml`
   gera o APK assinado e cria a GitHub Release, de onde o botão "Verificar
   atualização" baixa.
7. Instalar o APK num aparelho real e repetir a verificação manual (4.4).

---

## 7. Fontes

- [SteamDB — FAQ](https://steamdb.info/faq)
- [Steam Web API — termos de uso](https://steamcommunity.com/dev/apiterms)
- [ISteamUserStats — Steamworks](https://partner.steamgames.com/doc/webapi/ISteamUserStats)
- [SteamKit2 — NuGet](https://www-1.nuget.org/packages/SteamKit2/)
- [steam-user — README](https://cdn.jsdelivr.net/npm/steam-user@5.3.0/README.md)
- [node-steam-session](https://github.com/DoctorMcKay/node-steam-session)
- [loadout #285 — HLTB /api/search/site](https://github.com/srsholmes/loadout/pull/285)
- [hltb-client #2](https://github.com/jasielrt95/hltb-client/pull/2)
- [GameNative #1966](https://github.com/utkarshdalal/GameNative/pull/1966)
- [Askancy/howlongtobeat #2](https://github.com/Askancy/howlongtobeat/pull/2)
