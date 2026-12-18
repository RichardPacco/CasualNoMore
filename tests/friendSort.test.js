/** Ordenação das listas de amigos (src/utils/friendSort.js). */
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");

const { sortSteamFriends, sortRaFriends, STEAM_FRIEND_SORTS, RA_FRIEND_SORTS, FRIEND_SORT_LABELS } = load("src/utils/friendSort.js", {
    "@/src/utils/compareText": { compareText: (a, b) => a.localeCompare(b) },
});

const steam = (name, { common = 0, games = 0, state = 0, playing } = {}) => ({
    profile: { personaname: name, personastate: state, gameextrainfo: playing },
    games: { game_count: games },
    commonGames: Array(common).fill({}),
});
const names = (list) => list.map(f => f.profile?.personaname ?? f.user);

test("Steam: em comum, online, jogos e nome; empate por nome", () => {
    const list = [
        steam("Caio", { common: 2, games: 10 }),
        steam("Ana", { common: 5, games: 3, state: 1 }),
        steam("Bia", { common: 2, games: 40, state: 3, playing: "Hades" }),
        steam("Duda", { common: 0, games: 40 }),
    ];
    assert.deepEqual(names(sortSteamFriends(list, "common")), ["Ana", "Bia", "Caio", "Duda"]);
    assert.deepEqual(names(sortSteamFriends(list, "online")), ["Bia", "Ana", "Caio", "Duda"]);
    assert.deepEqual(names(sortSteamFriends(list, "games")), ["Bia", "Duda", "Caio", "Ana"]);
    assert.deepEqual(names(sortSteamFriends(list, "name")), ["Ana", "Bia", "Caio", "Duda"]);
    assert.equal(names(list)[0], "Caio"); // não mexe na lista original
});

test("Steam: perfil sem dados não quebra", () => {
    const list = [{ steamid: "1" }, steam("Ana", { common: 1 })];
    for (const sort of STEAM_FRIEND_SORTS) assert.equal(sortSteamFriends(list, sort).length, 2, sort);
});

test("RA: pontos, softcore e nome", () => {
    const list = [
        { user: "zeta", points: 100, softcore: 0 },
        { user: "alfa", points: 100, softcore: 50 },
        { user: "beta", points: 900, softcore: 10 },
    ];
    assert.deepEqual(names(sortRaFriends(list, "points")), ["beta", "alfa", "zeta"]);
    assert.deepEqual(names(sortRaFriends(list, "softcore")), ["alfa", "beta", "zeta"]);
    assert.deepEqual(names(sortRaFriends(list, "name")), ["alfa", "beta", "zeta"]);
});

test("toda ordenação tem rótulo", () => {
    for (const sort of [...STEAM_FRIEND_SORTS, ...RA_FRIEND_SORTS]) assert.ok(FRIEND_SORT_LABELS[sort], sort);
});
