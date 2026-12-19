/** Aviso de jogo alterado (src/utils/gameEvents.js). */
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");

test("avisa quem ouve e para de avisar depois de sair", () => {
    const events = load("src/utils/gameEvents.js");
    const got = [];
    const stop = events.onGameChanged(g => got.push(g));
    events.emitGameChanged({ platform: "steam", id: 10 });
    stop();
    events.emitGameChanged({ platform: "ra", id: 2 });
    assert.deepEqual(got, [{ platform: "steam", id: 10 }]);
});

test("um ouvinte com erro não impede os outros", () => {
    const events = load("src/utils/gameEvents.js");
    const got = [];
    const original = console.warn;
    console.warn = () => { };
    try {
        events.onGameChanged(() => { throw new Error("x"); });
        events.onGameChanged(g => got.push(g.id));
        events.emitGameChanged({ platform: "ra", id: 7 });
    } finally {
        console.warn = original;
    }
    assert.deepEqual(got, [7]);
});
