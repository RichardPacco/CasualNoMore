/** Mural do RA (RaFeed.jsx) com banco real: quem é buscado, falhas e troca de conta. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { mount } = require("./helpers/react"); // antes do React: define o NODE_ENV
const React = require("react");
const { load } = require("./helpers/load");
const { openTestDb, sqlite } = require("./helpers/db");

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const until = async (check, ms = 2000) => {
    const end = Date.now() + ms;
    while (!check()) {
        if (Date.now() > end) throw new Error("tempo esgotado");
        await sleep(5);
    }
};
const DAY = 24 * 60 * 60 * 1000;
const none = () => null;
const component = { __esModule: true, default: none };
const friend = (ulid, points) => ({ ulid, user: ulid.toLowerCase(), points, softcore: 0, following: true });

/** O filtro de pessoas como o RaFriends passa (useFeedPeopleFilter). */
const filterOf = (hidden = []) => ({
    hidden: new Set(hidden), label: "", filtered: hidden.length > 0, clear() { }, sheet: { open() { } },
});

function setup({ api }) {
    // a lista guarda as últimas props, para o teste ver o vazio, o rodapé e chamar a rolagem
    const list = { props: null };
    const FlashList = (props) => { list.props = props; return null; };
    const { db, raDb } = openTestDb();
    const AuthContext = React.createContext({ accounts: {} });
    const toasts = [];
    const feed = load("src/utils/raFeed.js", { "@/src/utils/raDate": load("src/utils/raDate.js") });
    const RaFeed = load("src/screens/RaFeed.jsx", {
        "@expo/vector-icons": { Ionicons: none },
        "@shopify/flash-list": { FlashList },
        "react-native": { ActivityIndicator: none, Image: none, Text: none, View: ({ children }) => children ?? null },
        "@/src/api/retroachievements": { getAchievementsEarnedBetween: api, raBadge: none, raMedia: none, raUserPic: none },
        "@/src/components/PullToRefresh": { __esModule: true, default: ({ children }) => children },
        "@/src/components/ScrollTopButton": { __esModule: true, default: none, SCROLL_TOP_OFFSET: 400 },
        "@/src/components/ui": { AppText: none, Button: none },
        "@/src/components/ui/Pressable": component,
        "@/src/context/AuthContext": { AuthContext },
        "@/src/database/raDb": raDb,
        "@/src/i18n/LanguageContext": { useLanguage: () => ({ t: (k) => k, language: "pt" }) },
        "@/src/theme/colors": { COLORS: {}, FONTS: {} },
        "@/src/utils/raFeed": feed,
        "@/src/utils/toast": { showToast: (msg) => toasts.push(msg) },
    }).default;
    // a conta vem do contexto e cada conta tem a sua tela (key), como no RaFriends
    const Screen = ({ account, ...props }) =>
        React.createElement(AuthContext.Provider, { value: { accounts: { ra: account } } }, React.createElement(RaFeed, { key: account.ulid, ...props }));
    // sem filtro, a não ser que o teste passe um
    // como o load do RaFriends: a lista nova é gravada antes de voltar
    const WithFilter = ({ reloadFriends, ...props }) => React.createElement(Screen, {
        filter: filterOf(),
        ...props,
        reloadFriends: async () => {
            const list = await reloadFriends();
            if (list) await raDb.saveRaFriends(props.account.ulid, list);
            return list;
        },
    });
    return { db, raDb, Screen: WithFilter, toasts, list };
}

test("mural: ao abrir, só busca a conta e quem mudou os pontos", { skip: !sqlite && "precisa do node:sqlite" }, async (t) => {
    t.mock.method(console, "log", () => { });
    const calls = [];
    const { raDb, Screen } = setup({ api: async (u) => { calls.push(u); return []; } });
    const now = Date.now();
    await raDb.saveRaFriends("A", [friend("B", 10), friend("C", 4)]); // o mural só grava quem é seguido
    await raDb.recordFeedFetch("A", "A", { from: now - 20 * DAY, newest: now - DAY, points: null });
    await raDb.recordFeedFetch("A", "B", { from: now - 20 * DAY, newest: now - DAY, points: "10/0" });
    await raDb.recordFeedFetch("A", "C", { from: now - 20 * DAY, newest: now - DAY, points: "4/0" });
    const friends = [friend("B", 10), friend("C", 5)];
    let reloads = 0;
    const view = mount(Screen, {
        account: { ulid: "A", user: "a" }, following: friends, friendsReady: true,
        reloadFriends: async () => { reloads++; return friends; }, navigation: {},
    });
    await until(() => calls.length >= 2);
    await sleep(50);
    assert.equal(reloads, 1); // a lista de quem segue é recarregada uma vez, para ter os pontos atuais
    assert.deepEqual(calls.sort(), ["A", "C"]); // B não desbloqueou nada: sem chamada
    assert.equal((await raDb.getRaFeed("A", ["C"])).cursors.get("C").points, "5/0");
    view.unmount();
});

test("mural: sem conexão para na primeira falha, sem tentar todo mundo", { skip: !sqlite && "precisa do node:sqlite" }, async (t) => {
    t.mock.method(console, "log", () => { });
    t.mock.method(console, "warn", () => { });
    const calls = [];
    const offline = Object.assign(new Error("sem conexão"), { status: 0 });
    const { Screen } = setup({ api: async (u) => { calls.push(u); throw offline; } });
    const view = mount(Screen, {
        account: { ulid: "A", user: "a" }, following: [friend("B", 1), friend("C", 1), friend("D", 1)], friendsReady: true,
        reloadFriends: async () => null, navigation: {},
    });
    await until(() => calls.length >= 1);
    await sleep(80);
    assert.equal(calls.length, 1);
    view.unmount();
});

test("mural: trocar de conta no meio da busca não grava na conta antiga nem na nova", { skip: !sqlite && "precisa do node:sqlite" }, async (t) => {
    t.mock.method(console, "log", () => { });
    let release;
    let firstSignal;
    const calls = [];
    const { raDb, Screen } = setup({
        api: async (u, from, to, { signal }) => {
            calls.push(u);
            if (calls.length === 1) {
                firstSignal = signal;
                await new Promise(resolve => { release = resolve; });
            }
            if (signal?.aborted) throw Object.assign(new Error("cancelado"), { status: 0 });
            return [{ Date: new Date(Date.now() - DAY).toISOString(), AchievementID: 7, HardcoreMode: 1, Title: "x" }];
        },
    });
    const props = { following: [], friendsReady: true, reloadFriends: async () => [], navigation: {} };
    const view = mount(Screen, { ...props, account: { ulid: "A", user: "a" } });
    await until(() => calls.length === 1 && release);
    view.update({ ...props, account: { ulid: "X", user: "x" } });
    await until(() => firstSignal.aborted); // a troca cancelou a busca da conta antiga
    release();
    await until(() => calls.length >= 2);
    await sleep(80);
    assert.equal((await raDb.getRaFeed("A", ["A"])).cursors.size, 0); // resposta da conta antiga descartada
    assert.equal((await raDb.getRaFeed("X", ["A"])).cursors.size, 0);
    assert.equal((await raDb.getRaFeed("X", ["X"])).cursors.size, 1); // a nova busca a si mesma
    view.unmount();
});

/** O "carregar mais antigas": no rodapé, ou dentro do vazio. */
function moreButton(list) {
    const p = list.props;
    if (!p) return null;
    if (p.ListFooterComponent) return p.ListFooterComponent;
    const children = [].concat(p.ListEmptyComponent?.props?.children ?? []);
    return children.find(c => c?.props?.onPress) ?? null;
}

test("mural: vazio nas últimas semanas ainda deixa buscar as anteriores; para em 4 janelas vazias", { skip: !sqlite && "precisa do node:sqlite" }, async (t) => {
    t.mock.method(console, "log", () => { });
    const calls = [];
    const { raDb, Screen, list } = setup({ api: async (u, from) => { calls.push([u, from]); return []; } });
    const view = mount(Screen, {
        account: { ulid: "A", user: "a" }, following: [friend("B", 1)], friendsReady: true,
        reloadFriends: async () => [friend("B", 1)], navigation: {},
    });
    await until(() => calls.length === 2 && list.props?.data?.length === 0);
    await sleep(30);
    assert.equal(list.props.data.length, 0);
    const more = moreButton(list);
    assert.ok(more, "o vazio tem o botão de carregar mais antigas");
    calls.length = 0;
    more.props.onPress();
    await until(() => calls.length >= 8);
    await sleep(80);
    assert.equal(calls.length, 8); // 4 janelas vazias x 2 pessoas, e para
    const { cursors } = await raDb.getRaFeed("A", ["A", "B"]);
    assert.equal(cursors.get("A").oldest, cursors.get("B").oldest); // todos desceram juntos
    view.unmount();
});

test("mural: rolagem para no limite do RA (429) sem marcar a janela como buscada", { skip: !sqlite && "precisa do node:sqlite" }, async (t) => {
    t.mock.method(console, "log", () => { });
    t.mock.method(console, "warn", () => { });
    let limited = false;
    const calls = [];
    const { raDb, Screen, list } = setup({
        api: async (u) => {
            calls.push(u);
            if (limited) throw Object.assign(new Error("429"), { status: 429 });
            return [];
        },
    });
    const view = mount(Screen, {
        account: { ulid: "A", user: "a" }, following: [friend("B", 1), friend("C", 1)], friendsReady: true,
        reloadFriends: async () => [friend("B", 1), friend("C", 1)], navigation: {},
    });
    await until(() => calls.length === 3 && moreButton(list));
    await sleep(30);
    const before = await raDb.getRaFeed("A", ["A", "B", "C"]);
    limited = true;
    calls.length = 0;
    moreButton(list).props.onPress();
    await until(() => calls.length >= 1);
    await sleep(80);
    assert.equal(calls.length, 1); // parou no primeiro 429
    const after = await raDb.getRaFeed("A", ["A", "B", "C"]);
    assert.deepEqual([...after.cursors.values()].map(c => c.oldest), [...before.cursors.values()].map(c => c.oldest));
    view.unmount();
});

test("mural: falha ao descer não marca a janela como buscada (aparece tentar de novo)", { skip: !sqlite && "precisa do node:sqlite" }, async (t) => {
    t.mock.method(console, "log", () => { });
    t.mock.method(console, "warn", () => { });
    let failing = false;
    const calls = [];
    const { raDb, Screen, list } = setup({
        api: async (u) => {
            calls.push(u);
            if (failing && u === "B") throw Object.assign(new Error("erro"), { status: 422 });
            return [];
        },
    });
    const view = mount(Screen, {
        account: { ulid: "A", user: "a" }, following: [friend("B", 1)], friendsReady: true,
        reloadFriends: async () => [friend("B", 1)], navigation: {},
    });
    await until(() => calls.length === 2 && moreButton(list));
    await sleep(30);
    const oldestB = async () => (await raDb.getRaFeed("A", ["A", "B"])).cursors.get("B").oldest;
    const start = await oldestB();
    failing = true;
    for (let i = 0; i < 3; i++) {
        const n = calls.length;
        moreButton(list).props.onPress();
        await until(() => calls.length > n);
        await sleep(80);
    }
    assert.equal(await oldestB(), start, "nunca pula: o período de B não mudou");
    view.unmount();
});

test("mural: o filtro só esconde da tela: escondidos continuam sendo buscados, e mudar o filtro não busca nada", { skip: !sqlite && "precisa do node:sqlite" }, async (t) => {
    t.mock.method(console, "log", () => { });
    const calls = [];
    // data relativa a hoje: uma fixa sairia do período mostrado com o tempo
    const unlockOf = (id) => [{ Date: new Date(Date.now() - DAY).toISOString(), AchievementID: id, HardcoreMode: 1, Title: "x" }];
    const { Screen, list } = setup({ api: async (u) => { calls.push(u); return unlockOf(u.charCodeAt(0)); } });
    const friends = [friend("B", 1), friend("C", 1)];
    const props = { account: { ulid: "A", user: "a" }, following: friends, friendsReady: true, reloadFriends: async () => friends, navigation: {} };
    const view = mount(Screen, { ...props, filter: filterOf(["C"]) });
    await until(() => calls.length >= 3 && list.props?.data?.length > 0);
    await sleep(50);
    assert.deepEqual(calls.sort(), ["A", "B", "C"]); // C escondido também é buscado
    const owners = () => list.props.data.filter(r => r.kind === "unlock").map(r => r.userUlid).sort();
    assert.deepEqual(owners(), ["A", "B"]);

    // mostrar C: aparece na hora, sem nenhuma chamada
    calls.length = 0;
    view.update({ ...props, filter: filterOf([]) });
    await until(() => owners().length === 3);
    await sleep(50);
    assert.deepEqual(owners(), ["A", "B", "C"]);
    assert.equal(calls.length, 0);

    // ninguém escolhido: lista vazia, sem chamadas
    view.update({ ...props, filter: filterOf(["A", "B", "C"]) });
    await until(() => list.props.data.length === 0);
    await sleep(50);
    assert.equal(calls.length, 0);
    view.unmount();
});

test("mural: com filtro, a rolagem só para quando acha algo de quem aparece", { skip: !sqlite && "precisa do node:sqlite" }, async (t) => {
    t.mock.method(console, "log", () => { });
    const calls = [];
    let older = false;
    const { Screen, list } = setup({
        api: async (u, from) => {
            calls.push(u);
            // nas janelas antigas só o escondido (B) tem conquistas
            if (older && u === "B") return [{ Date: new Date(from + 60000).toISOString(), AchievementID: from % 100000, HardcoreMode: 1, Title: "b" }];
            return [];
        },
    });
    const friends = [friend("B", 1)];
    const view = mount(Screen, {
        account: { ulid: "A", user: "a" }, following: friends, friendsReady: true,
        reloadFriends: async () => friends, navigation: {}, filter: filterOf(["B"]),
    });
    await until(() => calls.length === 2 && moreButton(list));
    await sleep(30);
    older = true;
    calls.length = 0;
    moreButton(list).props.onPress();
    await until(() => calls.length >= 8);
    await sleep(80);
    assert.equal(calls.length, 8); // B achou algo em toda janela, mas escondido não conta: foram as 4
    view.unmount();
});

test("mural: a rolagem infinita só busca depois de o usuário rolar (mudar o filtro não busca)", { skip: !sqlite && "precisa do node:sqlite" }, async (t) => {
    t.mock.method(console, "log", () => { });
    const calls = [];
    const { Screen, list } = setup({
        api: async (u) => {
            calls.push(u);
            return [{ Date: new Date(Date.now() - DAY).toISOString(), AchievementID: u.charCodeAt(0), HardcoreMode: 1, Title: "x" }];
        },
    });
    const friends = [friend("B", 1)];
    const props = { account: { ulid: "A", user: "a" }, following: friends, friendsReady: true, reloadFriends: async () => friends, navigation: {} };
    const view = mount(Screen, props);
    await until(() => calls.length === 2 && typeof list.props?.onEndReached === "function");
    await sleep(50);
    calls.length = 0;
    // o fim apareceu sem rolagem (ex.: a lista encolheu com o filtro): nada
    list.props.onEndReached();
    await sleep(80);
    assert.equal(calls.length, 0);
    // depois de rolar de verdade, busca
    list.props.onScrollBeginDrag();
    list.props.onEndReached();
    await until(() => calls.length > 0);
    // mudar o filtro zera: o fim aparecendo de novo não busca
    view.update({ ...props, filter: filterOf(["B"]) });
    await until(() => list.props.data.every(r => r.userUlid !== "B"));
    await sleep(150);
    calls.length = 0;
    list.props.onEndReached?.();
    await sleep(80);
    assert.equal(calls.length, 0);
    view.unmount();
});
