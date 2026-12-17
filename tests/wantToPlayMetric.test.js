const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");

const format = load("src/utils/gameStatsFormat.js");
const { SORTS } = load("src/platforms/ra/wantToPlaySort.js", {
    "@/src/utils/compareText": load("src/utils/compareText.js"),
});
const { splitRaTitle, shortConsole } = load("src/platforms/ra/title.js");
const { sortMetric, detailCells } = load("src/platforms/ra/wantToPlayMetric.js", {
    "@/src/utils/formatPercent": load("src/utils/formatPercent.js"),
    "@/src/utils/gameStatsFormat": format,
});

const tr = (key, p) => (p ? `${key}(${p.n})` : key);
const STATS = {
    masterySeconds: 5 * 3600, masterySamples: 50, beatSeconds: 2 * 3600, beatSamples: 50,
    retroPoints: 370, players: 42, rarestPercent: 1.25, missable: 2,
};
const entry = (stats, points = 300) => ({
    points, stats, achievements: 36,
    rate: format.pointsPerHour(points, stats?.masterySeconds),
    ratio: format.retroRatio(stats?.retroPoints, points),
});
const metric = (e, sort) => { const m = sortMetric(e, sort, tr, "pt"); return m && `${m.value} ${m.label}`; };

test("sortMetric: mostra o dado da ordenação", () => {
    const e = entry(STATS);
    assert.equal(metric(e, "name"), "~5 h pointsPerHour(60)");
    assert.equal(metric(e, "masteryTime"), "~5 h pointsPerHour(60)");
    assert.equal(metric(e, "pointsPerHour"), "60 metricRate");
    assert.equal(metric(e, "ratio"), "1,23x metricRatio");
    assert.equal(metric(e, "players"), "42 metricPlayers");
    assert.equal(metric(e, "beatTime"), "~2 h metricBeat");
});

test("sortMetric: sem estatísticas, só o que vem da lista", () => {
    for (const sort of Object.keys(SORTS)) {
        const expected = { achievements: "36 metricAchievements", points: "300 metricPoints" }[sort] ?? null;
        assert.equal(metric(entry(null), sort), expected, sort);
    }
});

test("sortMetric e detailCells: campos vazios viram traço; poucos jogadores, aviso", () => {
    const empty = entry(Object.fromEntries(Object.keys(STATS).map(k => [k, null])));
    for (const sort of Object.keys(SORTS)) {
        if (sort !== "achievements" && sort !== "points") assert.match(metric(empty, sort), /^— /, sort);
    }
    assert.equal(detailCells(empty, tr, "pt").filter(c => c.value === "—").length, 8); // só pontos
    assert.equal(detailCells(entry(null), tr, "pt").length, 9);
    assert.equal(metric(entry({ ...STATS, masterySamples: 2 }), "name"), "~5 h fewData");
    assert.equal(detailCells(entry({ ...STATS, masterySamples: 2 }), tr, "pt")[0].note, "fewData");
});

test("splitRaTitle e shortConsole", () => {
    assert.deepEqual(splitRaTitle("~Hack~ Celeste.smc"), { title: "Celeste.smc", tags: ["Hack"] });
    assert.deepEqual(splitRaTitle("~Unlicensed~ ~Demo~ X"), { title: "X", tags: ["Unlicensed", "Demo"] });
    assert.deepEqual(splitRaTitle("Ni~No~Kuni"), { title: "Ni~No~Kuni", tags: [] });
    assert.deepEqual(splitRaTitle("~Hack~"), { title: "~Hack~", tags: [] });
    assert.equal(shortConsole("SNES/Super Famicom"), "SNES");
});
