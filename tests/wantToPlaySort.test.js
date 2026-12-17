const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");

const { pointsPerHour, retroRatio } = load("src/utils/gameStatsFormat.js");
const { sortEntries, SORTS, timeRangeOf } = load("src/platforms/ra/wantToPlaySort.js", {
    "@/src/utils/compareText": load("src/utils/compareText.js"),
});

const entry = (name, stats, points = 100) => ({
    name, points, stats,
    achievements: 10,
    consoleName: name === "B" ? "NES" : "SNES",
    rate: pointsPerHour(points, stats?.masterySeconds),
    ratio: retroRatio(stats?.retroPoints, points),
});
// A e Z: ainda sem estatísticas; D: ninguém masterizou; E: jogo que o RA não achou (404)
const LIST = [
    entry("C", { masterySeconds: 100, beatSeconds: 50, retroPoints: 300, players: 30, rarestPercent: 3 }),
    entry("Z", null),
    entry("B", { masterySeconds: 300, beatSeconds: 20, retroPoints: 100, players: 10, rarestPercent: 1 }),
    entry("A", null),
    entry("D", { masterySeconds: null, beatSeconds: null, retroPoints: 200, players: 20, rarestPercent: null }),
    entry("E", { masterySeconds: null, beatSeconds: null, retroPoints: null, players: null, rarestPercent: null }),
];
const order = (type, dir) => sortEntries(LIST, type, dir).map(e => e.name).join("");

test("sortEntries: nome e console (desempate pelo nome)", () => {
    assert.equal(order("name", "asc"), "ABCDEZ");
    assert.equal(order("name", "desc"), "ZEDCBA");
    assert.equal(order("console", "asc"), "BACDEZ");
    assert.equal(order("console", "desc"), "ACDEZB");
});

test("sortEntries: sem o dado fica no fim nas duas direções", () => {
    const expected = {
        masteryTime: ["CBADEZ", "BCADEZ"],
        beatTime: ["BCADEZ", "CBADEZ"],
        pointsPerHour: ["BCADEZ", "CBADEZ"],
        rarest: ["BCADEZ", "CBADEZ"],
        retroPoints: ["BDCAEZ", "CDBAEZ"],
        ratio: ["BDCAEZ", "CDBAEZ"],
        players: ["BDCAEZ", "CDBAEZ"],
    };
    for (const [type, result] of Object.entries(expected)) {
        assert.deepEqual([order(type, "asc"), order(type, "desc")], result, type);
    }
});

test("sortEntries: não altera a lista recebida", () => {
    sortEntries(LIST, "name", "asc");
    assert.equal(LIST.map(e => e.name).join(""), "CZBADE");
});

test("SORTS: direção padrão de cada ordenação", () => {
    assert.deepEqual(Object.fromEntries(Object.entries(SORTS).map(([k, v]) => [k, v.dir])), {
        name: "asc", console: "asc", achievements: "desc", points: "desc", pointsPerHour: "desc",
        masteryTime: "asc", beatTime: "asc", retroPoints: "desc", ratio: "asc", players: "desc", rarest: "desc",
    });
});

test("timeRangeOf: mínimo incluso, máximo não", () => {
    const range = (hours) => timeRangeOf({ stats: { masterySeconds: hours * 3600 } });
    const expected = {
        upTo5: [0.01, 4.999], "5to10": [5, 9.999], "10to25": [10, 24.99], "25to50": [25, 49.99], over50: [50, 900],
    };
    for (const [value, hours] of Object.entries(expected)) {
        for (const h of hours) assert.equal(range(h), value, `${h} h`);
    }
    assert.equal(timeRangeOf({ stats: null }), null);
    assert.equal(timeRangeOf({ stats: { masterySeconds: null } }), null);
});
