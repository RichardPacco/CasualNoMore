const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");

const { formatHours, formatRate, formatRatio, pointsPerHour, retroRatio } = load("src/utils/gameStatsFormat.js");
const H = 3600;

test("formatHours: horas com uma casa abaixo de 10, no separador do idioma", () => {
    assert.equal(formatHours(5.5 * H, "pt"), "~5,5 h");
    assert.equal(formatHours(5.5 * H, "en"), "~5.5 h");
    assert.equal(formatHours(5 * H, "pt"), "~5 h");
    assert.equal(formatHours(22 * H, "pt"), "~22 h");
    assert.equal(formatHours(1234 * H, "pt"), "~1.234 h");
});

test("formatHours: minutos abaixo de 1 h, nunca zero", () => {
    assert.equal(formatHours(40 * 60, "pt"), "~40 min");
    assert.equal(formatHours(1, "pt"), "~1 min");
    assert.equal(formatHours(H - 1, "pt"), "~1 h");
});

test("pointsPerHour: pontos ÷ horas; null sem tempo ou sem pontos", () => {
    assert.equal(pointsPerHour(300, 5 * H), 60);
    assert.equal(pointsPerHour(300, null), null);
    assert.equal(pointsPerHour(300, undefined), null);
    assert.equal(pointsPerHour(0, 5 * H), null);
    assert.equal(formatRate(7.5, "pt"), "7,5");
    assert.equal(formatRate(9.97, "en"), "10");
});

test("retroRatio: RetroPoints ÷ pontos; null sem os dados", () => {
    assert.equal(formatRatio(retroRatio(370, 305), "pt"), "1,21x");
    assert.equal(formatRatio(retroRatio(370, 305), "en"), "1.21x");
    assert.equal(retroRatio(null, 305), null);
    assert.equal(retroRatio(undefined, 305), null);
    assert.equal(retroRatio(370, 0), null);
});
