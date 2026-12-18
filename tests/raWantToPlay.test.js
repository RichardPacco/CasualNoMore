/** Tela "Quero jogar" real (RaWantToPlay.jsx) com banco real e componentes visuais falsos. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { mount } = require("./helpers/react");
const React = require("react");
const { load } = require("./helpers/load");
const { openTestDb, sqlite } = require("./helpers/db");

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const skip = !sqlite && "precisa do node:sqlite";
const item = (id) => ({ ID: id, Title: `J${id}`, ConsoleID: 1, ConsoleName: "NES", ImageIcon: "/x", PointsTotal: 5, AchievementsPublished: 3 });
const row = (id) => ({ gameId: id, title: `J${id}`, consoleId: 1, consoleName: "NES", imageIcon: "/x", points: 5, maxPossible: 3 });

/** Monta a tela na conta "A". `env.list` = resposta da API. */
function openScreen(raDb) {
    const env = { list: async () => ({ results: [] }), calls: 0, jumps: [], visits: [], shown: null, changes: 0 };
    // aba selecionada: o que o navegador de abas teria no estado
    let nav = { index: 1, routes: [{ name: "GameList" }, { name: "RaWantToPlay" }] };
    const navListeners = new Set(), focusListeners = new Set();
    env.selectTab = (index) => { nav = { ...nav, index }; navListeners.forEach(l => l()); };
    env.focus = () => focusListeners.forEach(l => l());

    const none = () => null;
    const component = (fn) => ({ __esModule: true, default: fn });
    const pass = ({ children }) => children ?? null;
    const t = (key) => key;
    const noStats = new Map();
    const api = { getUserWantToPlayList: (ulid) => { env.calls++; return env.list(ulid); }, raMedia: x => x, raBadge: x => x };
    const title = load("src/platforms/ra/title.js");
    const compareText = load("src/utils/compareText.js");
    const reactNavigation = {
        TabActions: { jumpTo: (name) => name },
        useNavigationState: (select) => React.useSyncExternalStore(
            (l) => { navListeners.add(l); return () => navListeners.delete(l); }, () => select(nav)
        ),
    };
    const AuthContext = React.createContext();
    const Screen = load("src/screens/RaWantToPlay.jsx", {
        "@expo/vector-icons": { Ionicons: none },
        "@react-navigation/native": reactNavigation,
        "@shopify/flash-list": {
            FlashList: ({ data, ListEmptyComponent }) => {
                if (env.shown !== data) { env.shown = data; env.changes++; }
                env.empty = ListEmptyComponent;
                return null;
            },
        },
        "react-native": { ActivityIndicator: none, Image: none, StyleSheet: { create: x => x }, Text: none, View: pass },
        "@/src/api/retroachievements": api,
        "@/src/components/AwardMedal": component(none),
        "@/src/components/DetailsChevron": component(none),
        "@/src/components/FilterSortSheet": component(none),
        "@/src/components/GameStatsBar": component(none),
        "@/src/components/LibraryTopBar": component((props) => { env.top = props; return null; }),
        "@/src/components/ListControls": { ActiveFilters: none, GameSearchField: none, SortLine: none },
        "@/src/components/PullToRefresh": component((props) => { env.pull = props; return props.children ?? null; }),
        "@/src/components/RadioSheet": component(none),
        "@/src/components/ScrollTopButton": { ...component(none), SCROLL_TOP_OFFSET: 400 },
        "@/src/components/ui": { AppText: none, Button: none },
        "@/src/components/ui/Pressable": component(none),
        "@/src/components/ui/useHoldFill": component(() => ({ handlers: {}, fill: null })),
        "@/src/context/AuthContext": { AuthContext },
        "@/src/context/LibraryCountContext": { useLibraryCount: () => ({ count: 86 }) },
        "@/src/context/SettingsContext": { useSettings: () => ({ settings: {}, updateSettings: none }) },
        "@/src/database/raDb": raDb,
        "@/src/hooks/useTabVisit": load("src/hooks/useTabVisit.js", { "@react-navigation/native": reactNavigation }),
        "@/src/i18n/LanguageContext": { useLanguage: () => ({ t, language: "pt" }) },
        "@/src/platforms": { getPlatform: () => ({ label: "RA" }), PLATFORM_ORDER: ["steam", "ra"] },
        "@/src/platforms/ra/adapter": load("src/platforms/ra/adapter.js", {
            "@/src/api/retroachievements": api, "@/src/utils/raDate": { parseRaDate: () => null }, "./title": title,
        }),
        "@/src/platforms/ra/consoleIcons": { consoleIcon: none },
        "@/src/platforms/ra/gameStats": {
            useFetchMissingStats: (ids, visit) => React.useEffect(() => { env.visits.push(visit); }, [visit]),
            useGameStatsMap: () => noStats,
        },
        "@/src/platforms/ra/title": title,
        "@/src/platforms/ra/wantToPlayMetric": {},
        "@/src/platforms/ra/wantToPlaySort": load("src/platforms/ra/wantToPlaySort.js", { "@/src/utils/compareText": compareText }),
        "@/src/theme/colors": { COLORS: {}, FONTS: {} },
        "@/src/utils/compareText": compareText,
        "@/src/utils/gameStatsFormat": load("src/utils/gameStatsFormat.js"),
        "@/src/utils/toast": { showToast: none },
    }).default;

    const navigation = {
        dispatch: (name) => env.jumps.push(name),
        navigate: none,
        addListener: (_, l) => { focusListeners.add(l); return () => focusListeners.delete(l); },
    };
    const App = ({ ulid }) => {
        const auth = React.useMemo(() => ({ accounts: { steam: {}, ra: ulid ? { ulid } : null } }), [ulid]);
        return React.createElement(AuthContext.Provider, { value: auth }, React.createElement(Screen, { navigation }));
    };
    const view = mount(App, { ulid: "A" });
    env.account = (ulid) => view.update({ ulid });
    env.leave = view.unmount;
    env.ids = () => (env.shown ?? []).map(e => e.id);
    return env;
}

test("Quero jogar: tela", { skip }, async (t) => {
    t.mock.method(console, "log", () => { });
    t.mock.method(console, "warn", () => { });

    await t.test("resposta atrasada de uma conta não aparece na outra", async () => {
        const { raDb } = openTestDb();
        await raDb.saveWantToPlay("A", [row(1)]);
        await raDb.saveWantToPlay("B", [row(2)]);
        const env = openScreen(raDb);
        await sleep(40);
        env.list = async () => { await sleep(80); return { results: [item(1), item(11)] }; };
        env.pull.onRefresh();
        await sleep(10);
        env.account(null);
        await sleep(10);
        assert.deepEqual(env.jumps, ["GameList"]);
        env.account("B");
        await sleep(150);
        assert.deepEqual(env.ids(), [2]);
        env.leave();
    });

    await t.test("resposta que chega depois de sair e limpar o banco não é gravada", async () => {
        const { db, raDb } = openTestDb();
        await raDb.saveWantToPlay("A", [row(1)]);
        const env = openScreen(raDb);
        await sleep(40);
        env.list = async () => { await sleep(60); return { results: [item(1)] }; };
        env.pull.onRefresh();
        env.leave();
        await db.clearDB();
        await sleep(100);
        assert.equal(await raDb.countWantToPlay("A"), 0);
    });

    await t.test("lista esvaziada no site some ao entrar de novo", async () => {
        const { raDb } = openTestDb();
        await raDb.saveWantToPlay("A", [row(1), row(2)]);
        const env = openScreen(raDb);
        await sleep(40);
        assert.deepEqual(env.ids(), [1, 2]);
        await raDb.saveWantToPlay("A", []);
        env.focus();
        await sleep(40);
        assert.deepEqual(env.ids(), []);
        env.leave();
    });

    await t.test("primeira busca falhou: tenta de novo ao entrar, até conseguir", async () => {
        const { raDb } = openTestDb();
        const env = openScreen(raDb);
        env.list = async () => { throw new Error("sem internet"); };
        await sleep(40);
        const failed = env.calls;
        env.list = async () => ({ results: [item(3)] });
        env.focus();
        await sleep(40);
        assert.equal(env.calls, failed + 1);
        assert.deepEqual(env.ids(), [3]);
        env.focus();
        await sleep(40);
        assert.equal(env.calls, failed + 1);
        env.leave();
    });

    await t.test("depois de atualizar, entrar de novo não refaz a lista", async () => {
        const { raDb } = openTestDb();
        await raDb.saveWantToPlay("A", [row(1)]);
        const env = openScreen(raDb);
        await sleep(40);
        env.list = async () => ({ results: [item(3), item(1), item(2), item(1)] });
        env.pull.onRefresh();
        await sleep(40);
        assert.deepEqual(env.ids(), [1, 2, 3]);
        const before = env.changes;
        env.focus();
        await sleep(40);
        assert.equal(env.changes, before);
        env.leave();
    });

    await t.test("visita: muda a cada entrada na aba e é null fora dela", async () => {
        const { raDb } = openTestDb();
        const env = openScreen(raDb);
        await sleep(20);
        env.focus(); // voltou da tela do jogo: mesma visita
        await sleep(20);
        env.selectTab(0);
        await sleep(20);
        env.selectTab(1);
        await sleep(20);
        assert.deepEqual(env.visits, [1, null, 2]);
        env.leave();
    });
});

test("tab bar: um painel fechado que monta não a mostra por cima de outro aberto", async () => {
    const overlay = load("src/utils/overlayBar.js");
    const none = () => null;
    const component = { __esModule: true, default: none };
    const RadioSheet = load("src/components/RadioSheet.jsx", {
        "@expo/vector-icons": { Ionicons: none },
        "react-native": {
            Animated: { Value: class { setValue() { } }, View: none, timing: () => ({ start() { } }) },
            BackHandler: { addEventListener: () => ({ remove() { } }) },
            Dimensions: { get: () => ({ height: 800 }) },
            ScrollView: none, StyleSheet: { create: x => x }, Text: none, View: none,
        },
        "@/src/components/ui/Pressable": component,
        "@/src/components/SheetRows": { OptionRow: none },
        "@/src/components/UnderlineTabs": component,
        "react-native-safe-area-context": { useSafeAreaInsets: () => ({ bottom: 0 }) },
        "@/src/components/ui": { AppText: none },
        "@/src/i18n/LanguageContext": { useLanguage: () => ({ t: x => x }) },
        "@/src/theme/colors": { COLORS: {}, FONTS: {} },
        "@/src/utils/overlayBar": overlay,
    }).default;
    const open = mount(RadioSheet, { visible: true, options: [], onClose() { } });
    await sleep(20);
    const closed = mount(RadioSheet, { visible: false, options: [], onClose() { } });
    await sleep(20);
    assert.equal(overlay.getOverlayOpen(), true);
    closed.unmount();
    await sleep(20);
    assert.equal(overlay.getOverlayOpen(), true);
    open.unmount();
    await sleep(20);
    assert.equal(overlay.getOverlayOpen(), false);
});
