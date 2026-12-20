import { useEffect, useRef, useSyncExternalStore } from "react";
import { getGameProgression } from "@/src/api/retroachievements";
import { getRaGameStats, saveRaGameStats } from "@/src/database/raDb";

/**
 * Estatísticas dos jogos do RA (tempos de mastery e de zerar, jogadores,
 * RetroPoints, perdíveis, conquista mais rara; ver getGameProgression), uma
 * requisição por jogo, guardadas no aparelho. Ao entrar na tela "Quero
 * jogar", busca só os jogos que ainda não têm dados (useFetchMissingStats);
 * os já salvos são atualizados pelo botão (todos de uma vez) ou segurando o
 * card de um jogo (só ele, refreshGameStats).
 *
 * O estado fica fora do React para a busca continuar se a tela for fechada.
 * Cada jogo é salvo assim que chega: parar ou fechar o app não perde nada.
 */

// Falhas seguidas que encerram a busca (API fora do ar)
const MAX_FAILURES = 5;
// Intervalo mínimo entre atualizações da tela durante a busca: o andamento é
// frequente; os dados, mais espaçados, para a lista ordenada por eles não
// ficar mudando de lugar o tempo todo
const PROGRESS_MS = 500;
const STATS_MS = 5000;

/**
 * - stats: Map gameId -> campos de getGameProgression + syncedAt
 * - done/total: andamento da busca atual
 * - error: null | "connection" | "key" (por que a última busca parou)
 * - halts: quantas buscas terminaram antes do fim (Parar ou erro); serve para
 *   a busca automática não recomeçar na mesma visita à tela
 */
const EMPTY = { stats: new Map(), loaded: false, running: false, done: 0, total: 0, error: null, halts: 0 };
let state = EMPTY;
const listeners = new Set();
let loading = null;
// Busca em andamento: { stop(error) } ou null
let current = null;

function setState(patch) {
    state = { ...state, ...patch };
    listeners.forEach(l => l());
}

const subscribe = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};

/** Lê o que está salvo no banco (uma vez). */
function loadStats() {
    if (!loading) {
        const mine = getRaGameStats().then(saved => {
            if (loading !== mine) return; // resetGameStats no meio da leitura
            setState({ stats: new Map([...saved, ...state.stats]), loaded: true });
        });
        loading = mine;
    }
    return loading;
}

/** Para a busca na hora, cancelando as requisições (o que já chegou fica salvo). */
export function stopGameStats() {
    current?.stop(null);
}

/** Esquece o que está na memória (chamar ao limpar o banco). */
export function resetGameStats() {
    stopGameStats();
    loading = null;
    setState({ ...EMPTY, halts: state.halts });
}

/**
 * Busca (ou atualiza) os dados dos jogos: primeiro os que ainda não têm,
 * depois do mais antigo para o mais novo (assim, uma atualização
 * interrompida continua de onde parou).
 */
export async function fetchGameStats(gameIds) {
    if (current) return;
    const controller = new AbortController();
    let stats = null, queue = [], total = 0, done = 0, failures = 0, lastProgress = 0, lastStats = Date.now();

    /** Encerra esta busca: `error` undefined = chegou ao fim; null = Parar. */
    const run = {
        stop(error) {
            if (current !== run) return;
            current = null;
            controller.abort();
            setState({
                ...(stats && { stats }),
                running: false, done, total, error: error ?? null,
                halts: state.halts + (error === undefined ? 0 : 1),
            });
        },
    };
    current = run;
    setState({ running: true, done: 0, total: 0, error: null });
    await loadStats();
    if (current !== run) return;

    stats = new Map(state.stats);
    // um jogo atualizado à parte (refreshGameStats) entra também nesta cópia
    run.stats = stats;
    const age = (id) => stats.get(id)?.syncedAt ?? 0;
    queue = [...gameIds].sort((a, b) => age(a) - age(b));
    total = queue.length;
    const publish = () => {
        const now = Date.now();
        if (now - lastProgress < PROGRESS_MS) return;
        lastProgress = now;
        const patch = { done, total };
        if (now - lastStats >= STATS_MS) {
            lastStats = now;
            patch.stats = new Map(stats);
        }
        setState(patch);
    };
    publish();

    // jogos que já voltaram para o fim da fila por causa de um 429
    const retried = new Set();
    const fetchOne = async (id) => {
        try {
            const gameStats = { ...(await getGameProgression(id, { signal: controller.signal })), syncedAt: Date.now() };
            if (current !== run) return;
            await saveRaGameStats(id, gameStats);
            stats.set(id, gameStats);
            failures = 0;
            done++;
            if (current === run) publish();
        } catch (err) {
            if (current !== run) return; // cancelada
            console.warn("[gameStats] falhou", id, err?.message);
            // muitas requisições (mesmo depois das novas tentativas da API):
            // nunca é falha de conexão. O jogo tenta de novo no fim da fila,
            // uma vez; se falhar de novo, fica sem dados até a próxima visita
            if (err?.status === 429) {
                if (!retried.has(id)) {
                    retried.add(id);
                    queue.push(id);
                }
                return;
            }
            failures++;
            if (err?.status === 401) run.stop("key");
            else if (err?.status === 0 || failures >= MAX_FAILURES) run.stop("connection");
        }
    };
    // Um jogo por vez. O RA limita requisições por janela de tempo (sem número
    // publicado): medido, ~2,5 jogos/s tanto com 1 quanto com 2 ao mesmo tempo,
    // e com 2 vêm mais 429. Assim sobram 2 das 3 vagas da fila da API para
    // abrir jogos durante a busca. Um 429 pode pôr jogos no fim da fila
    for (let i = 0; i < queue.length && current === run; i++) await fetchOne(queue[i]);

    // um jogo novo que falhou fica sem dados e é buscado na próxima entrada
    run.stop();
}

/**
 * Atualiza as estatísticas de um jogo só (segurar o card). Não espera a busca
 * de todos: roda à parte. Retorna true se deu certo. Limpar o banco no meio
 * (resetGameStats) descarta o resultado.
 */
export async function refreshGameStats(gameId) {
    try {
        await loadStats();
        const mine = loading;
        const gameStats = { ...(await getGameProgression(gameId)), syncedAt: Date.now() };
        if (loading !== mine) return false;
        await saveRaGameStats(gameId, gameStats);
        if (loading !== mine) return false;
        // a busca de todos, se estiver rodando, republica a cópia dela: entra lá também
        current?.stats?.set(gameId, gameStats);
        setState({ stats: new Map(state.stats).set(gameId, gameStats) });
        return true;
    } catch (err) {
        console.warn("[gameStats] atualizar jogo falhou", gameId, err?.message);
        return false;
    }
}

/** Estado das estatísticas (lê o banco na primeira vez). */
export function useGameStats() {
    useEffect(() => { loadStats(); }, []);
    return useSyncExternalStore(subscribe, () => state);
}

/**
 * Só os dados (Map gameId -> estatísticas). Para a lista: o andamento da busca
 * muda a cada meio segundo, e com useGameStats ela seria toda redesenhada.
 */
export function useGameStatsMap() {
    useEffect(() => { loadStats(); }, []);
    return useSyncExternalStore(subscribe, () => state.stats);
}

/**
 * Busca sozinho os jogos de `gameIds` que ainda não têm dados salvos, ao
 * entrar na tela e quando aparecem jogos novos na lista. Se uma busca for
 * parada ou falhar durante a visita, nada recomeça até a próxima entrada; um
 * jogo que falhou sozinho também só é tentado de novo na próxima. `visit`
 * muda a cada entrada (a tela continua montada entre uma e outra); null = a
 * tela só foi preparada em segundo plano, ainda não busca nada.
 */
export function useFetchMissingStats(gameIds, visit) {
    const stats = useGameStatsMap();
    const loaded = useSyncExternalStore(subscribe, () => state.loaded);
    const running = useSyncExternalStore(subscribe, () => state.running);
    const halts = useSyncExternalStore(subscribe, () => state.halts);
    const tried = useRef(new Set());
    const haltsOnEntry = useRef(null);
    const lastVisit = useRef(visit);
    useEffect(() => {
        if (visit === null) return;
        if (lastVisit.current !== visit) {
            lastVisit.current = visit;
            tried.current = new Set();
            haltsOnEntry.current = null;
        }
        if (haltsOnEntry.current === null) {
            haltsOnEntry.current = state.halts;
            // aviso de erro de uma visita anterior
            if (!state.running && state.error) setState({ error: null });
        }
        if (!loaded || running || halts !== haltsOnEntry.current) return;
        const missing = gameIds.filter(id => !stats.has(id) && !tried.current.has(id));
        if (missing.length === 0) return;
        missing.forEach(id => tried.current.add(id));
        fetchGameStats(missing);
    }, [gameIds, stats, loaded, running, halts, visit]);
}
