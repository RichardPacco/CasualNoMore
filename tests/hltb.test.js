/** HowLongToBeat: escolha do jogo certo (hltbMatch) e cliente da busca (api/hltb). */
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { load } = require("./helpers/load");

const fixture = (name) => require(path.join(__dirname, "fixtures", "hltb", `${name}.json`));
const match = load("src/utils/hltbMatch.js");
const api = load("src/api/hltb.js");
const results = (name) => fixture(name).data.map(api.toHltbGame);

test("nome normalizado: acentos, símbolos, romanos e marcações do RA", () => {
    assert.equal(match.normalizeName("FINAL FANTASY VII™"), "final fantasy 7");
    assert.equal(match.normalizeName("Rayman 2: The Great Escape"), "rayman 2 the great escape");
    assert.equal(match.normalizeName("~Hack~ Pokémon Crystal Clear"), "pokemon crystal clear");
    assert.equal(match.normalizeName("Pokemon Red [Subset - Bonus]"), "pokemon red");
    assert.equal(match.normalizeName("Assassin's Creed® II"), "assassins creed 2");
    // romanos de uma letra ficam: "Mega Man X" não vira "Mega Man 10"
    assert.equal(match.normalizeName("Mega Man X"), "mega man x");
});

test("termos da busca: como o site guarda os nomes (romanos, & e apóstrofo)", () => {
    assert.deepEqual(match.hltbSearchTerms("Rayman 2: The Great Escape"), ["Rayman", "2", "The", "Great", "Escape"]);
    assert.deepEqual(match.hltbSearchTerms("Assassin's Creed® II"), ["Assassin's", "Creed", "II"]);
    assert.deepEqual(match.hltbSearchTerms("Ratchet & Clank"), ["Ratchet", "&", "Clank"]);
    assert.deepEqual(match.hltbSearchTerms("~Hack~ Super Mario - The Lost Levels [Subset - Bonus]"), ["Super", "Mario", "The", "Lost", "Levels"]);
});

test("escolhe o mesmo jogo entre resultados reais", () => {
    assert.equal(match.pickHltbGame(results("rayman_2_the_great_escape"), { name: "Rayman 2: The Great Escape" }).id, 7610);
    assert.equal(match.pickHltbGame(results("outpath"), { name: "Outpath" }).name, "Outpath");
    assert.equal(match.pickHltbGame(results("spyro_the_dragon"), { name: "Spyro the Dragon" }).id, 9006);
    // 18 resultados (Remake, Rebirth, versão de fã para NES...): o original
    assert.equal(match.pickHltbGame(results("final_fantasy_vii"), { name: "FINAL FANTASY VII", year: 1997 }).id, 3521);
    assert.equal(match.pickHltbGame(results("final_fantasy_vii"), { name: "Final Fantasy VII Remake" }).id, 57686);
});

test("busca com o nome cru acha o jogo (respostas reais)", () => {
    assert.equal(match.pickHltbGame(results("assassin_s_creed_ii"), { name: "Assassin's Creed® II" }).name, "Assassin's Creed II");
    assert.equal(match.pickHltbGame(results("ratchet_clank"), { name: "Ratchet & Clank" }).name, "Ratchet & Clank");
    assert.equal(match.pickHltbGame(results("mega_man_x"), { name: "Mega Man X" }).name, "Mega Man X");
    assert.equal(match.pickHltbGame(results("dark_souls_ii"), { name: "Dark Souls II" }).name, "Dark Souls II");
    // dois "Doom" com o mesmo nome: o ano decide
    assert.equal(match.pickHltbGame(results("doom"), { name: "DOOM", year: 2016 }).year, 2016);
    assert.equal(match.pickHltbGame(results("doom"), { name: "DOOM", year: 1993 }).year, 1993);
});

test("sequência, remake ou versão diferente não serve", () => {
    const game = (name, extra = {}) => ({ id: 1, name, alias: "", type: "game", year: null, ...extra });
    assert.equal(match.pickHltbGame([game("Dark Souls")], { name: "Dark Souls II" }), null);
    assert.equal(match.pickHltbGame([game("Final Fantasy VII Remake")], { name: "Final Fantasy VII" }), null);
    assert.equal(match.pickHltbGame([game("Pokemon Mystery Dungeon: Blue Rescue Team")], { name: "Pokemon Mystery Dungeon: Red Rescue Team" }), null);
    assert.equal(match.pickHltbGame([game("Mega Man 10")], { name: "Mega Man X" }), null);
    assert.equal(match.pickHltbGame([game("Doom (2016)")], { name: "DOOM", year: 1993 }), null);
    assert.equal(match.pickHltbGame([game("Doom (2016)")], { name: "DOOM", year: 2016 }).id, 1);
});

test("hack do RA só com hack no HowLongToBeat, e jogo oficial nunca com hack", () => {
    const list = [{ id: 1, name: "Pokemon Crystal Clear", type: "hack" }, { id: 2, name: "Pokemon Crystal Clear", type: "game" }];
    assert.equal(match.pickHltbGame(list, { name: "~Hack~ Pokemon Crystal Clear", hack: true }).id, 1);
    assert.equal(match.pickHltbGame(list, { name: "Pokemon Crystal Clear" }).id, 2);
});

test("na dúvida, nenhum: nome só parecido ou busca vazia", () => {
    assert.equal(match.pickHltbGame(results("rayman_2_the_great_escape"), { name: "Rayman 2" }), null);
    assert.equal(match.pickHltbGame(results("zzqxw_nonexistent_game"), { name: "zzqxw nonexistent game" }), null);
    assert.equal(match.pickHltbGame([], { name: "" }), null);
});

test("edição a mais ou a menos ainda acha", () => {
    const list = [{ id: 1, name: "Dark Souls", alias: "", type: "game", year: 2011, mainSeconds: 1 }];
    assert.equal(match.pickHltbGame(list, { name: "DARK SOULS™: REMASTERED" }).id, 1);
});

test("hack de fã nunca vale para o jogo oficial", () => {
    const list = [{ id: 2, name: "Super Mario World", alias: "", type: "hack" }];
    assert.equal(match.pickHltbGame(list, { name: "Super Mario World" }), null);
});

/** fetch falso: `routes` = lista de respostas em ordem; registra as chamadas. */
function fakeFetch(routes) {
    const calls = [];
    globalThis.fetch = async (url, options = {}) => {
        calls.push({ url, options });
        const next = routes.shift();
        if (!next) throw new Error("sem resposta");
        const { status = 200, body } = next;
        const text = typeof body === "string" ? body : JSON.stringify(body);
        return { ok: status >= 200 && status < 300, status, text: async () => text, json: async () => JSON.parse(text) };
    };
    return calls;
}

test("busca: pega o token, envia no cabeçalho e devolve os tempos", async () => {
    api.resetHltb();
    const calls = fakeFetch([{ body: { token: "abc" } }, { body: fixture("rayman_2_the_great_escape") }]);
    const list = await api.searchHltb(["rayman", "2"]);
    assert.match(calls[0].url, /\/api\/search\/site\/init\?t=/);
    assert.equal(calls[1].options.headers["x-auth-token"], "abc");
    assert.deepEqual(JSON.parse(calls[1].options.body).searchTerms, ["rayman", "2"]);
    assert.equal(list[0].id, 7610);
    assert.equal(list[0].mainSeconds, 28499);
});

test("página de desafio no init: tenta de novo", async () => {
    api.resetHltb();
    fakeFetch([{ body: "<!doctype html><title>Client Challenge</title>" }, { body: { token: "t" } }, { body: { data: [] } }]);
    assert.deepEqual(await api.searchHltb(["x"]), []);
});

test("token vencido (403): pega outro uma vez", async () => {
    api.resetHltb();
    const calls = fakeFetch([{ body: { token: "velho" } }, { status: 403, body: {} }, { body: { token: "novo" } }, { body: { data: [] } }]);
    await api.searchHltb(["x"]);
    assert.equal(calls[3].options.headers["x-auth-token"], "novo");
});

test("endereço mudou (404): erro 'moved' e a busca fica desligada na sessão", async () => {
    api.resetHltb();
    fakeFetch([{ body: { token: "t" } }, { status: 404, body: {} }]);
    await assert.rejects(api.searchHltb(["x"]), e => e.kind === "moved");
    assert.equal(api.hltbAvailable(), false);
    await assert.rejects(api.searchHltb(["x"]), e => e.kind === "moved");
    api.resetHltb();
});

test("resposta estranha e rede fora viram erros conhecidos", async () => {
    api.resetHltb();
    fakeFetch([{ body: { token: "t" } }, { body: { nada: true } }]);
    await assert.rejects(api.searchHltb(["x"]), e => e.kind === "parse");
    api.resetHltb();
    fakeFetch([]);
    await assert.rejects(api.searchHltb(["x"]), e => e.kind === "network");
});

test("link: página do jogo com id, busca pelo nome sem", () => {
    assert.equal(api.hltbUrl(7610, "Rayman"), "https://howlongtobeat.com/game/7610");
    assert.equal(api.hltbUrl(null, "Rayman 2"), "https://howlongtobeat.com/?q=Rayman%202");
});

/** lookupHltb com banco e busca falsos. */
function lookupEnv({ fail = false } = {}) {
    const env = { searches: 0, db: new Map() };
    const hook = load("src/hooks/useHltb.js", {
        "@/src/api/hltb": {
            hltbAvailable: () => true,
            searchHltb: async () => { env.searches++; if (fail) throw Object.assign(new Error("x"), { kind: "network" }); return results("rayman_2_the_great_escape"); },
        },
        "@/src/database/hltbDb": {
            getHltbTimes: async (p, id) => env.db.get(`${p}:${id}`) ?? null,
            saveHltbTimes: async (p, id, m) => { const row = { status: m ? "ok" : "none", hltbId: m?.id ?? null, mainSeconds: m?.mainSeconds ?? null }; env.db.set(`${p}:${id}`, row); return row; },
        },
        "@/src/utils/hltbMatch": match,
    });
    return { env, lookup: hook.lookupHltb, refresh: hook.refreshHltb };
}

test("busca só o que ainda não tem registro; 'não achou' também fica salvo", async () => {
    const { env, lookup } = lookupEnv();
    const game = { platform: "ra", gameId: 1, name: "Rayman 2: The Great Escape" };
    assert.equal((await lookup(game)).hltbId, 7610);
    await lookup(game);
    assert.equal(env.searches, 1);
    assert.equal((await lookup({ platform: "ra", gameId: 2, name: "Rayman 2" })).status, "none");
    await lookup({ platform: "ra", gameId: 2, name: "Rayman 2" });
    assert.equal(env.searches, 2);
});

test("falha da busca não grava nada (mostra o link e tenta na próxima abertura)", async () => {
    const { env, lookup } = lookupEnv({ fail: true });
    const original = console.warn;
    console.warn = () => { };
    try {
        assert.equal(await lookup({ platform: "steam", gameId: 9, name: "Outpath" }), null);
    } finally {
        console.warn = original;
    }
    assert.equal(env.db.size, 0);
});

test("jogo que não é gravado (fora da biblioteca) fica só na memória", async () => {
    const { env, lookup } = lookupEnv();
    const game = { platform: "steam", gameId: 7, name: "Rayman 2: The Great Escape", save: false };
    assert.equal((await lookup(game)).hltbId, 7610);
    await lookup(game);
    assert.equal(env.searches, 1);
    assert.equal(env.db.size, 0);
});

test("desafio em todas as tentativas: 'blocked' e não insiste na sessão", async () => {
    api.resetHltb();
    const page = { body: "<!doctype html><title>Client Challenge</title>" };
    const calls = fakeFetch([page, page, page]);
    await assert.rejects(api.searchHltb(["x"]), e => e.kind === "blocked");
    assert.equal(calls.length, 3);
    assert.equal(api.hltbAvailable(), false);
    api.resetHltb();
});

test("com o navegador escondido: a busca passa por ele; barrado para na sessão", async () => {
    api.resetHltb();
    let sent = null;
    api.setHltbTransport(async (body) => { sent = body; return { status: 200, text: JSON.stringify(fixture("outpath")) }; });
    const list = await api.searchHltb(["outpath"]);
    assert.deepEqual(sent.searchTerms, ["outpath"]);
    assert.equal(list[0].name, "Outpath");

    api.setHltbTransport(async () => { throw new api.HltbError("blocked", "desafio"); });
    await assert.rejects(api.searchHltb(["x"]), e => e.kind === "blocked");
    assert.equal(api.hltbAvailable(), false);
    api.resetHltb();
});

test("toque longo: busca de novo mesmo salvo e grava por cima (inclusive 'não achou')", async () => {
    const { env, lookup, refresh } = lookupEnv();
    const game = { platform: "ra", gameId: 3, name: "Rayman 2: The Great Escape" };
    env.db.set("ra:3", { status: "none", hltbId: null });
    assert.equal((await lookup(game)).status, "none");
    assert.equal(env.searches, 0);
    assert.equal((await refresh(game)).hltbId, 7610);
    assert.equal(env.searches, 1);
    assert.equal(env.db.get("ra:3").status, "ok");
});

test("toque longo com a busca falhando não mexe no que está salvo", async () => {
    const { env, refresh } = lookupEnv({ fail: true });
    env.db.set("steam:5", { status: "ok", hltbId: 1 });
    const original = console.warn;
    console.warn = () => { };
    try {
        assert.equal(await refresh({ platform: "steam", gameId: 5, name: "Outpath" }), null);
    } finally {
        console.warn = original;
    }
    assert.deepEqual(env.db.get("steam:5"), { status: "ok", hltbId: 1 });
});
