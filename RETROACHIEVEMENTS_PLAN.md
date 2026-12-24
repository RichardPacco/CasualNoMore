# Integração com o RetroAchievements: plano de implementação

> Branch: `integracao-RA` (criada a partir de `UI-rework`)
> Objetivo: um app que trata **Steam** e **RetroAchievements (RA)** como plataformas iguais. O usuário pode conectar uma das duas ou as duas, ver a biblioteca unificada, as conquistas, o perfil e os amigos de cada uma.

Este documento serve de consulta durante a implementação. Ele está dividido em:

1. [Como a API do RA funciona](#1-como-a-api-do-ra-funciona)
2. [Diferenças entre Steam e RA que afetam o app](#2-diferenças-entre-steam-e-ra-que-afetam-o-app)
3. [Arquitetura alvo](#3-arquitetura-alvo)
4. [Modelo de dados](#4-modelo-de-dados)
5. [Etapas de implementação](#5-etapas-de-implementação) (0 a 7)
6. [Textos novos (i18n)](#6-textos-novos-i18n)
7. [Riscos e cuidados](#7-riscos-e-cuidados)
8. [Decisões em aberto](#8-decisões-em-aberto)
9. [Referências](#9-referências)

---

## 1. Como a API do RA funciona

### 1.1 Autenticação

- Não tem OAuth. Cada usuário tem uma **Web API Key** pessoal em <https://retroachievements.org/settings>, na seção "Keys".
- A key vai no parâmetro `y` de toda requisição.
- O usuário consultado vai no parâmetro `u`, que aceita o **nome de usuário ou o ULID**.
- O nome de usuário pode mudar, então a recomendação oficial é buscar o perfil uma vez pelo nome, guardar o `ULID` e usar o ULID dali em diante.
- A key deve ser tratada como senha. Vamos guardá-la no SecureStore, como já é feito com a key da Steam.
- Com a key de um usuário dá para consultar **outros usuários** (perfil, biblioteca, progresso). É isso que permite a parte de amigos e de jogos em comum.

### 1.2 URLs

| O quê | URL |
|---|---|
| Base da API | `https://retroachievements.org/API/API_<Nome>.php?y=<key>&...` |
| Imagens de jogo (`ImageIcon`, `ImageBoxArt`, `ImageTitle`, `ImageIngame`) e avatar (`UserPic`) | `https://media.retroachievements.org` + caminho retornado (ex.: `/Images/074560.png`, `/UserPic/Nome.png`) |
| Conquista desbloqueada | `https://media.retroachievements.org/Badge/<BadgeName>.png` |
| Conquista bloqueada (cinza) | `https://media.retroachievements.org/Badge/<BadgeName>_lock.png` |
| Página do jogo no site | `https://retroachievements.org/game/<GameID>` |
| Página da conquista | `https://retroachievements.org/achievement/<ID>` |
| Página do usuário | `https://retroachievements.org/user/<User>` |
| Fórum do jogo | `https://retroachievements.org/viewtopic.php?t=<ForumTopicID>` |

### 1.3 Formato das respostas

- As chamadas HTTP diretas devolvem chaves em **PascalCase** (`GameID`, `NumAwarded`...). Os exemplos em camelCase da documentação são das bibliotecas oficiais (Node/Kotlin), que **não** vamos usar: o `fetch` puro é suficiente e evita uma dependência.
- Algumas listas vêm como **objeto indexado por ID** e não como array (ex.: `Achievements` em `GetGameInfoAndUserProgress`). É preciso converter com `Object.values()`.
- Números às vezes vêm como string (`"1"`). Converter com `Number()` no adaptador.
- As datas vêm como string. Algumas usam ISO com fuso (`2023-10-27T02:52:34+00:00`) e outras usam `YYYY-MM-DD HH:MM:SS` sem fuso (UTC). Criar um helper `parseRaDate()` que trata os dois formatos.

### 1.4 Limite de requisições

- A documentação **não publica um limite**. Para não arriscar bloqueio:
  - no máximo **3 requisições simultâneas** para o RA (fila própria, separada da fila da Steam)
  - em erro **429**, esperar e tentar de novo com backoff (1 s, 2 s, 4 s; no máximo 3 tentativas)
  - cache no banco e nada de buscar de novo o que já está salvo e atualizado
- O **turbo** continua valendo só para a Steam.

### 1.5 Endpoints que vamos usar

| Endpoint | Parâmetros | Para quê | Campos que interessam |
|---|---|---|---|
| `API_GetUserProfile` | `u` | Validar o login, pegar o ULID, avatar e pontos | `User`, `ULID`, `UserPic`, `MemberSince`, `RichPresenceMsg`, `LastGameID`, `TotalPoints`, `TotalSoftcorePoints`, `TotalTruePoints`, `Motto`, `Untracked` |
| `API_GetUserCompletionProgress` | `u`, `c` (máx. 500), `o` | **Biblioteca inteira** com progresso, paginada | `Count`, `Total`, `Results[]` com `GameID`, `Title`, `ImageIcon`, `ConsoleID`, `ConsoleName`, `MaxPossible`, `NumAwarded`, `NumAwardedHardcore`, `MostRecentAwardedDate`, `HighestAwardKind`, `HighestAwardDate` |
| `API_GetGameInfoAndUserProgress` | `u`, `g`, `a=1` | Tela do jogo: detalhes e conquistas do usuário | Ver 1.6 |
| `API_GetUserRecentlyPlayedGames` | `u`, `c` (máx. 50), `o` | Seção "Jogados recentemente" | `GameID`, `Title`, `ConsoleName`, `ImageIcon`, `ImageTitle`, `ImageIngame`, `ImageBoxArt`, `LastPlayed`, `NumPossibleAchievements`, `NumAchieved`, `NumAchievedHardcore`, `PossibleScore`, `ScoreAchieved`, `ScoreAchievedHardcore` |
| `API_GetUserSummary` | `u`, `g=0`, `a=0` | Rank e status no perfil (a documentação avisa que é **lento**: chamar só no perfil e com `g=0&a=0`) | `Rank`, `TotalRanked`, `Status`, `RichPresenceMsg`, `LastGame` |
| `API_GetUserAwards` | `u` | Medalhas no perfil | `TotalAwardsCount`, `MasteryAwardsCount`, `CompletionAwardsCount`, `BeatenHardcoreAwardsCount`, `BeatenSoftcoreAwardsCount`, `VisibleUserAwards[]` |
| `API_GetUsersIFollow` | `c` (máx. 500), `o` | Amigos: quem eu sigo (sempre da conta dona da key) | `Results[]` com `User`, `ULID`, `Points`, `PointsSoftcore`, `IsFollowingMe` |
| `API_GetUsersFollowingMe` | `c` (máx. 500), `o` | Amigos: quem me segue | `Results[]` com `User`, `ULID`, `Points`, `PointsSoftcore`, `AmIFollowing` |
| `API_GetConsoleIDs` | `a=1`, `g=1` | Nomes e ícones dos consoles para o filtro | `ID`, `Name`, `IconURL`, `Active`, `IsGameSystem` |

### 1.6 `GetGameInfoAndUserProgress` em detalhe

**Jogo:** `ID`, `Title`, `ConsoleID`, `ConsoleName`, `ForumTopicID`, `ImageIcon`, `ImageTitle`, `ImageIngame`, `ImageBoxArt`, `Publisher`, `Developer`, `Genre`, `Released`, `ReleasedAtGranularity`, `GuideURL`, `ParentGameID`, `NumDistinctPlayers`, `NumDistinctPlayersCasual`, `NumDistinctPlayersHardcore`, `NumAchievements`.

**Progresso do usuário:** `NumAwardedToUser`, `NumAwardedToUserHardcore`, `UserCompletion`, `UserCompletionHardcore`, `UserTotalPlaytime`, `HighestAwardKind`, `HighestAwardDate`.

**`Achievements`** é um **objeto indexado por ID**. Cada item tem:
`ID`, `Title`, `Description`, `Points`, `TrueRatio`, `BadgeName`, `DisplayOrder`, `type`, `NumAwarded`, `NumAwardedHardcore`, `Author`, `DateCreated`, `DateModified` e, **se o usuário desbloqueou**, `DateEarned` e/ou `DateEarnedHardcore`.

- `type` pode ser `progression`, `win_condition`, `missable` ou `null`.
- `HighestAwardKind` pode ser `mastered`, `completed`, `beaten-hardcore`, `beaten-softcore` ou `null`.
  - **mastered** = 100% em hardcore
  - **completed** = 100% em softcore
  - **beaten** = cumpriu as conquistas de progressão e vitória ("zerou")

---

## 2. Diferenças entre Steam e RA que afetam o app

| Assunto | Steam (hoje) | RetroAchievements | Consequência |
|---|---|---|---|
| Identidade | `steamId` (número de 64 bits) | `ULID` (string estável) + `User` (pode mudar) | As contas passam a ter `platform` + `id` |
| Sincronizar a biblioteca | `GetOwnedGames` + **1 a 3 chamadas por jogo** (schema, conquistas, %) | **1 a 3 chamadas no total** (`GetUserCompletionProgress` paginado) | O RA sincroniza rápido, sem fila por jogo e sem turbo |
| Conquistas por jogo | Buscadas no sync | Buscadas **ao abrir o jogo** (`GetGameInfoAndUserProgress`) | Cache `achievements` + `achievementsStatus` na tabela do RA, preenchido sob demanda |
| Tempo de jogo | `playtime_forever`, `playtime_2weeks` | Não vem na lista; só `UserTotalPlaytime` por jogo | No RA, o card mostra o console no lugar do tempo. A ordenação "Tempo jogado" não se aplica |
| Imagem do jogo | Capsule 231×87 e header 460×215 | Ícone **quadrado 96×96**; box art de tamanho variável; title/ingame são screenshots ~4:3 | O `GameCard` precisa de um modo de imagem quadrada |
| Ícone de conquista | Ícone colorido e `icongray` | `Badge/<BadgeName>.png` e `_lock.png` | Mesma lógica: escolher pelo `achieved` |
| Raridade | `GetGlobalAchievementPercentagesForApp` | `NumAwarded / NumDistinctPlayers` | Calcular no adaptador e gravar em `globalPercent` |
| Modos | Um só | **Hardcore** e **softcore** | Só hardcore conta no progresso (decisão D2) |
| Pontos | Não tem | `Points` e `TrueRatio` (pontos ponderados pela raridade) | Mostrar na conquista, no jogo e no perfil |
| Tipos de conquista | Não tem | progression / win_condition / missable | Etiquetas e filtro "Perdíveis" |
| Medalha do card | 100% = medalha | mastered / completed / beaten | Medalhas diferentes por nível |
| Idioma | Conquistas traduzidas (parâmetro `l`) | Só em inglês | No RA, ignorar `lang`/`detailsLang`. Não buscar de novo ao trocar o idioma |
| Descrição do jogo | HTML da loja | Não tem | Na aba Detalhes do RA, só blocos de informação e links |
| Amigos | Lista de amigos (mútua) | Seguindo / seguidores (não mútua) | Segmento "Seguindo / Seguidores" |
| Itens que não são jogos | — | Hubs, Events, `~Hack~`, `~Homebrew~`, `[Subset - ...]` | Filtros para esconder hacks e subsets; ignorar o console Events/Hubs |

---

## 3. Arquitetura alvo

### 3.1 Estrutura de pastas (novos itens marcados com ★)

```
src/
  api/
    steam.js
    retroachievements.js        ★ cliente HTTP do RA (fila, retry, helpers de mídia)
  config/
    apiKeyStore.js              (passa a receber a plataforma)
  context/
    AuthContext.jsx             (contas multi-plataforma)
    SettingsContext.jsx         ★ preferências (esconder hacks/subsets)
  database/
    db.js                       (Steam, continua igual, e genericiza o pin)
    raDb.js                     ★ tabela ra_games_<ulid> e ra_friends_<ulid>
  platforms/                    ★ camada de plataforma
    index.js                    ★ PLATFORMS = { steam, ra }, getPlatform(id)
    steam/
      adapter.js                ★ jogo Steam → LibraryGame; conquistas → formato comum
      useSteamLibrary.js        ★ lógica de sync que hoje está dentro do GameList
    ra/
      adapter.js                ★ jogo RA → LibraryGame; conquistas RA → formato comum
      useRaLibrary.js           ★ sync paginado do RA
      consoles.js               ★ cache dos consoles (GetConsoleIDs)
  hooks/
    useAchievements.js          (escolhe a fonte pela plataforma)
    useLibrary.js               ★ junta as bibliotecas das contas conectadas
  components/
    GameCard.jsx                (recebe LibraryGame)
    PlatformBadge.jsx           ★ selo "Steam"/"RA" no card
    AwardMedal.jsx              ★ medalha por nível (mastered/completed/beaten/100%)
    AchievementTypeTag.jsx      ★ etiqueta Progressão/Vitória/Perdível
    PlatformPicker.jsx          ★ escolha de plataforma (login e "conectar outra")
  utils/
    raDate.js                   ★ parseRaDate
```

### 3.2 Fluxo dos dados

```
                ┌──────────── AuthContext.accounts ────────────┐
                │  steam: { steamId } | null                   │
                │  ra:    { user, ulid, userPic } | null       │
                └───────────────┬───────────────┬──────────────┘
                                │               │
                     useSteamLibrary      useRaLibrary
                    (fila por jogo,      (1–3 páginas de
                     turbo, db.js)        completion, raDb.js)
                                │               │
                     steam/adapter.js     ra/adapter.js
                                └──────┬────────┘
                                       ▼
                          useLibrary → LibraryGame[]
                                       ▼
          GameList (chips de plataforma, filtros, ordenação) → GameCard
                                       ▼
                navigate("GameScreen", { platform, id })
                                       ▼
          GameScreen → useAchievements(platform, id) → adaptador → abas
```

**Regra principal:** as telas não sabem de onde vem o dado. Elas só usam `LibraryGame` e `Achievement` (seção 4). Tudo o que é específico da plataforma fica no adaptador ou no hook da plataforma. Quando uma tela realmente precisa de algo só do RA (pontos, tipo da conquista), o campo é **opcional** no formato comum e a tela mostra se ele existir.

---

## 4. Modelo de dados

### 4.1 Contas (`AuthContext`)

```js
// AsyncStorage "@accounts"
{
  steam: { steamId: "7656119...", name: "Fulano", avatar: "https://..." } | null,
  ra:    { user: "Fulano", ulid: "01H...", userPic: "/UserPic/Fulano.png" } | null,
}
```

- `"@steam_id"` vira `accounts.steam.steamId`. Sem migração: instalação limpa.
- `@saved_accounts` (contas recentes no login) passa a guardar `{ platform, id, name, avatar }`.
- API do contexto:
  - `accounts`, `loading`
  - `connect(platform, account)`, `disconnect(platform)`
  - `hasAnyAccount`
  - compatibilidade: `steamId` continua exposto como `accounts.steam?.steamId` para mexer menos nas telas da Steam

### 4.2 Keys (`apiKeyStore`)

| Plataforma | Chave no SecureStore |
|---|---|
| Steam | `steam_api_key` (como hoje) |
| RA | `ra_api_key` |

Funções: `getApiKey(platform)`, `loadApiKeys()`, `saveApiKey(platform, key)` e `deleteApiKey(platform)`.

### 4.3 Tabela `ra_games_<ulid>`

O `ulid` só tem letras e números, então pode entrar no nome da tabela, como já fazemos com o steamId.

| Coluna | Tipo | Origem |
|---|---|---|
| `gameId` | INTEGER PK | `GameID` |
| `title` | TEXT | `Title` |
| `consoleId` | INTEGER | `ConsoleID` |
| `consoleName` | TEXT | `ConsoleName` |
| `imageIcon` | TEXT | `ImageIcon` (caminho relativo) |
| `imageTitle` | TEXT | de `GameInfo` / `RecentlyPlayed` |
| `imageIngame` | TEXT | idem |
| `imageBoxArt` | TEXT | idem |
| `maxPossible` | INTEGER | `MaxPossible` |
| `numAwarded` | INTEGER | `NumAwarded` (softcore + hardcore) |
| `numAwardedHardcore` | INTEGER | `NumAwardedHardcore` |
| `highestAwardKind` | TEXT | `HighestAwardKind` |
| `highestAwardDate` | TEXT | `HighestAwardDate` |
| `mostRecentAwardedDate` | TEXT | `MostRecentAwardedDate` |
| `lastPlayed` | TEXT | `RecentlyPlayed.LastPlayed` (quando disponível) |
| `achievements` | TEXT (JSON) | `Achievement[]` já convertidas |
| `achievementsStatus` | TEXT | `pending` / `done` / `error` |
| `achievementsSyncedAt` | INTEGER | timestamp. Usado para saber quando buscar de novo |
| `details` | TEXT (JSON) | publisher, developer, genre, released, guideUrl, forumTopicId, players... |
| `pinned` | INTEGER DEFAULT 0 | local |

> A biblioteca do RA tem **só jogos que o usuário já abriu com o emulador**. Não existe uma "biblioteca comprada" como na Steam.

E `ra_friends_<ulid>`: `ulid` PK, `user`, `profile` (JSON), `games` (JSON da completion progress dele), `relation` (`following` / `follower` / `mutual`).

### 4.4 Formato comum de jogo: `LibraryGame`

O adaptador de cada plataforma produz este objeto. É o único formato que `GameList` e `GameCard` conhecem.

```js
{
  key: "steam:440" | "ra:14402",   // único entre plataformas; usado como keyExtractor
  platform: "steam" | "ra",
  id: 440,                          // appid ou GameID
  name: "Team Fortress 2",
  image: { uri, shape: "capsule" | "square" },  // card/compact
  gridImage: { uri, shape: "header" | "square" },
  subtitle: "120 h jogadas" | "Mega Drive / Genesis",
  unlocked: 18, total: 28, percent: 64.3,
  award: null | "complete" | "mastered" | "completed" | "beaten",
  pinned: true,
  sortKeys: {
    recent: 1698374400000,          // Steam: rtime_last_played / RA: lastPlayed ou mostRecentAwardedDate
    playtime: 7200 | null,          // RA: null (não ordena por tempo)
    name: "team fortress 2",
  },
  console: { id: 1, name: "Mega Drive / Genesis" } | null,
  flags: { hack: false, subset: false, homebrew: false },
  status: "pending" | "done" | "error",
}
```

- **Steam:** `award` = `"complete"` quando 100%.
- **RA:** `award` vem de `highestAwardKind` (só `mastered` e `beaten-hardcore` ganham medalha). `unlocked` = `numAwardedHardcore` (só hardcore conta, decisão D2).

### 4.5 Formato comum de conquista: `Achievement`

Mantém os campos de hoje, que já são usados por `AchievementsTab`, `AchievementSheet` e `rarity.js`, e adiciona campos opcionais.

| Campo | Steam | RA |
|---|---|---|
| `apiname` | `name` | `String(ID)` |
| `name` | `displayName` | `Title` |
| `description` | `description` | `Description` |
| `icon` | ícone ou `icongray` | `Badge/<BadgeName>.png` ou `_lock.png` |
| `achieved` | `achieved === 1` | `!!DateEarnedHardcore` (só hardcore conta, decisão D2) |
| `unlocktime` | segundos | `parseRaDate(DateEarnedHardcore \|\| DateEarned) / 1000` |
| `globalPercent` | da API | `NumAwarded / NumDistinctPlayers * 100` (no modo hardcore: `NumAwardedHardcore / NumDistinctPlayersHardcore`) |
| `points` ★ | — | `Points` |
| `trueRatio` ★ | — | `TrueRatio` |
| `hardcore` ★ | — | `!!DateEarnedHardcore` |
| `type` ★ | — | `type` |
| `order` ★ | — | `DisplayOrder` |

> Só hardcore conta (decisão D2). A data de desbloqueio em softcore pode ser guardada só para exibir na ficha da conquista.

### 4.6 Preferências (`SettingsContext`, AsyncStorage `@settings`)

| Chave | Valores | Padrão sugerido |
|---|---|---|
| `hideHacks` | bool | `true` |
| `hideSubsets` | bool | `false` |
| `libraryPlatform` | `"all"` / `"steam"` / `"ra"` | `"all"` |

---

## 5. Etapas de implementação

Cada etapa termina com o app funcionando e vira um commit. A Steam **não pode quebrar** em nenhuma delas.

### ✅ Etapa 0 — Base multi-plataforma (refatoração sem mudança visual)

**Objetivo:** preparar a estrutura. Ao final, o app funciona exatamente igual, só com a Steam.

**Arquivos**

- `src/context/AuthContext.jsx`: `accounts`, `connect`, `disconnect`, `hasAnyAccount`. Continua expondo `steamId`.
- `src/config/apiKeyStore.js`: as funções passam a receber `platform`. Atualizar quem chama: `steam.js`, `login.jsx`, `index.jsx`, `Profile.jsx`, `ClearDbModal`, `RemoveAccountModal`.
- `app/index.jsx`: vai para as abas se `hasAnyAccount` e a key da plataforma conectada existir.
- `src/platforms/index.js` e `src/platforms/steam/adapter.js`: `toLibraryGame(row)`.
- `src/platforms/steam/useSteamLibrary.js`: **extrair** do `GameList.jsx` (hoje com ~1070 linhas) toda a lógica de sync: `loadGenRef`, `activeLoadRef`, turbo, `getStoreAssets`, `deleteGamesNotOwned`, "jogados recentemente". O hook devolve `{ games, syncState, refresh, turbo, toggleTurbo }`.
- `src/hooks/useLibrary.js`: por enquanto só repassa a lista da Steam convertida para `LibraryGame[]`.
- `src/components/GameCard.jsx`: recebe `LibraryGame` (`image`, `subtitle`, `award`). Remover as referências diretas a `appid`, `capsuleUrl` e `playtime`.
- `src/screens/GameList.jsx`: usa `useLibrary`. `keyExtractor` passa a ser `game.key`. Filtros e ordenação usam `sortKeys`.
- Navegação: `navigate("GameScreen", { platform, id })` em `GameList.jsx:336` e `GameCard.jsx:52`. `GameScreen.jsx:33` lê `{ platform, id }`.
- `togglePin`: chamar via plataforma (`platforms[platform].togglePin(account, id)`).

> **Feito** (commit `d750b76`). As contas salvas do login (`@saved_accounts`) ganharam o campo `platform` na etapa 1. As contas conectadas agora ficam em `@accounts` (o antigo `@steam_id` não é lido: instalação limpa).

**Pronto quando**
- [x] Login e logout da Steam funcionam como antes
- [x] Biblioteca, os três modos de exibição, filtros, ordenação, turbo e pin iguais a antes
- [x] Tela do jogo, conquistas e detalhes iguais
- [x] `npx expo lint` sem erros novos

### ✅ Etapa 1 — Cliente da API do RA e login

**Arquivos**

`src/api/retroachievements.js`:
- `raFetch(endpoint, params)`: monta a URL com `y`, passa por uma fila com no máximo 3 requisições, faz retry em 429/5xx e trata 401 com uma mensagem de key inválida.
- `raMedia(path)`, `raBadge(badgeName, locked)`.
- `getUserProfile(u)`, `getUserCompletionProgress(u)` (pagina até `Count < 500`), `getGameInfoAndUserProgress(u, g)`, `getUserRecentlyPlayedGames(u, c=50)`, `getUserSummary(u)`, `getUserAwards(u)`, `getUsersIFollow()`, `getUsersFollowingMe()`, `getConsoleIds()`.

`src/utils/raDate.js`: `parseRaDate(str)`.

`app/(auth)/login.jsx`:
- Primeira tela: escolha da plataforma com o componente novo `PlatformPicker`.
- Fluxo do RA em passos, no mesmo estilo do da Steam:
  1. explicar onde pegar a key, com um botão que abre `retroachievements.org/settings`
  2. campo de usuário e campo de key (com mostrar/ocultar)
  3. validar com `getUserProfile(user)`. Se der certo, guardar `ULID`, `User` e `UserPic` e chamar `connect("ra", ...)`
- Mostrar a mensagem de erro certa para usuário inexistente, key inválida (401) ou falta de rede.
- Contas recentes: listar as das duas plataformas, cada uma com o seu selo.

> **Feito.** O que mudou em relação ao planejado:
> - O card de passo virou `src/components/StepCard.jsx`, usado pelo login da Steam e pelo `RaLoginForm`.
> - As contas salvas são `{ platform, id, name, avatar }`, no máximo 3 por plataforma. O RA não mostra a grade de contas: o último usuário vem preenchido e o passo da key aparece concluído quando ela já está salva.
> - "Sair" desconecta todas as plataformas e **mantém as keys** (como a Steam já fazia). A key do RA é apagada pelo "Remover chave" no login ou ao limpar o cache.
> - Só com RA: a biblioteca mostra o aviso `raLibraryComingSoon`, Amigos mostra `friendsSteamOnly` e o Perfil mostra um card simples (`RaAccountCard`).
> - **Adiantado da etapa 4:** "Conectar Steam/RetroAchievements" e "Desconectar" (por plataforma) no Perfil. O login aceita `mode=add` (plataforma fixa, botão de voltar, volta ao Perfil ao conectar).

**Pronto quando**
- [x] Login só com RA funciona: entra nas abas, e as telas ainda sem suporte mostram o estado vazio sem erro
- [x] Key errada mostra um erro claro e não salva nada
- [x] Logout do RA desconecta `accounts.ra` (a key fica salva para o próximo login; ver nota acima)

### ✅ Etapa 2 — Biblioteca do RA

**Arquivos**

- `src/database/raDb.js`:
  - `ensureRaTable(ulid)`, `saveRaGamesBatch`, `getAllRaGames`, `getRaGame`
  - `updateRaGameAchievements`, `updateRaGameDetails`, `toggleRaPin`, `deleteRaGamesNotPresent`
  - Usar o mesmo `runInTransaction` do `db.js` (exportar a função) para respeitar a fila de transações.
- `src/platforms/ra/adapter.js`: `toLibraryGame(row, settings)`. Detecta hacks, homebrew e subsets pelo título (`~Hack~`, `~Homebrew~`, `[Subset`).
- `src/platforms/ra/useRaLibrary.js`:
  - abre com o cache do banco
  - sincroniza com `getUserCompletionProgress` (todas as páginas) e grava em lote
  - depois busca `getUserRecentlyPlayedGames(50)` para preencher `lastPlayed` e as imagens maiores
  - não tem turbo nem fila por jogo
- `src/platforms/ra/consoles.js`: busca `GetConsoleIDs` uma vez e guarda no AsyncStorage (os consoles mudam raramente).
- `src/hooks/useLibrary.js`: junta `steam` e `ra` conforme as contas conectadas. Também une o estado de sincronização (`syncing` se qualquer uma estiver sincronizando).
- `src/screens/GameList.jsx`:
  - chip de plataforma (Todas / Steam / RA), visível só com as duas contas conectadas
  - o card de sincronização mostra o progresso de cada plataforma; o botão Turbo aparece só se a Steam estiver sincronizando
  - "Jogados recentemente" mistura as duas plataformas pelo `sortKeys.recent`
- `src/components/FilterSortSheet.jsx`:
  - filtro de **Console** (multi-seleção), só com jogos do RA visíveis
  - opções "Esconder hacks" e "Esconder subsets"
  - a ordenação "Tempo jogado" fica desabilitada ou ignora jogos do RA (vão para o fim)
- `src/components/GameCard.jsx`:
  - `image.shape === "square"`: no modo **card**, o ícone quadrado fica no lugar do capsule (mesma altura, largura = altura); no modo **grade**, o ícone ocupa a área quadrada inteira; no modo **compacto**, nada muda
  - `PlatformBadge` no canto, só quando o filtro é "Todas"
  - `AwardMedal` no lugar do `completion_icon.png` (a Steam continua usando a medalha atual)
- `src/components/AwardMedal.jsx`:
  - Steam 100% → medalha atual
  - RA **mastered** → dourada
  - RA **completed** → prata
  - RA **beaten** → ícone de bandeira
  - (cores no `colors.js`)

> **Feito.** O que mudou em relação ao planejado:
> - **Biblioteca separada por plataforma (D1):** no lugar do chip "Todas / Steam / RA", um seletor Steam | RetroAchievements (`PlatformPicker`) no topo, só com as duas conectadas. Uma plataforma por vez; a escolha fica em `@library_platform`. As duas sincronizam em segundo plano. Sem `PlatformBadge` (não há lista misturada).
> - Cada plataforma diz o que a biblioteca oferece em `library` no seu módulo (`src/platforms/<id>/index.js`): filtros, ordenações, turbo e filtro de console. No RA não há "Jogados", "Nunca jogados" nem "Tempo jogado".
> - `raDb.js`: a sincronização grava com `INSERT ... ON CONFLICT DO UPDATE` só nas colunas de progresso (fixado, conquistas e detalhes nunca são apagados). Tabelas criadas por `ensureCustomTable` do `db.js`, então o `clearDB` também as zera. `updateRaGameAchievements`/`updateRaGameDetails` ficam para a etapa 3.
> - Sem `consoles.js`/`GetConsoleIDs`: o filtro de console usa os consoles que já vêm na biblioteca. Hubs (100) e Events (101) são ignorados na sincronização.
> - Filtro de console com seleção única (Todos + cada console, com contagem). "Esconder hacks" e "Esconder subsets" ficam no mesmo painel e valem na hora (são preferências, em `SettingsContext`).
> - `SettingsContext` (`@settings`) criado já nesta etapa: `hideHacks` (true) e `hideSubsets` (false) (D4). Chegou a ter um `raMode` (hardcore/softcore), removido com a decisão D2 (só hardcore).
> - Ícone quadrado (96x96) do RA nos três modos de exibição (box art só existe para os 50 jogos recentes).
> - Tela do jogo do RA: capa (`heroImages` da plataforma), nome, console e progresso; as abas entram na etapa 3.

**Pronto quando**
- [x] Conta só RA: a biblioteca carrega em poucos segundos, com ícones, console e progresso certos
- [x] Duas contas: o seletor troca entre as bibliotecas e a busca funciona em cada uma
- [x] Filtro por console e esconder hacks funcionam
- [x] Pin funciona para os jogos do RA e persiste
- [x] Puxar para atualizar sincroniza a plataforma ativa
- [x] Conferido com uma conta real (79 masteries, 100% hardcore): progresso e medalhas batem com o site no modo hardcore

### ✅ Etapa 3 — Tela do jogo do RA

**Arquivos**

- `src/hooks/useAchievements.js`: recebe `{ platform, id }`. No RA:
  - usa o cache se `achievementsStatus === "done"` e `achievementsSyncedAt` tem menos de X minutos
  - senão busca `getGameInfoAndUserProgress(ulid, id)`
  - converte com `ra/adapter.toAchievements(info)` e grava `achievements` + `details` + imagens
  - também atualiza `numAwarded`, `numAwardedHardcore` e `highestAwardKind` na linha do jogo, para a biblioteca refletir o resultado ao voltar
  - **não** buscar de novo ao trocar o idioma (o RA só tem inglês)
- `src/screens/GameScreen.jsx`:
  - topo: `ImageTitle` ou `ImageIngame` (screenshot) como fundo, com o `ImageIcon` sobreposto
  - subtítulo: console
  - no RA, mostrar **pontos ganhos / pontos totais** ao lado da porcentagem
- `src/screens/AchievementsTab.jsx`:
  - linha da conquista: pontos (ex.: "25 pts"), selo **HC** quando `hardcore`, `AchievementTypeTag` quando houver `type`
  - novo chip **"Perdíveis"** (só no RA e só se houver conquistas `missable`)
  - ordenações:
    - **Padrão** (`DisplayOrder`, que no RA é a ordem pensada pelo autor)
    - **Raridade**
    - **Pontos**
    - **Data de desbloqueio**
- `src/components/AchievementSheet.jsx`: mostrar pontos, TrueRatio, tipo e as datas de desbloqueio softcore e hardcore. Botão "Ver no RetroAchievements" (`/achievement/<ID>`). A busca no Google/ChatGPT continua igual.
- `src/screens/GameDetailsTab.jsx` passa a decidir o conteúdo pela plataforma:
  - **Steam:** como está hoje
  - **RA:**
    - botões: **Ver no RetroAchievements**; **Fórum** (se houver `ForumTopicID`); **Guia** (se houver `GuideURL`); HowLongToBeat (busca pelo nome, como na Steam)
    - blocos: Console, Lançamento, Gênero, Publisher, Developer, Jogadores (hardcore / total)
    - sem a seção "Sobre o jogo"
- `src/components/AchievementTypeTag.jsx`:
  - Progressão → azul, ícone `flag-outline`
  - Vitória → dourado, ícone `trophy-outline`
  - Perdível → vermelho, ícone `alert-circle-outline`

> **Feito.** O que mudou em relação ao planejado:
> - A busca fica num hook só, `src/platforms/ra/useRaGame.js`, chamado pela `GameScreen` e repassado às duas abas (uma chamada para Conquistas e Detalhes). Busca só na primeira vez que o jogo é aberto; depois usa o banco e só busca de novo com o botão de atualizar (manual). O `useAchievements` da Steam ficou intacto (recebe `null` em jogos do RA).
> - `raDb.saveRaGameInfo` grava conquistas, detalhes, imagens grandes e o progresso de uma vez (no lugar de `updateRaGameAchievements`/`updateRaGameDetails`).
> - Adaptador: `toAchievements(info)` e `toDetails(info)`. O tipo da conquista é lido de forma tolerante (`type`/`Type`, qualquer caixa).
> - Sem selo **HC**: só hardcore conta (D2). Conquista só em softcore aparece como "Só em softcore (não conta)".
> - Chip **"Perdíveis"** é um liga/desliga que combina com Todas/Desbloqueadas/Bloqueadas (ex.: perdíveis bloqueadas), logo depois de "Todas".
> - Aba Detalhes do RA em `src/screens/RaGameDetailsTab.jsx` (a da Steam continua em `GameDetailsTab.jsx`).

**Pronto quando**
- [x] Abrir um jogo do RA mostra as conquistas com os ícones certos (bloqueadas em cinza)
- [x] Raridade, pontos e tipos aparecem
- [x] Ao voltar para a biblioteca, o card mostra o progresso atualizado
- [x] A tela de jogo da Steam continua idêntica

### ✅ Etapa 4 — Perfil e conexão da segunda plataforma

**Arquivos**

- `src/screens/Profile.jsx`:
  - um card por conta conectada
  - card do RA:
    - avatar (`raMedia(UserPic)`), nome, motto, membro desde
    - **pontos hardcore**, **softcore** e **RetroPoints**
    - **rank** (`Rank / TotalRanked`, de `GetUserSummary`)
    - status / RichPresence
  - linha de medalhas (`GetUserAwards`): masters, completions, beaten (HC/SC)
  - botão **"Conectar Steam"** / **"Conectar RetroAchievements"** para a plataforma que falta, abrindo o fluxo de login da etapa 1 já na plataforma certa
  - "Remover conta" separado por plataforma
- Seção de **Configurações** no perfil: esconder hacks, esconder subsets (os mesmos do painel de filtros).
- `src/components/ClearDbModal.jsx`: apaga as tabelas das duas plataformas.
- `src/components/RemoveAccountModal.jsx`: recebe `platform`.
- `src/components/AboutModal.jsx`: crédito "Dados de conquistas retro: RetroAchievements.org".

> **Feito.** O que mudou em relação ao planejado:
> - Conectar/desconectar por plataforma já tinha sido feito na etapa 1.
> - O card do RA (`RaAccountCard`) busca ele mesmo `GetUserProfile`, `GetUserSummary` e `GetUserAwards` (com `Promise.allSettled`: um que falhe não esconde os outros) e mostra status, Pontos, **RetroPoints** (o site renomeou TruePoints; o campo da API continua `TotalTruePoints`), Rank e **só Masterizados** (sem contagem de zerados, a pedido).
> - Puxar o Perfil para atualizar liga sempre o indicador e espera a Steam e o card do RA (que avisa por `onLoaded`; no máximo 20 s). Antes, só com RA, o indicador ficava preso.
> - Ajustes "Esconder hacks/subsets" no Perfil (só com RA conectado), os mesmos do painel de filtros.
> - Crédito "Dados de conquistas retrô: RetroAchievements.org" no Sobre.

**Pronto quando**
- [x] Com uma conta, dá para conectar a outra sem sair (feito na etapa 1)
- [x] Remover uma plataforma mantém a outra funcionando (feito na etapa 1)
- [x] O perfil do RA mostra pontos, rank e medalhas

### ✅ Etapa 5 — Amigos do RA e jogos em comum

**Arquivos**

- `src/screens/Friends.jsx`:
  - segmento **Steam / RA** (só com as duas contas)
  - no RA, um segundo segmento: **Seguindo / Seguidores** (`GetUsersIFollow` / `GetUsersFollowingMe`), com selo "Mútuo" quando `IsFollowingMe` / `AmIFollowing`
  - linha: avatar (`/UserPic/<User>.png`), nome, pontos HC
  - o RA não tem status online na lista; o RichPresence aparece só ao abrir o perfil do amigo
- `src/database/raDb.js`: `ra_friends_<ulid>`.
- `src/screens/CommonGames.jsx`:
  - recebe `{ platform, friendId }` pela rota. Aproveitar para fazer o **E1** (hoje recebe o objeto inteiro do amigo)
  - no RA: `getUserCompletionProgress(friendUlid)` e interseção com a minha biblioteca por `GameID`
  - comparação lado a lado: meu % × % dele, nível de medalha dos dois
  - "Todos os jogos dele": a lista inteira dele

> **Feito.** O que mudou em relação ao planejado:
> - Amigos do RA numa tela própria, `src/screens/RaFriends.jsx`, aberta pela `Friends` (seletor Steam | RetroAchievements com as duas conectadas). Chips "Seguindo" e "Seguidores" no lugar de um segundo segmento; selo "Mútuo"; ordem por pontos. Sem RichPresence na lista.
> - Jogos do amigo do RA numa tela própria, `src/screens/RaCommonGames.jsx` (rota `RaCommonGames` com `friendUlid` e `friendUser`), em vez de adaptar a `CommonGames` da Steam. Progresso hardcore dos dois com barra e medalha; jogos do amigo mais recentes primeiro; hacks/subsets seguem as preferências.
> - `ra_friends_<ulid>` em `raDb.js`: `ulid`, `user`, `points`, `following`, `follower`, `games` (JSON da completion progress dele) e `gamesSyncedAt` (no lugar de `profile`/`relation`).
> - **E1 feito na Steam:** a `CommonGames` recebe só `friendId` e lê o amigo do banco (`loadFriend`).

**Pronto quando**
- [x] A lista de seguindo e seguidores do RA carrega e fica em cache
- [x] Os jogos em comum aparecem com o progresso dos dois
- [x] Os amigos da Steam continuam iguais

### ✅ Etapa 6 — Acabamento

- [x] Traduções PT/EN de todos os textos novos (seção 6): conferido por script (nenhuma chave usada falta, todas com PT e EN, sem duplicadas)
- [x] Estados vazios do RA: "Você ainda não jogou nada com RetroAchievements", com um link para o site (feito na etapa 2)
- [x] Mensagens de erro: key revogada (401) → aviso no card do RA no Perfil com "Atualizar key" (abre o login do RA pedindo key nova, `resetKey=1`) e mensagem própria na biblioteca; usuário "Untracked" → aviso no card
- [x] Acessibilidade: `accessibilityLabel` na etiqueta de tipo, nos números do card do RA e nas linhas de amigos do RA (as medalhas já tinham)
- [x] Performance: sem mudança; a biblioteca já usa cache por linha (WeakMap no adaptador) e `useMemo` em filtros/busca. Não testado com mais de 1000 jogos
- [x] Limpeza: 22 chaves de tradução sem uso, `ContextMenu.jsx`, `SearchBar.jsx` e o pacote `react-native-paper`. As bandeiras voltaram para o seletor de idioma; o `login_background.png` fica guardado, mesmo sem uso
- [x] Atualizar a versão: 2.1.0 e `android.versionCode` 2 (depois 3.0.0 e versionCode 3, com o login em fluxo único)
- [x] Login do RA idêntico ao da Steam: formulário único `src/components/login/PlatformLoginForm.jsx` (passos da key e da conta, contas salvas com login rápido, cartão da key salva) e `loginPlatforms.js` com o que muda por plataforma; a key do RA é salva sozinha com 32 letras/números. O `RaLoginForm` (da etapa 1) foi removido

### Etapa 7 — Opcional, depois que tudo estiver estável

- ✅ **Troca de plataforma animada (v5.7.0):** tocar no nome da plataforma, no topo das listas, troca direto entre Steam e RetroAchievements (sem painel): as setas giram meia volta e o nome novo sobe no lugar do antigo; a lista aparece com um fade. Saíram as contagens da linha de ordenação ("X jogos · Y completos") e o "X amigos com lista de jogos pública" de Amigos
- ✅ **Listas em abas e linhas (v5.6.0):** biblioteca e "Quero jogar" são abas que continuam montadas (`src/screens/LibraryTabs.jsx`), com o mesmo topo (`LibraryTopBar`: tocar no nome troca a plataforma). Linhas no lugar dos cards, com os detalhes na setinha (fixar e atualizar; em "Quero jogar", todos os dados do jogo) e, à direita, o progresso ou o dado da ordenação. Ordenação acima da lista; filtros e modo de exibição num painel só. "~Hack~" sai do nome e aparece ao lado do console
- ✅ **Configurações (v5.6.0):** aba própria (`src/screens/Settings.jsx`) com as opções e as contas que ficavam no Perfil, e a nova opção de barras de progresso (preferência `progressBars`, desligada por padrão; vale para todos os jogos)
- ✅ **"Quero jogar" no banco (v5.6.0):** tabela `ra_want_to_play_<ulid>` no lugar do AsyncStorage. Limpar o banco entra na fila das transações (tudo ou nada) e avisa se falhar; respostas que chegam depois de sair ou trocar de conta são descartadas (`useStaleGuard`). Testes de sair, limpar, entrar de novo e desconectar com o código real. Pendente: um jogo nunca jogado, aberto durante a sincronização, pode ficar sem detalhes até reabrir
- ✅ **Correções e testes (v5.5.1):** links com `&`, `#` ou `+` chegam inteiros ao navegador interno e os `http://` vão para o navegador do celular; chamadas ao RA com tempo limite de 30 s e cancelamento; "Parar" encerra a busca de estatísticas na hora e ela só recomeça na próxima visita; limpar o banco também limpa a memória; jogos sem dados ficam no fim das ordenações. Testes automatizados da lógica em `tests/` (`npm test`, `node:test`). Pendente: falha do banco aparece como falha de conexão
- ✅ **Tempo de mastery e estatísticas em "Quero jogar" (v5.5.0):** `API_GetGameProgression`, uma requisição por jogo (~5 min para ~725 jogos), guardada em `ra_game_stats` (`src/platforms/ra/gameStats.js`): tempo mediano de mastery e de zerar em hardcore, jogadores, RetroPoints, perdíveis e conquista mais rara. Ao entrar na tela busca só os jogos sem dados; "Atualizar todos" refaz a lista. Cada jogo mostra pontos, RetroPoints (multiplicador), tempo, pontos por hora e um "M" se tiver perdíveis; ordenações por pontos/hora, tempos, RetroPoints, multiplicador, jogadores e conquista mais rara; filtros por faixa de tempo e "sem perdíveis"
- ✅ **Tela "Quero jogar" (v5.3.0):** `GetUserWantToPlayList` buscada na sincronização da biblioteca (2 chamadas para ~750 jogos) e guardada no banco (tabela `ra_want_to_play_<ulid>`); atalho na biblioteca do RA; tela própria `RaWantToPlay` com busca, ordenação (nome, console, conquistas, pontos + direção), filtros (console, só com conquistas, hacks/subsets), contagem e "Me surpreenda". Sem progresso nem alfinete (lista de jogos ainda não jogados); abrir um nunca jogado cria uma linha temporária no banco. A API da lista não traz RetroPoints, RetroRatio nem data de lançamento
- ✅ **Navegador interno (v5.4.0):** tela `app/web.jsx` (`react-native-webview`) para abrir links dentro do app; opção "Abrir links dentro do app" no Perfil (preferência `inAppBrowser`, ligada por padrão); desligada, os links abrem no navegador do celular. Links da Steam sempre saem do app (`src/utils/openLink.js`)
- ✅ **Manter a tela ligada (v5.0.0):** toggle no Perfil (`expo-keep-awake`, preferência `keepAwake`). Em desenvolvimento o próprio Expo mantém a tela ligada sempre; a opção só desliga de verdade no APK de release
- ✅ **Ordenação em duas camadas (v4.5.0):** conquistas ordenadas por tipo (RA: padrão, raridade, pontos, data, nome; Steam: raridade, data, nome) + direção crescente/decrescente; cada tipo começa na sua direção padrão; na data, bloqueadas sempre no fim
- ✅ **Softcore nos jogos do amigo (v4.4.0):** embaixo de cada barra (amigo e você), "X/Y em softcore" em cinza quando há desbloqueios só em softcore; explica jogos jogados que aparecem com 0% (o % é só hardcore)
- ✅ **Raridade igual ao site (v4.3.0):** a % de cada conquista do RA é todos os desbloqueios (casual + hardcore) ÷ jogadores, com a % só hardcore num selo dourado e o detalhe (casual · hardcore · jogadores, barra em duas cores) na ficha. A API repete o total em `NumDistinctPlayersHardcore`, então "Jogadores" mostra só o total. Também: "points" no lugar de "pts", pontos softcore dos amigos em cinza, e avatar/nome na tela do amigo abrindo o perfil no site
- ✅ **Ícone do console** na biblioteca do RA (card e grade): os ícones ficam no app (`assets/images/consoles`, 83 consoles), baixados uma vez por `scripts/fetch-console-icons.mjs` (precisa de `RA_API_KEY`); rodar de novo quando o RA adicionar consoles
- ✅ **Card único no Perfil** (fora do plano original): `ProfileSummaryCard` junta Steam e RA num card só (total de jogos 100%, barra Steam × RA, um bloco por plataforma); tocar no avatar alterna a identidade e o selo (status na Steam ou rank + top % no RA); rich presence no fim. A busca do RA saiu do `RaAccountCard` (removido) para `useRaProfileStats`. Esconder hacks/subsets ficou só no filtro da biblioteca
- ✅ **Correção (v3.2.0):** com Steam e RA conectados, o banco era aberto duas vezes ao mesmo tempo na inicialização; a conexão extra derrubava a outra e toda consulta falhava ("não encontrado no cache" em tudo). O `openDB` agora guarda a promessa da abertura
- ✅ **Correção (v3.1.0):** a tela do jogo e o Perfil não dependem mais da API key em memória para ler o banco (antes, sem a key, todos os jogos da Steam e do RA davam "não encontrado no cache"); `isConnected` removido das plataformas
- ✅ **Login em fluxo único** (fora do plano original): o login passa pelas etapas Steam → RetroAchievements, cada uma com "Pular" (e "Voltar" na segunda), indicador de etapas no topo e entrada no app ao terminar a última (é preciso conectar pelo menos uma). O seletor de plataforma saiu do login; "Conectar outra plataforma" (`mode=add`) e "Atualizar key" seguem com uma plataforma só
- ✅ **Comentários das conquistas do RA** (fora do plano original): botão "Comentários" na ficha da conquista abre `src/screens/RaAchievementComments.jsx` (`API_GetComments`, `t=2`), mais novos primeiro, páginas de 10. Os comentários automáticos do usuário "Server" (edições da conquista) ficam de fora. A API não tem endpoint de changelog

- Seção "Últimas conquistas" (`GetUserSummary` com `a=10&g=5`, ou `API_GetAchievementsEarnedBetween`)
- Conquista da semana (`API_GetAchievementOfTheWeek`)
- Lista "Quero jogar" (`API_GetUserWantToPlayList`)
- Comparar o perfil de dois usuários do RA
- Notificar desbloqueios (precisa de fundo/polling; avaliar custo de bateria)
- Cor de destaque personalizável nas Configurações (ideia vista no app Tenacity): o usuário escolhe a cor no lugar do azul. Hoje `COLORS.accent` é fixo em `src/theme/colors.js` e lido por 38 arquivos, quase sempre em `StyleSheet.create` (calculado uma vez, ao carregar o arquivo), então trocar a cor sem reiniciar o app pede ler o tema de um contexto ou hook. Avaliar também o NativeWind (`tailwind.config.js`) e o contraste do texto sobre a cor (`onAccent`)

---

### Etapa 8 — Esquemas de cores e identidade visual única ✅ (v6.0.0)

Mocks: <https://claude.ai/artifact/FpFLmDQ7Y4cgnzFu6C6Avg> (Configurações com as cores funcionando, Biblioteca nas 8 combinações e as telas no visual único). Ordem pedida: **primeiro as cores**, depois a identidade única.

#### Parte A — Esquemas de cores ✅

Escolhas: **4 cores de destaque** (Azul `#4FB3FF` atual, Roxo `#A78BFA`, Rosa `#F472B6`, Menta `#2DD4BF`) × **2 fundos** (Noite = cores de hoje; Preto = `bg #000000`, `surface #0D1015`, `surface2 #151920`, `tabBar #0D1015`, `border #222833`, `borderSubtle #161A21`). Dourado, verde e vermelho ficam de fora (já são 100%, online e erro). `onAccent` continua escuro (`#06101C`), legível sobre as 4.

O que a análise do código mostrou:
- `COLORS` (`src/theme/colors.js`) é lido por 55 arquivos; 40 usam em `StyleSheet.create` no topo do arquivo, ou seja, o valor fica congelado ao carregar.
- O `StyleSheet.create` do RN 0.79 devolve o próprio objeto (em dev congela só cada estilo, não o objeto de fora), então dá para **trocar os estilos no lugar** depois de criados.
- O NativeWind não usa as cores (0 `className` com cor); o `tailwind.config.js` só lê `colors.js` na compilação.
- Fora de estilos, valores congelados no topo do arquivo: `AchievementTypeTag.jsx` (ícone da Progressão), `ProfileSummaryCard.jsx` (`STEAM = COLORS.accent`), `ui/Button.jsx` (variantes), `theme/styles.js`, `utils/toast.js` (info). `ui/rarity.js` usa só cores de raridade (não mudam).
- Fundo escuro fixo em `rgba(10, 14, 21, …)` em 6 lugares (GameCard x2, AchievementSheet, AchievementsTab, PlatformLoginForm, GameScreen): trocar por um helper `withAlpha(COLORS.bg, a)`.

Passos:
1. `src/theme/theme.js`: `ACCENTS`, `BACKGROUNDS`, `palette(scheme)` (accent, accentStrong, accentSoft = accent a 14%, mais os tons do fundo), `withAlpha(hex, a)`.
   - Esquema salvo em `expo-sqlite/kv-store` (`Storage.getItemSync`/`setItemSync`, chave `@color_scheme`), lido **de forma síncrona** ao carregar o arquivo: o app já abre na cor certa, sem piscar o azul.
   - `applyScheme(scheme)` faz `Object.assign(COLORS, palette(scheme))`, refaz todos os estilos registrados, salva e avisa os inscritos.
2. `themedStyles(() => ({ ... }))` no lugar de `StyleSheet.create({ ... })`: cria os estilos agora, guarda a função e os refaz no lugar a cada troca. Dentro continua `COLORS.x` (o objeto é o mesmo, só os valores mudam). Converter os 40 arquivos com um script (Babel: achar `StyleSheet.create` no topo do arquivo e trocar o texto), conferir com ESLint.
3. Corrigir os 5 valores congelados listados acima (ler `COLORS` na hora de usar, ou função) e os 6 `rgba(10, 14, 21, …)`.
4. Redesenhar o app na troca: hook `useColorScheme…` (nome sem conflito com o do RN, ex. `useAppScheme`) com `{ scheme, setScheme }`; em `app/_layout.jsx`, `<Stack key={versão do esquema}>` remonta as telas (os providers de conta, preferências e idioma ficam acima e não reiniciam). Antes de remontar, guardar "voltar para Configurações" e fazer `app/index.jsx` ir para `/(tabs)/SettingsStack` em vez de Jogos. Efeito colateral aceito: as bibliotecas releem o banco e sincronizam como ao abrir o app.
5. Configurações: seção **Aparência** no topo, com "Cor de destaque" (4 bolinhas de 44 px com nome; a escolhida com aro e check) e "Fundo" (Noite | Preto), como no mock. Traduções novas (pt/en).
6. Testes (`tests/theme.test.js`): paleta de cada esquema, `withAlpha`, troca refaz os estilos registrados, esquema inválido salvo cai no padrão, leitura do kv-store falhando não quebra. No emulador: trocar cada cor e fundo, conferir Biblioteca, jogo, conquistas, amigos, perfil, login, painéis e tab bar; reabrir o app e ver a cor salva.

Ampliação (depois do primeiro corte):
- **Roda de cores** (depois trocada pela barra de cores, `src/components/ColorBar.jsx`; antes `ColorWheel.jsx`, com `react-native-svg`): anel de 72 fatias já nas cores que o app vai usar; tocar ou arrastar escolhe o tom, que só se aplica ao soltar (durante o arraste só o centro e o marcador mudam, e a rolagem da tela fica travada). (Depois os atalhos das 4 cores prontas saíram: só a roda.) O esquema guarda `accent` como chave de `ACCENTS` **ou** número do tom (0–359); `hueColors(tom)` gera destaque (HSL 90%/66%) e tom forte (80%/50%).
- **7 fundos**: Noite, Preto, Grafite, Marinho, Ameixa, Floresta, Café, mostrados como miniaturas (fundo, um cartão e a cor de destaque atual).
- ✅ **Fundo Claro**: textos, raridades, dourado, verde e vermelho mais escuros (sobrescritos em `bg.colors`); o destaque escurece (`hueColors(tom, true)`) e as 4 cores prontas viram o tom equivalente. Barra de status e ícones da barra de navegação seguem o fundo. Cores lidas na hora de usar (raridade, medalha, RA no Perfil) para não ficarem presas ao tema anterior

Riscos: algum estilo fora do topo do arquivo ou cor escrita à mão que o script não pegue (procurar `#4FB3FF`, `79, 179, 255` e `#0A0E15` depois); `kv-store` precisa existir no Expo Go e no APK (vem com `expo-sqlite` 15, já instalado; confirmar no emulador).

#### Parte B — Identidade visual única ✅

Regra: **listas em linhas com divisória** (como a Biblioteca), **abas sempre sublinhadas**, **plataforma trocada pelo nome no topo**, **ordenação como linha de texto**; **cards só para grupos** (Perfil e Configurações).
1. Amigos (`Friends.jsx`, `RaFriends.jsx`): `LibraryTopBar` no lugar do título + `PlatformPicker`; amigos em linhas; "N em comum" à direita.
2. Jogos do amigo (`CommonGames.jsx`, `RaCommonGames.jsx`): abas sublinhadas "Em comum / Todos os jogos"; jogos em linhas, mantendo a comparação dos dois.
3. Tela do jogo (`GameScreen.jsx`): abas sublinhadas Detalhes/Conquistas; `AchievementsTab.jsx` em linhas, raridade à direita sem pílula, filtros rápidos como texto na linha de ordenação.
4. Reaproveitar `ListControls` (`SortLine`, `GameSearchField`) e as abas do `LibraryTopBar` (extrair um componente `UnderlineTabs`).

Feito (v6.0.0):
- ✅ Componentes novos: `UnderlineTabs`, `FriendHeader`, `DetailRows` (`DetailSection`, `InfoRow`, `LinkRow`), `SheetRows` (`OptionRow`, `ToggleRow`), `RangeSlider`, `ScreenTitle`. `PlatformPicker` saiu
- ✅ Amigos, jogos do amigo, tela do jogo, conquistas e aba Detalhes (links primeiro, depois as informações) em linhas com divisória e abas sublinhadas
- ✅ Painéis de filtro e ordenação, painel da conquista e comentários no visual novo; sem o espaço vazio embaixo dos painéis; o painel da conquista não pisca mais ao abrir (a entrada começa quando a janela aparece)
- ✅ Perfil e Configurações sem cards, com o título fixo no topo
- ✅ Tempo de mastery em "Quero jogar" virou um controle deslizante de duas alças (`MASTERY_STOPS`, `inTimeRange`)
- Pendente aceito: a barra de navegação do Android fica preta enquanto um painel está aberto

#### Ajustes depois da v6.0.0 ✅ (v6.5.0)
- ✅ Listas de jogos (Steam e RA) sem a setinha de detalhes: segurar a linha atualiza o jogo; fixar/desfixar só na tela do jogo (a lista mostra o alfinete e a seção de fixados). "Quero jogar" mantém a setinha
- ✅ Configurações: miniaturas de fundo dividindo a largura toda (4 por linha) e botão "Restaurar cores padrão" (só aparece fora do padrão)
- ✅ Ordenação nas listas de amigos (`src/utils/friendSort.js`): Steam por jogos em comum (padrão), online primeiro, mais jogos e nome; RA por pontos (padrão), pontos softcore e nome
- ✅ Tocar num jogo da lista de um amigo abre a tela do jogo (`GameScreen` e comentários entram no stack de Amigos). RA: jogo nunca jogado ganha a linha temporária (`ensureRaGameRow`). Steam: jogo que você não tem abre a tela do jogo só com dados gerais (detalhes da loja, conquistas bloqueadas com a raridade, sem alfinete), sem gravar nada no banco
- ✅ Listas de jogos: coluna da direita (medalha/% e contagem) com largura mínima fixa, para as barras de progresso terminarem todas no mesmo ponto (cabe até "9999/9999")
- ✅ Roda de cores trocada por uma barra de cores (`src/components/ColorBar.jsx`) na largura toda, com o mesmo comportamento (aplica ao soltar, trava a rolagem durante o arraste)
- ✅ Destaque branco (`ACCENTS.white`), numa bolinha ao lado da barra: branco nos fundos escuros; no claro vira quase preto e se chama "Preto" (`light` e `lightLabel` do preset). As miniaturas de fundo mostram o destaque como ele fica em cada fundo
- ✅ Novo padrão: destaque branco com fundo Preto (splash em `#000000`); Preto e Claro abrem a lista de fundos
- ✅ Jogo 100% na biblioteca: barra de progresso em degradê dourado com um reflexo de luz passando a cada ~3 s (`ProgressBar` com `shine`; sem o reflexo com "reduzir movimento")
- ✅ Segurar um card: o fundo enche na cor de destaque até disparar (`useHoldFill`; cards de jogo, contas do login e "Quero jogar"), começando depois de 120 ms para não piscar ao rolar
- ✅ Sem botão de atualizar no topo das listas: puxar atualiza a biblioteca (Steam: depois os jogos recentes e fixados; RA: tudo). Indicador do puxar virou uma barra fina que enche com o puxão, com "Atualizando..."
- ✅ RetroAchievements: segurar um card atualiza só aquele jogo (GetGameInfoAndUserProgress)
- ✅ "Quero jogar": "Estatísticas dos jogos" no lugar de "Tempos de mastery"; segurar um card atualiza as estatísticas dele (`refreshGameStats`); botão "Me surpreenda"
- ✅ Abas sublinhadas (biblioteca do RA, jogos do amigo, amigos do RA) dividem a largura toda
- ✅ Jogo masterizado no RA: coroa dourada 👑 no lugar da medalha, como no site do RA

#### Ajustes da v6.5.1 ✅
- ✅ Modo escuro do celular não escurece mais as cores do app: plugin `withNoForceDark` grava `android:forceDarkAllowed=false` no tema (Xiaomi/HyperOS e "forçar modo escuro" escureciam tudo)

#### Tempos do HowLongToBeat ✅ (v7.0.0)
- ✅ Aba Detalhes (Steam e RA) mostra "Tempo para zerar · HowLongToBeat" (história, história + extras, 100%) antes de "Informações"; o link para o site só aparece sem tempos. Runbook em `docs/HLTB_RUNBOOK.md`
- ✅ Busca pelo navegador escondido (`HltbBridge`, WebView 1×1 que resolve o desafio do site), escolha rígida do jogo (`hltbMatch`), cada jogo buscado uma vez e salvo em `hltb_times` (inclusive "não achou"); falha não grava e mantém o link

#### Arquivos compatíveis (RA) ✅ (v7.0.0)
- ✅ Aba Detalhes do RA lista as ROMs que o set aceita (GetGameHashes): nome, etiquetas (redump, nointro...), MD5 e o link do patch quando existe (`GameFiles`). Salvo dentro de `details.hashes`; buscado uma vez por jogo e de novo só no toque longo da biblioteca. Filtro por tipo de conquista fica só em "Perdíveis" (decisão)
- ✅ Segurar o card: o fundo só começa a encher depois de 250 ms e o toque longo dispara em 500 ms (toques curtos não enchem mais) (v7.0.0)

#### Ajustes da v7.1.0 ✅
- ✅ Fixar um jogo pela lista de um amigo aparece na biblioteca na hora (aviso `gameEvents` da tela do jogo para a biblioteca)
- ✅ Toque longo na biblioteca também busca de novo os tempos do HowLongToBeat, por cima do salvo (inclusive "não achou")
- ✅ Descrição da loja memorizada (`StoreDescription`): o RenderHTML não refaz o motor a cada redesenho da aba Detalhes

#### Velocidade de download da Steam ✅
- ✅ Velocidade de download da Steam no botão do card de sincronização (no lugar do Turbo; cada toque troca Normal → Turbo → Ilimitada, e a escolha fica salva; `src/utils/downloadSpeed.js`): 5, 20 ou 64 jogos ao mesmo tempo, em fila contínua (`src/utils/pool.js`); 429 da Steam espera, tenta de novo e volta para o normal com aviso. Plugin `withOkHttpConcurrency` com até 64 requisições por servidor (só no APK; no Expo Go o Android fica em 5 e os três modos medem quase igual). Medido no APK, 1007 jogos, sem nenhum 429: Normal 97 s, Turbo 27 s, Ilimitada 16 s
  - Fora: o "Quero jogar" (RA). A documentação do RA diz só "Rate limiting is enabled", sem número. Medido: ~2,5 jogos/s tanto com 1 quanto com 2 ao mesmo tempo (o limite é por janela de tempo), então lá passou a ser 1 por vez; e um 429 manda o jogo para o fim da fila em vez de contar como falha de conexão

#### Tela de login no visual atual ✅
- ✅ Steam e RetroAchievements em abas sublinhadas (como na biblioteca), com o logo de cada plataforma (`PlatformLogo`: Steam pelo MaterialCommunityIcons e o logo oficial do RA pintado na cor do tema) e o estado depois do nome; as abas dividem a largura pelo tamanho do nome (`UnderlineTabs stretch="content"`)
- ✅ Contas salvas em avatares redondos, sem cartão; "Entrar com outra conta" e "Chave salva" no estilo das Configurações
- ✅ Primeiro login: passos em seções sem caixa (`StepCard`), campo sem título repetido e o link "Como pego minha chave?", que abre o passo a passo de cada plataforma num painel (`KeyTutorialSheet`, com o botão para o site e a nota de privacidade)

#### Card de carregamento padrão ✅
- ✅ `SyncCard` (indicador girando ou ícone, título, status "X de Y", ação em pílula à direita e barra na cor de destaque) em todos os carregamentos: biblioteca (Steam e RA, inclusive a primeira sincronização), amigos e estatísticas do "Quero jogar" (`GameStatsBar`, com `SyncCardButton` para Parar/Atualizar). Sem "0 de 0" antes do total; a dica da primeira sincronização fica visível o tempo todo

#### Atualização sem toque ✅
- ✅ Módulo nativo local `modules/apk-installer` (PackageInstaller, `UPDATE_PACKAGES_WITHOUT_USER_ACTION`): a primeira atualização feita por ele pede confirmação; depois o app é o próprio instalador e, no Android 12+, as seguintes instalam sem confirmação. No Android 11 ou mais antigo sempre pede um toque em "Instalar"
- ✅ `useAutoUpdate` (na raiz do app): busca a release no máximo a cada 6 h, baixa em segundo plano e instala só numa saída de verdade (`appLeave.js`: não ao abrir links para fora do app nem com a tela de login aberta)
- ✅ Um download por vez (automático e botão dividem), APK reaproveitado, versão que falhou não é baixada de novo sozinha, aviso de falha e de limite do GitHub
- ✅ "Verificar atualização" também no rodapé da tela de login
- Testado nos emuladores com Android 13 (instalação sem confirmação, login e links não instalam) e Android 11 (com confirmação, cancelar e tentar de novo)

#### Mural do RA ✅
- ✅ Terceira aba "Mural" em Amigos do RA: conquistas da conta e de quem ela segue, da mais nova para a mais antiga, por dia, com o dono uma vez por sequência, no visual das listas do app; tocar abre o jogo
- ✅ Salvo no banco (`ra_feed_<ulid>`, `ra_feed_cursor_<ulid>`): abre na hora; a cada visita recarrega quem a conta segue e busca só quem mudou de pontos (a conta sempre). A gravação (`recordFeedFetch`) só aceita a conta e quem ela segue, e o período de cada pessoa só cresce (nunca abre buraco)
- ✅ Rolagem infinita para trás em janelas de 14 dias (até 2012), puxar para atualizar, voltar ao topo
- ✅ Filtro de pessoas ("Pessoas: Todas", `ra_feed_hidden_<ulid>`): só esconde da tela; todo mundo continua sendo atualizado; o painel de escolha (`RadioSheet`) ganhou o modo de várias escolhas e o voltar do Android não perde mais as escolhas
- ✅ Deixar de seguir apaga a pessoa do mural (conquistas, período e filtro); voltar a seguir começa do zero
- ✅ Sem conexão, key revogada ou limite do RA avisam, com "tentar de novo"
- Limites conhecidos: uma pessoa com erro que nunca passa segura o "carregar mais antigas" de todos (aparece o aviso); falha só de uma pessoa ao atualizar não tem aviso com o nome; conquista offline enviada mais de 24 h depois e conquista de 0 pontos podem não aparecer

## 6. Textos novos (i18n)

Adicionar em `src/i18n/translations.js`, PT e EN:

| Chave | PT | EN |
|---|---|---|
| `platformSteam` | Steam | Steam |
| `platformRa` | RetroAchievements | RetroAchievements |
| `platformAll` | Todas | All |
| `choosePlatform` | Escolha a plataforma | Choose a platform |
| `connectPlatform` | Conectar {{platform}} | Connect {{platform}} |
| `raUsername` | Usuário do RetroAchievements | RetroAchievements username |
| `raApiKey` | Web API Key | Web API Key |
| `raKeyHelp` | Encontre sua key em retroachievements.org → Settings → Keys | Find your key at retroachievements.org → Settings → Keys |
| `raOpenSettings` | Abrir configurações do RA | Open RA settings |
| `raInvalidKey` | Usuário ou key inválidos | Invalid username or key |
| `raUserNotFound` | Usuário não encontrado | User not found |
| `points` | {{n}} pts | {{n}} pts |
| `pointsOf` | {{earned}}/{{total}} pts | {{earned}}/{{total}} pts |
| `truePoints` | RetroPoints | RetroPoints |
| `hardcore` | Hardcore | Hardcore |
| `softcore` | Softcore | Softcore |
| `awardMastered` | Masterizado | Mastered |
| `awardCompleted` | Completo | Completed |
| `awardBeaten` | Zerado | Beaten |
| `typeProgression` | Progressão | Progression |
| `typeWin` | Vitória | Win condition |
| `typeMissable` | Perdível | Missable |
| `filterMissable` | Perdíveis | Missable |
| `console` | Console | Console |
| `hideHacks` | Esconder hacks | Hide hacks |
| `hideSubsets` | Esconder subsets | Hide subsets |
| `viewOnRa` | Ver no RetroAchievements | View on RetroAchievements |
| `forum` | Fórum | Forum |
| `guide` | Guia | Guide |
| `publisher` | Publicadora | Publisher |
| `developer` | Desenvolvedora | Developer |
| `players` | Jogadores | Players |
| `rank` | Rank | Rank |
| `following` | Seguindo | Following |
| `followers` | Seguidores | Followers |
| `mutual` | Mútuo | Mutual |
| `raEmptyLibrary` | Você ainda não jogou nada com RetroAchievements | You haven't played anything with RetroAchievements yet |
| `raCredit` | Dados de conquistas retro: RetroAchievements.org | Retro achievement data: RetroAchievements.org |

---

## 7. Riscos e cuidados

- **Tamanho do `GameList.jsx`**: a etapa 0 tira a lógica de sync dele. É a parte com mais risco de regressão (geração de carga, refresh concorrente, turbo). Testar bem antes de seguir.
- **Limite de requisições não documentado**: fila de 3, backoff em 429, e nada de buscar conquistas de todos os jogos no sync (só ao abrir o jogo).
- **Chaves PascalCase e números como string**: centralizar a conversão nos adaptadores e nunca usar campos crus do RA nas telas.
- **`GetUserSummary` é lento**: chamar só no perfil, com `g=0&a=0`, e com cache.
- **Usuário que muda de nome**: sempre usar o **ULID** nas chamadas e nos nomes de tabela. O `User` serve só para exibir.
- **Usuário "Untracked"** (banido ou oculto do ranking): a API pode retornar dados limitados. Mostrar um aviso e não quebrar.
- **Consoles "Hubs" e "Events"**: aparecem em algumas listas. Filtrar com `GetConsoleIDs?g=1` e ignorar os IDs que não são de jogos.
- **Imagens quadradas e pequenas (96px)**: no modo grade podem ficar borradas em telas grandes. Avaliar usar `ImageBoxArt` quando já estiver no banco (vem do GameInfo e do RecentlyPlayed).
- **Hardcore × softcore**: só hardcore conta (decisão D2), então o `NumAwarded` (soft + hard) não é usado no progresso.
- **Privacidade**: a key do RA nunca vai para logs. Não logar URLs completas do `raFetch` (contêm `y=`).
- **Termos de uso**: a API é pública para uso pessoal com a key do próprio usuário, que é o nosso caso. Creditar o RetroAchievements no "Sobre".

---

## 8. Decisões em aberto

Confirmar antes ou durante a etapa indicada. Os padrões abaixo são as recomendações.

| # | Decisão | Recomendação | Afeta a etapa |
|---|---|---|---|
| D1 | Biblioteca misturada com chip de plataforma **ou** uma aba por plataforma | ✅ **Decidido: separada por plataforma** (seletor no topo) | 2 |
| D2 | O progresso padrão do RA conta só hardcore ou soft + hard | ✅ **Decidido: só hardcore**, sem opção de softcore | 3 |
| D3 | Pode entrar no app só com o RA (sem Steam) | Sim | 0 e 1 |
| D4 | Esconder hacks e subsets por padrão | ✅ **Decidido: hacks escondidos, subsets visíveis** | 2 |
| D5 | Medalhas do RA: ícones próprios por nível ou reutilizar `completion_icon.png` com cores | Reutilizar com cores (dourada, prata, bandeira) | 2 |
| D6 | Fazer mocks das telas novas (login com escolha de plataforma, biblioteca mista, jogo do RA, perfil com dois cards) antes de implementar | Sim, antes da etapa 2 | 1 a 4 |

---

## 9. Referências

- Documentação oficial da API: <https://api-docs.retroachievements.org/>
  - Getting started (autenticação): <https://api-docs.retroachievements.org/getting-started.html>
  - [GetUserProfile](https://api-docs.retroachievements.org/v1/get-user-profile.html)
  - [GetUserCompletionProgress](https://api-docs.retroachievements.org/v1/get-user-completion-progress.html)
  - [GetGameInfoAndUserProgress](https://api-docs.retroachievements.org/v1/get-game-info-and-user-progress.html)
  - [GetUserRecentlyPlayedGames](https://api-docs.retroachievements.org/v1/get-user-recently-played-games.html)
  - [GetUserSummary](https://api-docs.retroachievements.org/v1/get-user-summary.html)
  - [GetUserAwards](https://api-docs.retroachievements.org/v1/get-user-awards.html)
  - [GetUsersIFollow](https://api-docs.retroachievements.org/v1/get-users-i-follow.html)
  - [GetUsersFollowingMe](https://api-docs.retroachievements.org/v1/get-users-following-me.html)
  - [GetConsoleIDs](https://api-docs.retroachievements.org/v1/get-console-ids.html)
- Onde o usuário pega a key: <https://retroachievements.org/settings>
