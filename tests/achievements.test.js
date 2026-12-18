/** Conquistas da Steam (src/utils/achievements.js): com e sem o seu progresso. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");

const SCHEMA = [
    { name: "A", displayName: "Primeira", icon: "a.jpg", icongray: "a_gray.jpg" },
    { name: "B", displayName: "Segunda", icon: "b.jpg", icongray: "b_gray.jpg" },
];

function setup(player) {
    const calls = { player: 0 };
    const mod = load("src/utils/achievements.js", {
        "@/src/api/steam": {
            getPlayerAchievements: async () => { calls.player++; return player; },
            GetGlobalAchievementsPercentagesForApp: async () => [{ name: "A", percent: 80 }, { name: "B", percent: 5 }],
            getGameAchievements: async () => [],
        },
        "@/src/utils/cdn": { achievementIconUri: (appid, file) => `${appid}/${file}` },
    });
    return { ...mod, calls };
}

test("jogo seu: sem o seu progresso, falha (não grava tudo bloqueado)", async () => {
    const { fetchAndMergeAchievements } = setup(null);
    await assert.rejects(fetchAndMergeAchievements(10, "me", SCHEMA));
});

test("jogo seu: junta desbloqueio, raridade e ícone colorido", async () => {
    const { fetchAndMergeAchievements } = setup({ achievements: [{ apiname: "A", achieved: 1, unlocktime: 5 }, { apiname: "B", achieved: 0 }] });
    const list = await fetchAndMergeAchievements(10, "me", SCHEMA);
    assert.deepEqual(list.map(a => [a.apiname, a.achieved, a.globalPercent, a.icon]), [
        ["A", true, 80, "10/a.jpg"],
        ["B", false, 5, "10/b_gray.jpg"],
    ]);
});

test("jogo que você não tem: não pede seu progresso; todas bloqueadas, com a raridade", async () => {
    const { fetchAndMergeAchievements, calls } = setup(null);
    const list = await fetchAndMergeAchievements(10, "me", SCHEMA, { owned: false });
    assert.equal(calls.player, 0);
    assert.deepEqual(list.map(a => [a.apiname, a.achieved, a.globalPercent]), [["A", false, 80], ["B", false, 5]]);
});

test("jogo que você não tem e sem conquistas: lista vazia, sem erro", async () => {
    const { fetchAndMergeAchievements, calls } = setup(null);
    assert.deepEqual(await fetchAndMergeAchievements(10, "me", [], { owned: false }), []);
    assert.deepEqual(await fetchAndMergeAchievements(10, "me", null, { owned: false }), []);
    assert.equal(calls.player, 0);
});
