const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");

const { pointsPerHour, retroRatio } = load("src/utils/gameStatsFormat.js");
const { sortEntries, SORTS, inTimeRange, timeRangeLabel, ANY_TIME } = load("src/platforms/ra/wantToPlaySort.js", {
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

test("inTimeRange: min e max inclusos; sem limite passa tudo, com limite sem dado fica de fora", () => {
    const game = (hours) => ({ stats: { masterySeconds: hours * 3600 } });
    const range = { min: 5, max: 10 };
    assert.equal(inTimeRange(game(5), range), true);
    assert.equal(inTimeRange(game(10), range), true);
    assert.equal(inTimeRange(game(4.99), range), false);
    assert.equal(inTimeRange(game(10.01), range), false);
    assert.equal(inTimeRange(game(900), { min: 50, max: Infinity }), true);
    assert.equal(inTimeRange({ stats: null }, ANY_TIME), true);
    assert.equal(inTimeRange({ stats: null }, range), false);
    assert.equal(inTimeRange({ stats: { masterySeconds: null } }, { min: 0, max: 10 }), false);
});

test("timeRangeLabel", () => {
    const tr = (key, p) => `${key}${p ? JSON.stringify(p) : ""}`;
    assert.equal(timeRangeLabel(ANY_TIME, tr), "timeAny");
    assert.equal(timeRangeLabel({ min: 0, max: 10 }, tr), 'timeUpTo{"n":10}');
    assert.equal(timeRangeLabel({ min: 20, max: Infinity }, tr), 'timeOver{"n":20}');
    assert.equal(timeRangeLabel({ min: 5, max: 10 }, tr), 'timeBetween{"min":5,"max":10}');
});
