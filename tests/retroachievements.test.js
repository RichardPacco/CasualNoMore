const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");

const { getGameProgression } = load("src/api/retroachievements.js", {
    "@/src/config/apiKeyStore": { getApiKey: () => "FAKE" },
});

const FULL = {
    NumDistinctPlayers: 200,
    MedianTimeToMaster: 18000, TimesUsedInMasteryMedian: 12,
    MedianTimeToBeatHardcore: 7200, TimesUsedInHardcoreBeatMedian: 3,
    Achievements: {
        1: { NumAwarded: 100, TrueRatio: 10, Type: "progression" },
        2: { NumAwarded: 5, TrueRatio: 40, Type: "missable" },
        3: { NumAwarded: 50, TrueRatio: 20, Type: null },
    },
};
const NO_DATA = {
    masterySeconds: null, masterySamples: 0, beatSeconds: null, beatSamples: 0,
    players: null, retroPoints: null, missable: null, rarestPercent: null,
};

let calls = 0;
const realFetch = global.fetch;
const realSetTimeout = global.setTimeout;
test.beforeEach(() => {
    calls = 0;
    // as esperas entre tentativas (1 s, 2 s, 4 s) e o tempo limite (30 s) encurtados
    global.setTimeout = (fn, ms, ...args) => realSetTimeout(fn, ms / 1000, ...args);
});
test.afterEach(() => {
    global.fetch = realFetch;
    global.setTimeout = realSetTimeout;
});

/** Servidor falso. status 0 = sem rede; body undefined = não é JSON. */
function serve(status, body) {
    global.fetch = async () => {
        calls++;
        if (status === 0) throw new Error("Network request failed");
        return {
            status, ok: status < 300, headers: { get: () => null },
            json: async () => { if (body === undefined) throw new SyntaxError("html"); return body; },
        };
    };
}
/** Servidor que nunca responde (só termina se a chamada for cancelada). */
function serveNothing() {
    global.fetch = (url, { signal }) => {
        calls++;
        return new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("Aborted"))));
    };
}
const fails = (status) => assert.rejects(getGameProgression(1), (err) => err.status === status);

test("getGameProgression: calcula os campos a partir da resposta", async () => {
    const expected = {
        masterySeconds: 18000, masterySamples: 12, beatSeconds: 7200, beatSamples: 3,
        players: 200, retroPoints: 70, missable: 1, rarestPercent: 2.5,
    };
    serve(200, FULL);
    assert.deepEqual(await getGameProgression(1), expected);
    serve(200, { ...FULL, Achievements: Object.values(FULL.Achievements) });
    assert.deepEqual(await getGameProgression(1), expected);
});

test("getGameProgression: ninguém masterizou, raridade acima de 100%", async () => {
    serve(200, { ...FULL, MedianTimeToMaster: 0, TimesUsedInMasteryMedian: 0 });
    assert.equal((await getGameProgression(1)).masterySeconds, null);
    serve(200, { ...FULL, NumDistinctPlayers: 2 });
    assert.equal((await getGameProgression(1)).rarestPercent, 100);
});

test("getGameProgression: 404 e set vazio viram null, não zero", async () => {
    serve(404, {});
    assert.deepEqual(await getGameProgression(1), NO_DATA);
    serve(200, { NumDistinctPlayers: 0, Achievements: [] });
    assert.deepEqual(await getGameProgression(1), NO_DATA);
});

test("getGameProgression: resposta 200 em outro formato é erro", async () => {
    for (const body of [undefined, null, { message: "erro" }]) {
        serve(200, body);
        await fails(200);
    }
});

test("raFetch: key recusada não tenta de novo; 429, 5xx e sem rede tentam 4 vezes", async () => {
    for (const status of [401, 403]) {
        serve(status, {}); calls = 0;
        await fails(401);
        assert.equal(calls, 1);
    }
    for (const status of [429, 500, 0]) {
        serve(status, {}); calls = 0;
        await fails(status);
        assert.equal(calls, 4);
    }
});

test("raFetch: resposta que nunca chega termina por tempo limite", async () => {
    serveNothing();
    await fails(0);
    assert.equal(calls, 4);
});

test("raFetch: cancelar termina na hora, sem novas tentativas, e libera a fila", async () => {
    global.setTimeout = realSetTimeout;
    serveNothing();
    const controller = new AbortController();
    const pending = Array.from({ length: 3 }, () => getGameProgression(1, { signal: controller.signal }));
    realSetTimeout(() => controller.abort(), 10);
    for (const p of pending) await assert.rejects(p);
    assert.equal(calls, 3);
    serve(200, FULL); // as 3 vagas estavam ocupadas
    assert.equal((await getGameProgression(1)).players, 200);
});
