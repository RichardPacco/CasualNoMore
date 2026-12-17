import { useEffect, useRef, useSyncExternalStore } from "react";
import { getGameProgression } from "@/src/api/retroachievements";
import { getRaGameStats, saveRaGameStats } from "@/src/database/raDb";

/**
 * Estatísticas dos jogos do RA (tempos de mastery e de zerar, jogadores,
 * RetroPoints, perdíveis, conquista mais rara; ver getGameProgression), uma
 * requisição por jogo, guardadas no aparelho. Ao entrar na tela "Quero
 * jogar", busca só os jogos que ainda não têm dados (useFetchMissingStats);
 * os já salvos só são atualizados pelo botão, todos de uma vez.
 *
 * O estado fica fora do React para a busca continuar se a tela for fechada.
 * Cada jogo é salvo assim que chega: parar ou fechar o app não perde nada.
 */

// Menos que as 3 vagas da fila da API, para sobrar uma para abrir jogos
const WORKERS = 2;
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
 */
let state = { stats: new Map(), loaded: false, running: false, done: 0, total: 0, error: null };
const listeners = new Set();
let cancelled = false;
let loading = null;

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
    loading ??= getRaGameStats().then(saved => {
        setState({ stats: new Map([...saved, ...state.stats]), loaded: true });
    });
    return loading;
}

/** Para a busca (o que já chegou fica salvo). */
export function stopGameStats() {
    cancelled = true;
}

/**
 * Busca (ou atualiza) os dados dos jogos: primeiro os que ainda não têm,
 * depois do mais antigo para o mais novo (assim, uma atualização
 * interrompida continua de onde parou).
 */
export async function fetchGameStats(gameIds) {
    if (state.running) return;
    cancelled = false;
    setState({ running: true, done: 0, total: 0, error: null });
    await loadStats();

    const stats = new Map(state.stats);
    const age = (id) => stats.get(id)?.syncedAt ?? 0;
    const queue = [...gameIds].sort((a, b) => age(a) - age(b));

    let next = 0, done = 0, failures = 0, error = null, lastProgress = 0, lastStats = Date.now();
    const publish = () => {
        const now = Date.now();
        if (now - lastProgress < PROGRESS_MS) return;
        lastProgress = now;
        const patch = { done, total: queue.length };
        if (now - lastStats >= STATS_MS) {
            lastStats = now;
            patch.stats = new Map(stats);
        }
        setState(patch);
    };
    publish();

    const worker = async () => {
        while (next < queue.length && !cancelled && !error) {
            const id = queue[next++];
            try {
                const gameStats = { ...(await getGameProgression(id)), syncedAt: Date.now() };
                await saveRaGameStats(id, gameStats);
                stats.set(id, gameStats);
                failures = 0;
                done++;
                publish();
            } catch (err) {
                console.warn("[gameStats] falhou", id, err?.message);
                failures++;
                if (err?.status === 401) error = "key";
                else if (err?.status === 0 || failures >= MAX_FAILURES) error ??= "connection";
            }
        }
    };
    await Promise.all(Array.from({ length: WORKERS }, worker));

    // um jogo novo que falhou fica sem dados e é buscado na próxima entrada
    setState({ stats, running: false, done, total: queue.length, error });
}

/** Estado das estatísticas (lê o banco na primeira vez). */
export function useGameStats() {
    useEffect(() => { loadStats(); }, []);
    return useSyncExternalStore(subscribe, () => state);
}

/**
 * Busca sozinho os jogos de `gameIds` que ainda não têm dados salvos, ao
 * entrar na tela e quando aparecem jogos novos na lista. Cada jogo é tentado
 * uma vez por visita: parar a busca ou ficar sem internet não a reinicia até
 * a próxima entrada.
 */
export function useFetchMissingStats(gameIds) {
    const { stats, loaded, running } = useGameStats();
    const tried = useRef(new Set());
    useEffect(() => {
        if (!loaded || running) return;
        const missing = gameIds.filter(id => !stats.has(id) && !tried.current.has(id));
        if (missing.length === 0) return;
        missing.forEach(id => tried.current.add(id));
        fetchGameStats(missing);
    }, [gameIds, stats, loaded, running]);
}
