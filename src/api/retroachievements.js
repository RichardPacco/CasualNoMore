import { getApiKey } from "@/src/config/apiKeyStore";

/**
 * Cliente da Web API do RetroAchievements (RA).
 * Documentação: https://api-docs.retroachievements.org/
 *
 * - Toda chamada leva a key do usuário no parâmetro `y`. A URL completa contém
 *   a key: nunca registrar a URL em log nem colocá-la em mensagens de erro.
 * - As respostas usam chaves em PascalCase (`GameID`, `NumAwarded`...). A
 *   conversão para o formato do app fica nos adaptadores (src/platforms/ra).
 * - O RA não publica um limite de requisições: no máximo MAX_CONCURRENT
 *   chamadas ao mesmo tempo, e novas tentativas com espera em 429/5xx.
 */

const API_BASE = "https://retroachievements.org/API/";
const MEDIA_BASE = "https://media.retroachievements.org";
const SITE_BASE = "https://retroachievements.org";

/** Site do RetroAchievements. */
export const RA_SITE_URL = SITE_BASE;

/** Página onde o usuário encontra a Web API Key (Settings → Keys). */
export const RA_SETTINGS_URL = `${SITE_BASE}/settings`;

const MAX_CONCURRENT = 3;
const MAX_RETRIES = 3;
// Tempo limite de cada tentativa. O fetch do React Native não tem nenhum: sem
// isto, uma resposta que nunca chega prenderia uma vaga da fila para sempre
const TIMEOUT_MS = 30000;
// Tamanho máximo de página dos endpoints paginados (c)
const PAGE_SIZE = 500;

/** Erro da API do RA. `status`: HTTP (401 key inválida, 404 não encontrado) ou 0 sem rede. */
export class RaApiError extends Error {
    constructor(message, status) {
        super(message);
        this.name = "RaApiError";
        this.status = status;
    }
}

// ---------- fila: no máximo MAX_CONCURRENT requisições ao mesmo tempo ----------
let active = 0;
const waiting = [];

/** Espera uma vaga na fila. */
function acquire() {
    if (active < MAX_CONCURRENT) {
        active++;
        return Promise.resolve();
    }
    return new Promise(resolve => waiting.push(resolve));
}

/** Libera a vaga (passa direto para o próximo da fila, se houver). */
function release() {
    const next = waiting.shift();
    if (next) next();
    else active--;
}

/** Espera `ms` (ou menos, se `signal` for cancelado antes). */
const sleep = (ms, signal) => new Promise(resolve => {
    const timer = setTimeout(done, ms);
    function done() {
        clearTimeout(timer);
        signal?.removeEventListener("abort", done);
        resolve();
    }
    if (signal?.aborted) done();
    else signal?.addEventListener("abort", done);
});

/** fetch + JSON com tempo limite e cancelamento. `json` undefined = corpo inválido. */
async function fetchJson(url, signal) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    const timer = setTimeout(abort, TIMEOUT_MS);
    signal?.addEventListener("abort", abort);
    try {
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) return { res };
        try {
            return { res, json: await res.json() };
        } catch (err) {
            if (controller.signal.aborted) throw err; // tempo esgotado no meio do corpo
            return { res };
        }
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", abort);
    }
}

/** Espera antes da nova tentativa: Retry-After do servidor ou 1 s, 2 s, 4 s. */
function retryDelay(res, attempt) {
    const retryAfter = Number(res?.headers?.get?.("retry-after"));
    if (retryAfter > 0) return Math.min(retryAfter, 30) * 1000;
    return 1000 * 2 ** attempt;
}

/**
 * Chama `API_<endpoint>.php` com os parâmetros dados e devolve o JSON.
 * `key` opcional: usa essa key no lugar da salva (validação no login, antes
 * de salvar). `signal` opcional (AbortSignal) cancela a chamada e as novas
 * tentativas. Lança RaApiError.
 */
export async function raFetch(endpoint, params = {}, { key, signal } = {}) {
    const apiKey = key ?? getApiKey("ra");
    if (!apiKey) throw new RaApiError("API key do RetroAchievements não configurada", 401);

    // Montado à mão: o URLSearchParams do React Native é incompleto
    const query = Object.entries({ ...params, y: apiKey })
        .filter(([, v]) => v !== undefined && v !== null && v !== "")
        .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
        .join("&");
    const url = `${API_BASE}API_${endpoint}.php?${query}`;

    await acquire();
    try {
        for (let attempt = 0; ; attempt++) {
            if (signal?.aborted) throw new RaApiError(`${endpoint}: cancelado`, 0);
            let res, json;
            try {
                ({ res, json } = await fetchJson(url, signal));
            } catch {
                if (signal?.aborted) continue;
                if (attempt < MAX_RETRIES) {
                    await sleep(retryDelay(null, attempt), signal);
                    continue;
                }
                throw new RaApiError(`${endpoint}: sem conexão`, 0);
            }

            if ((res.status === 429 || res.status >= 500) && attempt < MAX_RETRIES) {
                await sleep(retryDelay(res, attempt), signal);
                continue;
            }
            if (res.status === 401 || res.status === 403) {
                throw new RaApiError(`${endpoint}: key inválida`, 401);
            }
            if (!res.ok) throw new RaApiError(`${endpoint}: HTTP ${res.status}`, res.status);

            if (json === undefined) throw new RaApiError(`${endpoint}: resposta inválida`, res.status);
            return json;
        }
    } finally {
        release();
    }
}

/**
 * Busca todas as páginas de um endpoint paginado (`c`/`o`, resposta com
 * `Count`, `Total` e `Results`). Retorna { total, results }.
 */
async function fetchAllPages(endpoint, params = {}) {
    const results = [];
    let total = 0;
    for (let offset = 0; ;) {
        const page = await raFetch(endpoint, { ...params, c: PAGE_SIZE, o: offset });
        const items = Array.isArray(page?.Results) ? page.Results : [];
        results.push(...items);
        total = Number(page?.Total ?? results.length);
        offset += items.length;
        if (items.length < PAGE_SIZE || offset >= total) return { total, results };
    }
}

// ---------- endpoints ----------

/**
 * Perfil do usuário (`u` = nome ou ULID). Lança RaApiError 404 se o usuário
 * não existir. `key` opcional, para validar uma key ainda não salva.
 */
export async function getUserProfile(u, { key } = {}) {
    if (!u) throw new RaApiError("getUserProfile: usuário é obrigatório", 404);
    const profile = await raFetch("GetUserProfile", { u }, { key });
    if (!profile?.ULID || !profile?.User) throw new RaApiError("getUserProfile: usuário não encontrado", 404);
    return profile;
}

/** Biblioteca inteira do usuário com o progresso de cada jogo (todas as páginas). */
export function getUserCompletionProgress(u) {
    return fetchAllPages("GetUserCompletionProgress", { u });
}

/** Jogo + conquistas + progresso do usuário nele (com os dados de medalha). */
export function getGameInfoAndUserProgress(u, gameId) {
    return raFetch("GetGameInfoAndUserProgress", { u, g: gameId, a: 1 });
}

/** Arquivos (ROMs) compatíveis com o set do jogo: nome, MD5, etiquetas e patch. */
export function getGameHashes(gameId) {
    return raFetch("GetGameHashes", { i: gameId });
}

/** Jogos jogados recentemente (máx. 50 por chamada). */
export async function getUserRecentlyPlayedGames(u, count = 50) {
    const list = await raFetch("GetUserRecentlyPlayedGames", { u, c: Math.min(count, 50) });
    return Array.isArray(list) ? list : [];
}

/** Resumo do usuário (rank, status). Lento na API: sem jogos/conquistas recentes. */
export function getUserSummary(u) {
    return raFetch("GetUserSummary", { u, g: 0, a: 0 });
}

/** Medalhas do usuário (masters, completions, beaten). */
export function getUserAwards(u) {
    return raFetch("GetUserAwards", { u });
}

/**
 * Lista "Quero jogar" do usuário (todas as páginas). Só vem a sua ou a de
 * alguém com quem você tem seguimento mútuo. Cada item: ID, Title, ImageIcon,
 * ConsoleID, ConsoleName, PointsTotal, AchievementsPublished.
 */
export function getUserWantToPlayList(u) {
    return fetchAllPages("GetUserWantToPlayList", { u });
}

/**
 * Estatísticas de um jogo entre todos os jogadores (uma requisição):
 * - masterySeconds / masterySamples: tempo mediano até a mastery e quantos
 *   jogadores entraram na mediana (null = ninguém masterizou)
 * - beatSeconds / beatSamples: o mesmo para zerar em hardcore
 * - players: jogadores no total
 * - retroPoints: soma dos RetroPoints das conquistas
 * - missable: quantas conquistas são perdíveis
 * - rarestPercent: % dos jogadores com a conquista mais rara (mesma conta da
 *   raridade no app: todos os desbloqueios ÷ jogadores)
 * Sem o dado (jogo que não existe, set vazio), o campo é null, para não ser
 * confundido com zero nas ordenações e filtros.
 */
export async function getGameProgression(gameId, { signal } = {}) {
    let data = null, notFound = false;
    try {
        data = await raFetch("GetGameProgression", { i: gameId }, { signal });
    } catch (err) {
        if (err?.status !== 404) throw err;
        notFound = true;
    }
    // resposta 200 em outro formato: erro, para não gravar o jogo como vazio
    if (!notFound && !data?.Achievements) throw new RaApiError("GetGameProgression: resposta inesperada", 200);

    const num = (v) => Number(v) || 0;
    const median = (seconds, samples) => (num(samples) > 0 && num(seconds) > 0 ? num(seconds) : null);

    const achievements = Object.values(data?.Achievements ?? {});
    const hasSet = achievements.length > 0;
    const players = num(data?.NumDistinctPlayers) || null;
    const rarest = Math.min(...achievements.map(a => num(a.NumAwarded)));
    return {
        masterySeconds: median(data?.MedianTimeToMaster, data?.TimesUsedInMasteryMedian),
        masterySamples: num(data?.TimesUsedInMasteryMedian),
        beatSeconds: median(data?.MedianTimeToBeatHardcore, data?.TimesUsedInHardcoreBeatMedian),
        beatSamples: num(data?.TimesUsedInHardcoreBeatMedian),
        players,
        retroPoints: achievements.reduce((sum, a) => sum + num(a.TrueRatio), 0) || null,
        missable: hasSet ? achievements.filter(a => a.Type === "missable").length : null,
        rarestPercent: players && hasSet ? Math.min(100, (rarest / players) * 100) : null,
    };
}

/** Quem o dono da key segue (todas as páginas). */
export function getUsersIFollow() {
    return fetchAllPages("GetUsersIFollow");
}

/**
 * Conquistas desbloqueadas por `u` (nome ou ULID) entre `from` e `to`
 * (milissegundos). Cada item tem Date, HardcoreMode, AchievementID, Title,
 * BadgeName, Points, GameID, GameTitle, GameIcon, ConsoleName...
 */
export async function getAchievementsEarnedBetween(u, from, to, { signal } = {}) {
    const list = await raFetch("GetAchievementsEarnedBetween", {
        u, f: Math.floor(from / 1000), t: Math.floor(to / 1000),
    }, { signal });
    return Array.isArray(list) ? list : [];
}

/** Quem segue o dono da key (todas as páginas). */
export function getUsersFollowingMe() {
    return fetchAllPages("GetUsersFollowingMe");
}

/**
 * Comentários de uma conquista (`kind` 2; 1 = jogo), do mais novo para o mais
 * antigo, todas as páginas. Retorna [{ User, ULID, Submitted, CommentText }].
 * Aceita as duas grafias da resposta (Results/results, User/user...).
 */
export async function getComments(id, kind = 2) {
    const all = [];
    for (let offset = 0; ;) {
        const page = await raFetch("GetComments", { t: kind, i: id, c: PAGE_SIZE, o: offset, sort: "-submitted" });
        const items = page?.Results ?? page?.results ?? [];
        for (const c of items) {
            all.push({
                User: c.User ?? c.user ?? "",
                ULID: c.ULID ?? c.ulid ?? null,
                Submitted: c.Submitted ?? c.submitted ?? null,
                CommentText: c.CommentText ?? c.commentText ?? "",
            });
        }
        offset += items.length;
        const total = Number(page?.Total ?? page?.total ?? all.length);
        if (items.length < PAGE_SIZE || offset >= total) return all;
    }
}

/** Consoles ativos que são de jogos (sem Hubs/Events). */
export async function getConsoleIds() {
    const list = await raFetch("GetConsoleIDs", { a: 1, g: 1 });
    return Array.isArray(list) ? list : [];
}

// ---------- mídia e links do site ----------

/** URL completa de uma imagem da API (`ImageIcon`, `ImageBoxArt`, `UserPic`...). */
export function raMedia(path) {
    if (!path) return null;
    if (/^https?:\/\//.test(path)) return path;
    return `${MEDIA_BASE}${path.startsWith("/") ? "" : "/"}${path}`;
}

/** Ícone da conquista (`locked` = versão cinza). */
export function raBadge(badgeName, locked = false) {
    if (!badgeName) return null;
    return `${MEDIA_BASE}/Badge/${badgeName}${locked ? "_lock" : ""}.png`;
}

/** Avatar do usuário pelo nome. */
export function raUserPic(user) {
    return user ? `${MEDIA_BASE}/UserPic/${encodeURIComponent(user)}.png` : null;
}

export const raGameUrl = (gameId) => `${SITE_BASE}/game/${gameId}`;
export const raAchievementUrl = (id) => `${SITE_BASE}/achievement/${id}`;
export const raUserUrl = (user) => `${SITE_BASE}/user/${encodeURIComponent(user)}`;
export const raForumUrl = (topicId) => `${SITE_BASE}/viewtopic.php?t=${topicId}`;
