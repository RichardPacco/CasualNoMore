const test = require("node:test");
const assert = require("node:assert/strict");
const { openTestDb, sqlite } = require("./helpers/db");

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const row = (gameId) => ({
    gameId, title: `~Hack~ Jogo ${gameId}`, consoleId: 7, consoleName: "NES", imageIcon: "/i.png", points: 10, maxPossible: 5,
});
const rows = (n, from = 1) => Array.from({ length: n }, (_, i) => row(from + i));

test("Quero jogar no banco", { skip: !sqlite && "precisa do node:sqlite" }, async (t) => {
    t.mock.method(console, "log", () => { });

    await t.test("grava mais de um lote e lê igual, por conta", async () => {
        const { raDb } = openTestDb();
        await raDb.saveWantToPlay("A", rows(756));
        await raDb.saveWantToPlay("B", rows(2));
        assert.equal(await raDb.countWantToPlay("A"), 756);
        assert.equal(await raDb.countWantToPlay("B"), 2);
        const saved = await raDb.getWantToPlay("A");
        assert.deepEqual({ ...saved.find(r => r.gameId === 756) }, row(756));
    });

    await t.test("gravar de novo troca a lista; jogo repetido não quebra", async () => {
        const { raDb } = openTestDb();
        await raDb.saveWantToPlay("A", rows(150));
        await raDb.saveWantToPlay("A", [row(200), row(201), row(200)]);
        assert.deepEqual((await raDb.getWantToPlay("A")).map(r => r.gameId), [200, 201]);
        await raDb.saveWantToPlay("A", []);
        assert.equal(await raDb.countWantToPlay("A"), 0);
    });

    await t.test("se a gravação falhar, a lista anterior fica", async () => {
        const { raDb } = openTestDb();
        t.mock.method(console, "error", () => { });
        await raDb.saveWantToPlay("A", rows(3));
        await raDb.saveWantToPlay("A", [...rows(100, 10), { ...row(1), title: {} }]);
        assert.equal(await raDb.countWantToPlay("A"), 3);
    });

    await t.test("clearDB apaga a lista, e dá para gravar de novo", async () => {
        const { db, raDb } = openTestDb();
        await raDb.saveWantToPlay("A", rows(3));
        await db.clearDB();
        assert.equal(await raDb.countWantToPlay("A"), 0);
        await raDb.saveWantToPlay("A", rows(1));
        assert.equal(await raDb.countWantToPlay("A"), 1);
    });

    await t.test("ler durante a gravação não vê a lista pela metade", async () => {
        const { raDb } = openTestDb({ delay: 1 });
        await raDb.saveWantToPlay("A", rows(756));
        for (const wait of [0, 3, 6, 10, 15]) {
            const saving = raDb.saveWantToPlay("A", rows(756));
            await sleep(wait);
            const [list, count] = await Promise.all([raDb.getWantToPlay("A"), raDb.countWantToPlay("A")]);
            assert.deepEqual([list.length, count], [756, 756], `leitura após ${wait} ms`);
            await saving;
        }
    });

    await t.test("clearDB no meio de uma gravação: nada volta", async () => {
        const { db, raDb } = openTestDb({ delay: 1 });
        t.mock.method(console, "error", () => { });
        const games = Array.from({ length: 30 }, (_, i) => ({ GameID: i + 1, Title: "x" }));
        await raDb.saveRaProgressBatch("A", games);
        const saving = raDb.saveRaProgressBatch("A", games).catch(() => { });
        await sleep(15);
        await db.clearDB();
        await saving;
        assert.equal((await raDb.getAllRaGames("A")).length, 0);
    });

    await t.test("clearDB avisa quando não consegue limpar", async () => {
        const { db, raDb, conn } = openTestDb();
        t.mock.method(console, "error", () => { });
        await raDb.saveWantToPlay("A", rows(3));
        const run = conn.runAsync;
        conn.runAsync = async () => { throw new Error("database table is locked"); };
        await assert.rejects(db.clearDB(), /locked/);
        conn.runAsync = run;
        assert.equal(await raDb.countWantToPlay("A"), 3);
    });
});
