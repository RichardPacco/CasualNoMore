/** Busca das estatísticas (gameStats.js) com API e banco falsos e React real. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { mount } = require("./helpers/react");
const { load } = require("./helpers/load");

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const range = (n) => Array.from({ length: n }, (_, i) => i + 1);
const apiError = (status) => Object.assign(new Error(`HTTP ${status}`), { status });

test.before(() => { console.warn = () => { }; }); // falhas provocadas de propósito

/** Um app novo: `saved` = banco, `api` e `save` = comportamento de cada chamada. */
function setup({ saved = [], api = async () => ({ players: 1 }), save = async () => { } } = {}) {
    const env = { calls: [], db: new Map(saved), inFlight: 0, maxInFlight: 0, api, state: null };
    const stats = load("src/platforms/ra/gameStats.js", {
        "@/src/api/retroachievements": {
            getGameProgression: async (id) => {
                env.calls.push(id);
                env.maxInFlight = Math.max(env.maxInFlight, ++env.inFlight);
                try {
                    await sleep(3);
                    return await env.api(id);
                } finally {
                    env.inFlight--;
                }
            },
        },
        "@/src/database/raDb": {
            getRaGameStats: async () => new Map(env.db),
            saveRaGameStats: async (id, s) => { await save(id); env.db.set(id, s); },
        },
    });
    Object.assign(env, stats);

    const Screen = ({ ids, visit }) => { stats.useFetchMissingStats(ids, visit); return null; };
    const Observer = () => { env.state = stats.useGameStats(); return null; };
    mount(Observer, {});
    /** Abre a tela "Quero jogar" com esses jogos. */
    env.enter = (ids, visit) => {
        const view = mount(Screen, { ids, visit });
        return { leave: view.unmount, show: (next, nextVisit = visit) => view.update({ ids: next, visit: nextVisit }) };
    };
    /** Espera a busca andar `n` requisições. */
    env.untilCalls = async (n) => { while (env.calls.length < n) await sleep(1); };
    /** Espera a busca terminar (precisa já ter começado). */
    env.untilIdle = async () => {
        await sleep(20);
        while (env.state.running) await sleep(2);
        await sleep(20);
    };
    /** Garante que nenhuma requisição nova começa. */
    env.assertQuiet = async () => {
        await sleep(20);
        const before = env.calls.length;
        await sleep(80);
        assert.equal(env.calls.length, before, "não deveria buscar mais nada");
        assert.equal(env.state.running, false);
    };
    return env;
}
const savedGames = (n) => range(n).map(id => [id, { syncedAt: 1 }]);

test("ao entrar, busca só os jogos sem dados, um por vez", async () => {
    const env = setup({ saved: savedGames(2) });
    env.enter(range(6));
    await env.untilCalls(1);
    await env.untilIdle();
    assert.deepEqual([...env.calls].sort(), [3, 4, 5, 6]);
    assert.equal(env.maxInFlight, 1);
    assert.equal(env.state.stats.size, 6);
    assert.equal(env.state.error, null);
});

test("com tudo salvo não busca nada; o botão atualiza todos, do mais antigo", async () => {
    const env = setup({ saved: [[1, { syncedAt: 30 }], [2, { syncedAt: 10 }], [3, { syncedAt: 20 }]] });
    env.enter([1, 2, 3]);
    await env.assertQuiet();
    assert.equal(env.calls.length, 0);
    await env.fetchGameStats([1, 2, 3]);
    assert.deepEqual(env.calls, [2, 3, 1]);
});

test("duas buscas ao mesmo tempo não duplicam requisições", async () => {
    const env = setup();
    await Promise.all([env.fetchGameStats(range(8)), env.fetchGameStats(range(8))]);
    assert.equal(env.calls.length, 8);
});

test("Parar mantém o que chegou; a próxima visita continua sem repetir", async () => {
    const env = setup();
    const visit = env.enter(range(40));
    await env.untilCalls(10);
    env.stopGameStats();
    await env.assertQuiet();
    assert.ok(env.db.size > 0 && env.db.size < 40);
    const kept = env.db.size;
    visit.leave();
    env.calls.length = 0;
    env.enter(range(40));
    await env.untilIdle();
    assert.equal(env.db.size, 40);
    assert.equal(env.calls.length, 40 - kept);
});

test("sair, voltar com a busca andando e Parar: não recomeça", async () => {
    const env = setup();
    env.enter(range(60)).leave();
    await sleep(5);
    const first = env.enter(range(60));
    await env.untilCalls(6);
    first.leave();
    env.enter(range(60));
    await env.untilCalls(12);
    env.stopGameStats();
    await env.assertQuiet();
});

test("lista cresce durante a busca: busca os novos no fim, mas não depois de Parar", async () => {
    const env = setup();
    let visit = env.enter(range(10));
    await env.untilCalls(2);
    visit.show([...range(10), 101]);
    await env.untilIdle();
    assert.ok(env.calls.includes(101));

    const stopped = setup();
    visit = stopped.enter(range(60));
    await stopped.untilCalls(6);
    visit.show([...range(60), 101]);
    await sleep(10);
    stopped.stopGameStats();
    await stopped.assertQuiet();
    assert.ok(!stopped.calls.includes(101));
});

test("sem internet: para, avisa e só continua na próxima visita", async () => {
    const env = setup();
    const visit = env.enter(range(40));
    await env.untilCalls(8);
    env.api = async () => { throw apiError(0); };
    await env.untilIdle();
    assert.equal(env.state.error, "connection");
    env.api = async () => ({});
    await env.assertQuiet();
    visit.leave();
    env.enter(range(40));
    await env.untilIdle();
    assert.equal(env.db.size, 40);
    assert.equal(env.state.error, null);
});

test("aviso de erro antigo some na próxima visita, mesmo sem nada a buscar", async () => {
    const env = setup({ saved: savedGames(3) });
    const visit = env.enter(range(3));
    await sleep(20);
    env.api = async () => { throw apiError(0); };
    await env.fetchGameStats(range(3));
    await sleep(10);
    assert.equal(env.state.error, "connection");
    visit.leave();
    env.enter(range(3));
    await sleep(20);
    assert.equal(env.state.error, null);
});

test("key recusada para na hora; 5 falhas seguidas também, 4 não", async () => {
    const key = setup({ api: async () => { throw apiError(401); } });
    key.enter(range(20));
    await key.untilIdle();
    assert.equal(key.state.error, "key");
    assert.ok(key.calls.length <= 2);

    const down = setup({ api: async () => { throw apiError(500); } });
    down.enter(range(50));
    await down.untilIdle();
    assert.equal(down.state.error, "connection");
    assert.ok(down.calls.length >= 5 && down.calls.length <= 6);

    const flaky = setup({ api: async (id) => { if (id % 5) throw apiError(500); return {}; } });
    await flaky.fetchGameStats(range(30));
    await sleep(10);
    assert.equal(flaky.state.error, null);
    assert.equal(flaky.calls.length, 30);
});

test("requisição que nunca responde: Parar libera e a próxima visita busca", async () => {
    const env = setup({ api: () => new Promise(() => { }) });
    const visit = env.enter(range(5));
    await env.untilCalls(1);
    env.stopGameStats();
    await sleep(10);
    assert.equal(env.state.running, false);
    visit.leave();
    env.api = async () => ({});
    env.enter(range(5));
    await env.untilIdle();
    assert.equal(env.db.size, 5);
});

test("limpar o banco esquece a memória, mesmo com a busca andando", async () => {
    const env = setup();
    let visit = env.enter(range(5));
    await env.untilIdle();
    visit.leave();
    env.resetGameStats();
    env.db.clear();
    env.calls.length = 0;
    visit = env.enter(range(5));
    await env.untilCalls(2);
    visit.leave();
    env.resetGameStats();
    await env.assertQuiet();
    assert.equal(env.state.stats.size, 0);
    env.db.clear();
    env.calls.length = 0;
    env.enter(range(5));
    await env.untilIdle();
    assert.equal(env.calls.length, 5);
});

test("falha do banco não é falha de conexão", { todo: "hoje aparece como falha de conexão" }, async () => {
    const env = setup({ save: async () => { throw new Error("SQLite"); } });
    env.enter(range(20));
    await env.untilIdle();
    assert.notEqual(env.state.error, "connection");
});

test("tela que continua montada: preparada em segundo plano não busca; cada visita recomeça", async () => {
    const env = setup();
    const screen = env.enter(range(40), null);
    await sleep(60);
    assert.equal(env.calls.length, 0);

    screen.show(range(40), 1); // entrou
    await env.untilCalls(10);
    env.stopGameStats();
    await env.assertQuiet();
    screen.show(range(40), 1); // mesma visita: Parar continua valendo
    await env.assertQuiet();

    screen.show(range(40), 2); // saiu e entrou de novo
    await env.untilIdle();
    assert.equal(env.db.size, 40);

    screen.show(range(45), null); // fora da aba, a lista cresceu (ex.: mostrar hacks)
    await env.assertQuiet();
    screen.show(range(45), 3);
    await env.untilIdle();
    assert.equal(env.db.size, 45);
});

test("segurar um card: atualiza só aquele jogo, mesmo já salvo; falha não apaga o salvo", async () => {
    let fail = false;
    const env = setup({
        saved: savedGames(3),
        api: async (id) => { if (fail) throw new Error("rede"); return { players: id * 10 }; },
    });
    env.enter([1, 2, 3]);
    await env.assertQuiet();
    assert.equal(await env.refreshGameStats(2), true);
    assert.deepEqual(env.calls, [2]);
    assert.equal(env.db.get(2).players, 20);
    assert.equal(env.state.stats.get(2).players, 20);
    fail = true;
    assert.equal(await env.refreshGameStats(3), false);
    assert.deepEqual(env.state.stats.get(3), { syncedAt: 1 });
});

test("segurar um card durante a busca de todos: o valor novo não volta ao antigo", async () => {
    const env = setup({
        saved: savedGames(3),
        api: async (id) => { if (id === 2) await sleep(80); return { players: id * 100 }; },
    });
    const all = env.fetchGameStats([1, 2]);
    await env.untilCalls(2);
    assert.equal(await env.refreshGameStats(3), true);
    await all;
    assert.equal(env.state.stats.get(3).players, 300);
    assert.equal(env.state.stats.get(2).players, 200);
});

test("429 não é falha de conexão: o jogo tenta de novo no fim da fila", async () => {
    const tried = new Map();
    const env = setup({
        api: async (id) => {
            tried.set(id, (tried.get(id) ?? 0) + 1);
            if (tried.get(id) === 1) throw apiError(429); // todo jogo leva um 429 na primeira vez
            return { players: 1 };
        },
    });
    env.enter(range(8));
    await env.untilCalls(1);
    await env.untilIdle();
    assert.equal(env.state.error, null);
    assert.equal(env.state.stats.size, 8);
    assert.equal(env.state.total, 8);
    assert.equal(env.calls.length, 16);
});

test("429 repetido no fim da fila não vira erro de conexão", async () => {
    const env = setup({ api: async () => { throw apiError(429); } });
    env.enter(range(8));
    await env.untilCalls(1);
    await env.untilIdle();
    assert.equal(env.state.error, null); // não para com "sem conexão"
    assert.equal(env.calls.length, 16); // cada jogo: 1 vez + 1 no fim da fila
    assert.equal(env.state.stats.size, 0);
});
