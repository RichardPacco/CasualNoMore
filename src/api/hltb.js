/**
 * Busca de tempos no HowLongToBeat. Não há API oficial: usa a mesma busca do
 * site (ver docs/HLTB_RUNBOOK.md, seção 4.1), que muda de endereço de tempos
 * em tempos. Por isso tudo aqui pode falhar a qualquer momento: quem chama
 * trata qualquer erro como "sem tempos" e mantém o link para o site.
 *
 * Fluxo: GET /api/search/site/init → token; POST /api/search/site com o token
 * no cabeçalho x-auth-token. O token vale por um tempo; 403 = pegar outro.
 */

const BASE = "https://howlongtobeat.com";
// navegador genérico: o site recusa clientes sem cara de navegador
const HEADERS = {
    "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36",
    Referer: `${BASE}/`,
    Origin: BASE,
};
const TIMEOUT_MS = 10000;
// às vezes o site responde com uma página de desafio no lugar do token
const INIT_TRIES = 3;

/** Desliga a busca no app inteiro (o link para o site continua). */
export const HLTB_ENABLED = true;

/**
 * Erro da busca. `kind`: "moved" (endereço mudou: 404/405), "blocked"
 * (desafio/403 persistente), "busy" (429), "network", "parse".
 */
export class HltbError extends Error {
    constructor(kind, message) {
        super(message || kind);
        this.kind = kind;
    }
}

let token = null;
// endereço mudou ou o site barrou o aparelho nesta sessão: não tenta mais
// até o app reabrir
let unavailable = false;

/** A busca ainda está disponível nesta sessão? */
export const hltbAvailable = () => HLTB_ENABLED && !unavailable;

/** Para os testes: esquece token, indisponibilidade e transporte. */
export function resetHltb() {
    token = null;
    unavailable = false;
    transport = null;
}

/**
 * Transporte alternativo: no celular o site barra pedidos diretos (desafio
 * contra robôs), então a busca passa por um navegador escondido
 * (HltbBridge), que resolve o desafio e faz a busca de dentro da página.
 * `fn(body)` → { status, text } da busca, ou lança HltbError.
 */
let transport = null;
export function setHltbTransport(fn) {
    transport = fn;
}

/** Converte a resposta da busca (status + texto) na lista de jogos. */
function parseSearch(status, text) {
    if (status < 200 || status >= 300) throw failFor(status);
    let data;
    try {
        data = JSON.parse(text);
    } catch {
        throw new HltbError("parse", "resposta não é JSON");
    }
    if (!Array.isArray(data?.data)) throw new HltbError("parse", "sem lista de jogos");
    return data.data.map(toHltbGame);
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function request(url, options = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
        return await fetch(url, { ...options, headers: { ...HEADERS, ...options.headers }, signal: controller.signal });
    } catch (err) {
        throw new HltbError("network", err?.message);
    } finally {
        clearTimeout(timer);
    }
}

function failFor(status) {
    if (status === 404 || status === 405) {
        unavailable = true;
        return new HltbError("moved", `HTTP ${status}`);
    }
    if (status === 429) return new HltbError("busy", "HTTP 429");
    return new HltbError("blocked", `HTTP ${status}`);
}

/** Pega um token novo (repete se vier a página de desafio). */
async function fetchToken() {
    for (let i = 0; i < INIT_TRIES; i++) {
        const res = await request(`${BASE}/api/search/site/init?t=${Date.now()}`);
        if (!res.ok) throw failFor(res.status);
        const text = await res.text();
        if (text.trimStart().startsWith("{")) {
            try {
                const value = JSON.parse(text).token;
                if (value) return value;
            } catch { /* resposta estranha: trata como desafio */ }
        }
        if (i < INIT_TRIES - 1) await sleep(800);
    }
    // o site está barrando este aparelho: não insiste até o app reabrir
    unavailable = true;
    throw new HltbError("blocked", "desafio no init");
}

/** O corpo da busca, como o site monta (filtros vazios). */
function searchBody(terms) {
    const any = { mode: "include", values: [] };
    return {
        searchType: "games",
        searchTerms: terms,
        searchPage: 1,
        size: 20,
        searchOptions: {
            games: {
                userId: 0, platform: any, sortCategory: "popular", rangeCategory: "main",
                rangeTime: { min: null, max: null },
                gameplay: { perspective: any, flow: any, genre: any },
                year: any, modifier: "",
            },
            users: { sortCategory: "postcount" },
            lists: { sortCategory: "follows" },
            filter: "", sort: 0, randomizer: 0,
        },
        useCache: true,
    };
}

/** Um jogo da resposta no formato do app (tempos em segundos; 0 = sem dado). */
export function toHltbGame(g) {
    const n = (v) => (Number(v) > 0 ? Number(v) : null);
    return {
        id: Number(g.game_id),
        name: String(g.game_name ?? ""),
        alias: String(g.game_alias ?? ""),
        type: g.game_type ?? null,
        year: Number(g.release_world) || null,
        platforms: String(g.profile_platform ?? ""),
        mainSeconds: n(g.comp_main),
        extraSeconds: n(g.comp_plus),
        completionistSeconds: n(g.comp_100),
    };
}

/**
 * Busca jogos pelo nome. Retorna a lista (pode ser vazia) ou lança HltbError.
 * `terms`: palavras da busca (o nome já limpo).
 */
export async function searchHltb(terms) {
    if (!hltbAvailable()) throw new HltbError("moved", "indisponível nesta sessão");
    if (transport) {
        try {
            const res = await transport(searchBody(terms));
            return parseSearch(res.status, res.text);
        } catch (err) {
            // navegador escondido sem conseguir passar do desafio: para na sessão
            if (err?.kind === "blocked") unavailable = true;
            throw err instanceof HltbError ? err : new HltbError("network", err?.message);
        }
    }
    for (let attempt = 0; attempt < 2; attempt++) {
        if (!token) token = await fetchToken();
        const res = await request(`${BASE}/api/search/site`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-auth-token": token },
            body: JSON.stringify(searchBody(terms)),
        });
        // token vencido: pega outro e tenta uma vez mais
        if (res.status === 403 && attempt === 0) {
            token = null;
            continue;
        }
        return parseSearch(res.status, await res.text());
    }
    throw new HltbError("blocked", "token recusado");
}

/** Página do jogo no site (ou a busca pelo nome, sem id). */
export function hltbUrl(id, name) {
    return id ? `${BASE}/game/${id}` : `${BASE}/?q=${encodeURIComponent(name || "")}`;
}
