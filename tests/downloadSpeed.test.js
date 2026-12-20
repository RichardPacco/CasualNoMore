/** Velocidade de download da Steam (downloadSpeed.js), fila contínua (pool.js) e 429 na API da Steam. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

test("velocidade: limites por modo; 429 volta para o normal até escolher de novo", () => {
    const speed = load("src/utils/downloadSpeed.js");
    assert.equal(speed.downloadLimit(), 5);
    speed.setDownloadSpeed("turbo");
    assert.equal(speed.downloadLimit(), 20);
    speed.setDownloadSpeed("unlimited");
    assert.equal(speed.downloadLimit(), 64);

    let warned = 0;
    speed.onThrottled(() => warned++);
    speed.reportThrottled();
    speed.reportThrottled();
    assert.equal(warned, 1); // avisa uma vez
    assert.deepEqual(speed.getDownloadSpeed(), { speed: "unlimited", throttled: true, effective: "normal" });
    assert.equal(speed.downloadLimit(), 5);
    // o mesmo objeto enquanto nada muda (o useSyncExternalStore depende disso)
    assert.equal(speed.getDownloadSpeed(), speed.getDownloadSpeed());

    speed.setDownloadSpeed("unlimited"); // escolher de novo desfaz o recuo
    assert.equal(speed.getDownloadSpeed().effective, "unlimited");
    speed.setDownloadSpeed("nada"); // valor salvo estranho: normal
    assert.equal(speed.getDownloadSpeed().effective, "normal");
    speed.reportThrottled(); // no normal não há para onde voltar
    assert.equal(warned, 1);
    assert.equal(speed.nextDownloadSpeed("unlimited"), "normal");
});

test("fila contínua: respeita o limite, não espera o mais lento e continua depois de erro", async () => {
    const { runPool } = load("src/utils/pool.js");
    let inFlight = 0, max = 0, failed = false;
    const order = [];
    // o lento só termina depois dos rápidos: num lote ele travaria a fila
    // (a espera máxima evita o teste ficar preso se isso acontecer)
    let openGate;
    const gate = new Promise(resolve => { openGate = resolve; setTimeout(resolve, 2000); });
    await runPool(["lento", "a", "b", "c", "d", "e"], async (item) => {
        max = Math.max(max, ++inFlight);
        try {
            if (item === "lento") await gate;
            else await sleep(1);
            if (item === "a" && !failed) { failed = true; throw new Error("falha"); }
            order.push(item);
            if (order.length === 4) openGate();
        } finally {
            inFlight--;
        }
    }, { limit: () => 2 });
    assert.equal(max, 2);
    assert.deepEqual(order, ["b", "c", "d", "e", "lento"]);
});

test("fila contínua: o limite muda no meio e o cancelamento para de começar novos", async () => {
    const { runPool } = load("src/utils/pool.js");
    let limit = 1, inFlight = 0, max = 0, started = 0, cancelled = false;
    const items = Array.from({ length: 20 }, (_, i) => i);
    await runPool(items, async () => {
        started++;
        if (started === 3) limit = 4;
        max = Math.max(max, ++inFlight);
        await sleep(2);
        inFlight--;
        if (started >= 10) cancelled = true;
    }, { limit: () => limit, isCancelled: () => cancelled });
    assert.equal(max, 4);
    assert.ok(started < 20);
    assert.equal(await runPool([], async () => { }, { limit: () => 3 }), undefined); // vazia termina
});

test("Steam: 429 espera, tenta de novo e volta a velocidade para o normal", async (t) => {
    const speed = load("src/utils/downloadSpeed.js");
    const steam = load("src/api/steam.js", {
        "@/src/config/apiKeyStore": { getApiKey: () => "FAKE" },
        "@/src/i18n/langStore": { steamLangCode: () => "english" },
        "@/src/utils/cdn": { storeAssetUrl: () => null },
        "@/src/utils/downloadSpeed": speed,
    });
    const realFetch = global.fetch;
    const realSetTimeout = global.setTimeout;
    t.after(() => { global.fetch = realFetch; global.setTimeout = realSetTimeout; });
    global.setTimeout = (fn, ms, ...args) => realSetTimeout(fn, ms / 1000, ...args);

    speed.setDownloadSpeed("unlimited");
    let calls = 0;
    const respond = (status) => ({ status, ok: status < 300, headers: { get: () => null }, json: async () => ({ response: { players: [{ steamid: "1" }] } }) });
    global.fetch = async () => (++calls === 1 ? respond(429) : respond(200));
    assert.deepEqual(await steam.getPlayerSummary("1"), { steamid: "1" });
    assert.equal(calls, 2);
    assert.equal(speed.getDownloadSpeed().effective, "normal");

    // 429 sempre: desiste depois das novas tentativas
    calls = 0;
    global.fetch = async () => { calls++; return respond(429); };
    await assert.rejects(steam.getPlayerSummary("1"), /HTTP 429/);
    assert.equal(calls, 3);
});
