/** Filtro de pessoas do mural (useFeedPeopleFilter) com banco real. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { mount } = require("./helpers/react"); // antes do React: define o NODE_ENV
const { load } = require("./helpers/load");
const { openTestDb, sqlite } = require("./helpers/db");

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
/** Espera a condição (sem tempo fixo: a máquina pode estar carregada). */
const until = async (check, ms = 3000) => {
    const end = Date.now() + ms;
    while (!(await check())) {
        if (Date.now() > end) throw new Error("tempo esgotado");
        await sleep(5);
    }
};
const tr = (k, p) => (k === "feedPeopleCount" ? `${p.n}/${p.total}` : k);
const follows = [{ ulid: "B", user: "bob" }, { ulid: "C", user: "carol" }];
/** A conta "A" segue essas pessoas no banco (o filtro só guarda quem é seguido). */
const followAll = (raDb, list) => raDb.saveRaFriends("A", list.map(f => ({ ...f, points: 0, following: true, follower: false })));
const hiddenIn = async (raDb, ulid) => [...await raDb.getRaFeedHidden(ulid)].sort().join(",");

function setup() {
    const { raDb } = openTestDb();
    const useFeedPeopleFilter = load("src/hooks/useFeedPeopleFilter.js", { "@/src/database/raDb": raDb }).default;
    const state = { current: null };
    const Probe = (props) => { state.current = useFeedPeopleFilter(props); return null; };
    return { raDb, Probe, state };
}

test("filtro de pessoas: escolhas valem ao fechar, ficam salvas, e o rótulo acompanha", { skip: !sqlite && "precisa do node:sqlite" }, async (t) => {
    t.mock.method(console, "log", () => { });
    const { raDb, Probe, state } = setup();
    await followAll(raDb, follows);
    const view = mount(Probe, { ulid: "A", following: follows, friendsReady: true, tr });
    await until(() => state.current?.hidden);
    assert.equal(state.current.label, "feedPeopleAll");
    assert.deepEqual(state.current.people.map(p => p.value), ["A", "B", "C"]); // a conta primeiro, depois por nome

    state.current.sheet.open();
    await until(() => state.current.sheet.visible);
    state.current.sheet.hideAll();
    await until(() => state.current.sheet.allHidden);
    state.current.sheet.toggle("B");
    await until(() => state.current.sheet.selected.has("B"));
    assert.equal(state.current.label, "feedPeopleAll"); // ainda não fechou: nada mudou
    state.current.sheet.close();
    await until(() => state.current.label === "bob"); // só uma pessoa: o nome
    await until(async () => (await hiddenIn(raDb, "A")) === "A,C");

    state.current.sheet.open();
    await until(() => state.current.sheet.visible);
    state.current.sheet.toggle("B");
    await until(() => state.current.sheet.allHidden);
    state.current.sheet.close();
    await until(() => state.current.label === "feedPeopleNobody");

    state.current.clear();
    await until(() => state.current.label === "feedPeopleAll");
    await until(async () => (await hiddenIn(raDb, "A")) === "");
    view.unmount();
});

test("filtro de pessoas: com a lista ainda carregando, salvar não tira ninguém do filtro", { skip: !sqlite && "precisa do node:sqlite" }, async (t) => {
    t.mock.method(console, "log", () => { });
    const { raDb, Probe, state } = setup();
    await followAll(raDb, follows); // seguidos numa visita anterior
    await raDb.saveRaFeedHidden("A", ["C"]);
    const view = mount(Probe, { ulid: "A", following: [], friendsReady: false, tr });
    await until(() => state.current?.hidden?.has("C"));
    state.current.sheet.open();
    await until(() => state.current.sheet.visible);
    state.current.sheet.toggle("A"); // esconde a própria conta
    await until(() => !state.current.sheet.selected.has("A"));
    state.current.sheet.close();
    await until(async () => (await hiddenIn(raDb, "A")) === "A,C"); // C continua
    view.unmount();
});

test("filtro de pessoas: deixar de seguir tira do filtro na tela (voltar a seguir aparece)", { skip: !sqlite && "precisa do node:sqlite" }, async (t) => {
    t.mock.method(console, "log", () => { });
    const { raDb, Probe, state } = setup();
    // na tela: C escondido e deixado de seguir sem sair dela; volta a ser seguido e aparece
    await followAll(raDb, follows);
    await raDb.saveRaFeedHidden("A", ["C"]);
    const props = { ulid: "A", following: follows, friendsReady: true, tr };
    const view = mount(Probe, props);
    await until(() => state.current?.hidden?.has("C"));
    view.update({ ...props, following: [follows[0]] }); // deixou de seguir C
    await until(() => !state.current.hidden.has("C"));
    view.update(props); // voltou a seguir
    await sleep(30);
    assert.equal(state.current.hidden.has("C"), false);
    assert.equal(state.current.label, "feedPeopleAll");
    view.unmount();
});
