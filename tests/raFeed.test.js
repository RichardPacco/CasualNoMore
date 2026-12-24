/** Mural do RA: regras de busca (cursores), montagem das linhas e banco. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");
const { openTestDb, sqlite } = require("./helpers/db");

const feed = load("src/utils/raFeed.js", { "@/src/utils/raDate": load("src/utils/raDate.js") });
const { FEED_WINDOW, FEED_OVERLAP, FEED_AHEAD, RA_START } = feed;

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = new Date(2026, 11, 23, 15, 0).getTime();
/** A conta `owner` passa a seguir `ulids` (o mural só grava quem é seguido). */
const follow = (raDb, owner, ulids) =>
    raDb.saveRaFriends(owner, ulids.map(u => ({ ulid: u, user: u, points: 1, following: true, follower: false })));
const unlock = (userUlid, achievementId, date, extra = {}) => ({ userUlid, achievementId, date, hardcore: true, title: `a${achievementId}`, ...extra });

test("mural: converte o item da API e descarta o inválido", () => {
    const u = feed.mapUnlock({
        Date: "2026-12-23 12:30:00", HardcoreMode: 0, AchievementID: "42", Title: "T", Description: "D",
        BadgeName: "123", Points: "5", Type: "missable", GameID: "7", GameTitle: "G", GameIcon: "/Images/1.png", ConsoleName: "NES",
    }, "U1");
    assert.equal(u.date, Date.UTC(2026, 11, 23, 12, 30));
    assert.equal(u.hardcore, false);
    assert.equal(u.achievementId, 42);
    assert.equal(u.points, 5);
    assert.equal(u.gameId, 7);
    assert.equal(u.userUlid, "U1");
    assert.equal(feed.mapUnlock({ HardcoreMode: 1, AchievementID: 1 }, "U1"), null);
    assert.equal(feed.mapUnlock({ ...{ Date: "2026-12-23 12:30:00", AchievementID: 9 }, HardcoreMode: 1 }, "U1").hardcore, true);
});

test("mural: atualizar busca só quem mudou os pontos, a partir do último período", () => {
    const { FEED_CATCH_UP } = feed;
    const floor = NOW - 20 * 24 * HOUR;
    const cursors = new Map([
        ["A", { newest: NOW - 2 * HOUR, oldest: floor, points: null }],
        ["B", { newest: NOW - 5 * HOUR, oldest: floor, points: "10/0" }],
        ["C", { newest: NOW - 5 * HOUR, oldest: floor, points: "4/0" }],
    ]);
    const users = [{ ulid: "A", points: null }, { ulid: "B", points: "10/0" }, { ulid: "C", points: "5/0" }, { ulid: "D", points: "1/0" }];
    const reqs = feed.planRefresh(cursors, users, NOW);
    assert.deepEqual(reqs, [
        { ulid: "A", from: NOW - 2 * HOUR - FEED_OVERLAP, to: NOW + FEED_AHEAD, newest: NOW, points: null }, // a conta: sempre
        // B: mesmos pontos, sem chamada
        { ulid: "C", from: NOW - 5 * HOUR - FEED_OVERLAP, to: NOW + FEED_AHEAD, newest: NOW, points: "5/0" },
        { ulid: "D", from: floor, to: NOW + FEED_AHEAD, newest: NOW, points: "1/0" }, // novo: desde o piso, sem buraco
    ]);
    // force (lista de amigos não veio): busca todo mundo
    assert.equal(feed.planRefresh(cursors, users, NOW, { force: true }).length, 4);
    // ninguém buscado ainda: a última janela
    assert.deepEqual(feed.planRefresh(new Map(), [{ ulid: "A", points: null }], NOW), [{ ulid: "A", from: NOW - FEED_WINDOW, to: NOW + FEED_AHEAD, newest: NOW, points: null }]);
    // período buscado menor que a margem: completa até a margem
    const fresh = new Map([["A", { newest: NOW, oldest: NOW - 60 * 1000 }], ["B", { newest: NOW, oldest: NOW - 60 * 1000 }]]);
    assert.equal(feed.planRefresh(fresh, [{ ulid: "A", points: null }, { ulid: "B", points: null }], NOW)[0].from, NOW - FEED_OVERLAP);
    // piso muito antigo: quem entra busca no máximo FEED_CATCH_UP (o piso sobe e a rolagem completa)
    const deep = new Map([["A", { newest: NOW, oldest: NOW - 400 * 24 * HOUR }]]);
    assert.deepEqual(feed.planRefresh(deep, [{ ulid: "A", points: null }, { ulid: "D", points: "1/0" }], NOW)[1], { ulid: "D", from: NOW - FEED_CATCH_UP, to: NOW + FEED_AHEAD, newest: NOW, points: "1/0" });
    // voltou a ser seguido, com um período velho acima do piso dos outros: completa o buraco
    const stale = new Map([["A", { newest: NOW, oldest: floor }], ["B", { newest: NOW - 3 * 24 * HOUR, oldest: NOW - 5 * 24 * HOUR, points: "1/0" }]]);
    assert.deepEqual(feed.planRefresh(stale, [{ ulid: "A", points: null }, { ulid: "B", points: "1/0" }], NOW)[1], { ulid: "B", from: floor, to: NOW + FEED_AHEAD, newest: NOW, points: "1/0" });
    assert.equal(feed.pointsKey({ points: 10, softcore: 2 }), "10/2");
});

test("mural: rolar busca a janela anterior ao piso, só de quem falta", () => {
    const floor = NOW - FEED_WINDOW;
    const cursors = new Map([
        ["A", { newest: NOW, oldest: floor - FEED_WINDOW }], // já tem a próxima janela
        ["B", { newest: NOW, oldest: floor }],
    ]);
    assert.deepEqual(feed.planOlder(cursors, ["A", "B", "C"]), [{ ulid: "B", from: floor - FEED_WINDOW, to: floor }]);
    assert.deepEqual(feed.planOlder(new Map(), ["A"]), []);
    // não passa do começo do RA, e aí acabou
    const old = new Map([["A", { newest: NOW, oldest: RA_START + HOUR }]]);
    assert.deepEqual(feed.planOlder(old, ["A"]), [{ ulid: "A", from: RA_START, to: RA_START + HOUR }]);
    assert.equal(feed.feedExhausted(old, ["A"]), false);
    assert.equal(feed.feedExhausted(new Map([["A", { newest: NOW, oldest: RA_START }]]), ["A"]), true);
});

test("mural: linhas por dia e por pessoa, sem repetir o dono em sequência", () => {
    const today = new Date(2026, 11, 23, 12).getTime();
    const yesterday = new Date(2026, 11, 22, 20).getTime();
    const cursors = new Map([["A", { newest: NOW, oldest: yesterday - HOUR }], ["B", { newest: NOW, oldest: yesterday - HOUR }]]);
    const list = [
        unlock("A", 1, today),
        unlock("A", 2, today - HOUR),
        unlock("B", 3, today - 2 * HOUR),
        unlock("A", 4, today - 3 * HOUR),
        unlock("A", 5, yesterday),
        unlock("A", 5, yesterday), // repetida
        unlock("Z", 6, today), // não seguida mais
        unlock("B", 7, yesterday - 2 * HOUR), // abaixo do piso
    ];
    const rows = feed.buildFeedRows(list, cursors, ["A", "B"]);
    assert.deepEqual(rows.map(r => r.kind === "unlock" ? `${r.achievementId}${r.last ? "." : ""}` : r.kind === "owner" ? r.userUlid : "day"), [
        "day", "A", "1", "2.", "B", "3.", "A", "4.",
        "day", "A", "5.",
    ]);
});

test("mural: rótulo do dia", () => {
    const tr = (k) => ({ feedToday: "Hoje", feedYesterday: "Ontem" })[k];
    assert.equal(feed.feedDayLabel(NOW - HOUR, { now: NOW, tr, language: "pt" }), "Hoje");
    assert.equal(feed.feedDayLabel(NOW - 24 * HOUR, { now: NOW, tr, language: "pt" }), "Ontem");
    assert.equal(feed.feedDayLabel(new Date(2026, 11, 1).getTime(), { now: NOW, tr, language: "pt" }), "1 de dezembro");
    assert.match(feed.feedDayLabel(new Date(2025, 11, 1).getTime(), { now: NOW, tr, language: "en" }), /2025/);
});

/** Uma gravação de busca (recordFeedFetch) com período [from, newest]. */
const record = (raDb, owner, user, from, newest, extra = {}) =>
    raDb.recordFeedFetch(owner, user, { from, newest, ...extra });

test("mural (banco): a busca grava conquistas e período juntos e lê só quem aparece", { skip: !sqlite && "precisa do node:sqlite" }, async (t) => {
    t.mock.method(console, "log", () => { });
    const { raDb } = openTestDb();
    await follow(raDb, "A", ["B", "Z"]);
    const a = { ...unlock("B", 1, NOW), hardcore: false, points: 5, gameId: 9 };
    const res = await record(raDb, "A", "B", NOW - 2 * FEED_WINDOW, NOW, { points: "5/0", unlocks: [a, { ...a, hardcore: true }] });
    assert.deepEqual(res, { saved: true, reason: null, cursor: { newest: NOW, oldest: NOW - 2 * FEED_WINDOW, points: "5/0" } });
    // a mesma conquista de novo: substitui, não duplica; points undefined mantém os salvos
    await record(raDb, "A", "B", NOW - HOUR, NOW, { unlocks: [{ ...a, points: 6 }] });
    await record(raDb, "A", "Z", NOW - FEED_WINDOW, NOW, { points: "1/0", unlocks: [unlock("Z", 2, NOW)] });
    const saved = await raDb.getRaFeed("A", ["B"]);
    assert.equal(saved.list.length, 2);
    assert.equal(saved.list.find(u => !u.hardcore).points, 6);
    assert.deepEqual(saved.cursors.get("B"), { newest: NOW, oldest: NOW - 2 * FEED_WINDOW, points: "5/0" });
    assert.equal(saved.cursors.has("Z"), false); // não aparece agora: fica de fora
    // abaixo do piso de quem aparece não é lido
    await record(raDb, "A", "Z", NOW - 4 * FEED_WINDOW, NOW - FEED_WINDOW, { mode: "older", unlocks: [unlock("Z", 3, NOW - 3 * FEED_WINDOW)] });
    const both = await raDb.getRaFeed("A", ["B", "Z"]);
    assert.deepEqual(both.list.map(u => u.achievementId).sort(), [1, 1, 2]);
    assert.equal((await raDb.getRaFeed("C", ["B"])).list.length, 0); // outra conta não vê
});

test("mural (banco): o período só junta o que encosta; o resto é recusado", { skip: !sqlite && "precisa do node:sqlite" }, async (t) => {
    t.mock.method(console, "log", () => { });
    const { raDb } = openTestDb();
    await follow(raDb, "A", ["B"]);
    await record(raDb, "A", "B", NOW - 10 * DAY, NOW - 5 * DAY);
    // atualizar encostando (from <= newest salvo): junta
    let res = await record(raDb, "A", "B", NOW - 6 * DAY, NOW - 2 * DAY);
    assert.deepEqual([res.saved, res.cursor.oldest, res.cursor.newest], [true, NOW - 10 * DAY, NOW - 2 * DAY]);
    // atualizar sem encostar (memória velha): recusa e devolve o que o banco tem
    res = await record(raDb, "A", "B", NOW - DAY, NOW);
    assert.deepEqual([res.saved, res.reason, res.cursor.newest], [false, "stale", NOW - 2 * DAY]);
    // descer encostando (newest >= oldest salvo): junta; sem encostar: recusa
    res = await record(raDb, "A", "B", NOW - 20 * DAY, NOW - 10 * DAY, { mode: "older" });
    assert.deepEqual([res.saved, res.cursor.oldest], [true, NOW - 20 * DAY]);
    res = await record(raDb, "A", "B", NOW - 40 * DAY, NOW - 30 * DAY, { mode: "older" });
    assert.deepEqual([res.saved, res.reason], [false, "stale"]);
    // um período menor dentro do salvo nunca encolhe
    res = await record(raDb, "A", "B", NOW - 15 * DAY, NOW - 12 * DAY, { mode: "older" });
    assert.deepEqual([res.cursor.oldest, res.cursor.newest], [NOW - 20 * DAY, NOW - 2 * DAY]);
    // descer sem período salvo é recusado: só uma atualização cria o período
    await follow(raDb, "A", ["B", "C"]);
    assert.deepEqual(await record(raDb, "A", "C", NOW - 30 * DAY, NOW - 20 * DAY, { mode: "older" }), { saved: false, reason: "stale", cursor: null });
    assert.equal((await record(raDb, "A", "C", NOW - DAY, NOW)).saved, true);
});

test("mural (banco): sem período salvo, grava só o que foi buscado (memória velha não volta)", { skip: !sqlite && "precisa do node:sqlite" }, async (t) => {
    t.mock.method(console, "log", () => { });
    const { db, raDb } = openTestDb();
    await follow(raDb, "A", ["B"]);
    await record(raDb, "A", "B", NOW - 30 * DAY, NOW - DAY);
    // banco limpo no meio: a conta grava só o que buscou (nada de período velho sem as conquistas)
    await db.clearDB();
    const res = await record(raDb, "A", "A", NOW - DAY, NOW);
    assert.deepEqual([res.saved, res.cursor.oldest], [true, NOW - DAY]);
});

test("mural (banco): não grava quem não é seguido (busca que termina depois de deixar de seguir)", { skip: !sqlite && "precisa do node:sqlite" }, async (t) => {
    t.mock.method(console, "log", () => { });
    const { raDb } = openTestDb();
    await follow(raDb, "A", ["B"]);
    assert.equal((await record(raDb, "A", "A", NOW - DAY, NOW)).saved, true); // a conta sempre
    assert.equal((await record(raDb, "A", "B", NOW - DAY, NOW)).saved, true);
    assert.deepEqual(await record(raDb, "A", "X", NOW - DAY, NOW, { unlocks: [unlock("X", 1, NOW)] }), { saved: false, reason: "unfollowed", cursor: null });
    // descer para quem deixou de ser seguido também não grava
    assert.equal((await record(raDb, "A", "X", NOW - 2 * DAY, NOW - DAY, { mode: "older" })).saved, false);
    const saved = await raDb.getRaFeed("A", ["A", "B", "X"]);
    assert.deepEqual([...saved.cursors.keys()].sort(), ["A", "B"]);
    assert.equal(saved.list.length, 0);
});

test("mural (banco): o filtro só guarda a conta e quem ela segue", { skip: !sqlite && "precisa do node:sqlite" }, async (t) => {
    t.mock.method(console, "log", () => { });
    const { raDb } = openTestDb();
    await follow(raDb, "A", ["B"]);
    await raDb.saveRaFeedHidden("A", ["A", "B", "X"]); // X não é seguido (deixou de ser no meio)
    assert.deepEqual([...await raDb.getRaFeedHidden("A")].sort(), ["A", "B"]);
});


test("mural (banco): quem a conta não segue mais sai do mural (conquistas, período e filtro); a conta nunca sai", { skip: !sqlite && "precisa do node:sqlite" }, async (t) => {
    t.mock.method(console, "log", () => { });
    const { raDb } = openTestDb();
    await follow(raDb, "A", ["B", "C"]);
    for (const id of ["A", "B", "C"]) await record(raDb, "A", id, NOW - DAY, NOW, { unlocks: [unlock(id, 1, NOW)] });
    await raDb.saveRaFeedHidden("A", ["A", "B", "C"]);
    await raDb.pruneRaFeed("A", ["B"]); // deixou de seguir C
    const saved = await raDb.getRaFeed("A", ["A", "B", "C"]);
    assert.deepEqual([...saved.cursors.keys()].sort(), ["A", "B"]);
    assert.deepEqual(saved.list.map(u => u.userUlid).sort(), ["A", "B"]);
    assert.deepEqual([...await raDb.getRaFeedHidden("A")].sort(), ["A", "B"]);
    // voltou a seguir C: começa do zero (só o que for buscado agora)
    await follow(raDb, "A", ["B", "C"]);
    const res = await record(raDb, "A", "C", NOW - DAY, NOW);
    assert.deepEqual([res.saved, res.cursor.oldest], [true, NOW - DAY]);
});
