/**
 * Sair, limpar o banco e desconectar uma plataforma com o código real das
 * contas, das abas, da sincronização (Steam e RA) e do banco. Só a rede, o
 * armazenamento e os componentes visuais são falsos; rede e banco demoram um
 * pouco, para a saída cair no meio da sincronização.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { mount } = require("./helpers/react");
const React = require("react");
const { load } = require("./helpers/load");
const { openTestDb, sqlite } = require("./helpers/db");

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const skip = !sqlite && "precisa do node:sqlite";
const range = (n) => Array.from({ length: n }, (_, i) => i + 1);
const GAMES = 60;

async function until(what, condition) {
    for (let i = 0; i < 1000; i++) {
        if (await condition()) return;
        await sleep(5);
    }
    throw new Error(`não aconteceu: ${what}`);
}

/** O app aberto com as duas contas conectadas. */
function openApp() {
    const storage = new Map([["@accounts", JSON.stringify({ steam: { steamId: "7" }, ra: { ulid: "A", user: "eu" } })]]);
    const { raw, db, raDb } = openTestDb({ delay: 1 });
    const env = { raw, db, raDb, calls: { schema: [] }, redirects: [], auth: null, library: null, stops: 0, netDelay: 3 };
    const net = (fn) => async (...args) => { await sleep(env.netDelay); return fn(...args); };
    const none = () => null;
    const component = { __esModule: true, default: none };

    const asyncStorage = {
        __esModule: true,
        default: {
            getItem: async (k) => storage.get(k) ?? null,
            setItem: async (k, v) => { storage.set(k, v); },
            removeItem: async (k) => { storage.delete(k); },
        },
    };
    const steamApi = {
        getOwnedGames: net(() => ({
            games: range(GAMES).map(appid => ({ appid, name: `S${appid}`, playtime_forever: 100 - appid, playtime_2weeks: appid <= 3 ? 10 : 0 })),
        })),
        GetSchemaForGame: net((appid) => { env.calls.schema.push(appid); return { ok: true }; }),
        getStoreAssets: net((ids) => new Map(ids.map(id => [id, { capsuleUrl: `c${id}`, headerUrl: `h${id}` }]))),
    };
    const raApi = {
        getUserCompletionProgress: net(() => ({
            results: range(5).map(id => ({ GameID: id, Title: `R${id}`, ConsoleID: 1, MaxPossible: 10, NumAwarded: 1, NumAwardedHardcore: 1 })),
        })),
        getUserRecentlyPlayedGames: net(() => []),
        getUserWantToPlayList: net(() => ({ results: range(3).map(id => ({ ID: id + 100, Title: `Q${id}` })) })),
        raMedia: x => x,
        raBadge: x => x,
    };

    const t = (key) => key; // a mesma função sempre, como no app
    const language = { useLanguage: () => ({ t, language: "pt" }) };
    const toast = { showToast: none };
    const auth = load("src/context/AuthContext.jsx", {
        "@react-native-async-storage/async-storage": asyncStorage,
        "@/src/config/apiKeyStore": { getApiKey: () => "key", loadApiKeys: async () => { } },
        "@/src/platforms/ra/gameStats": { stopGameStats: () => { env.stops++; } },
    });
    const achievements = {
        computeProgress: (list) => ({ unlocked: list.length, total: list.length }),
        fetchAndMergeAchievements: net(() => [{ achieved: true }]),
        getGameCounts: () => ({ unlocked: 1, total: 1, percent: 100 }),
    };
    const steamAdapter = load("src/platforms/steam/adapter.js", {
        "@/src/utils/achievements": achievements,
        "@/src/utils/cdn": { capsuleUri: none, headerUri: none, imageCandidates: () => [] },
    });
    const raAdapter = load("src/platforms/ra/adapter.js", {
        "@/src/api/retroachievements": raApi, "@/src/utils/raDate": { parseRaDate: () => null }, "./title": load("src/platforms/ra/title.js"),
    });
    const downloadSpeed = load("src/utils/downloadSpeed.js");
    const { default: useLibrary } = load("src/hooks/useLibrary.js", {
        "@react-native-async-storage/async-storage": asyncStorage,
        "@/src/context/AuthContext": auth,
        "@/src/context/SettingsContext": { useSettings: () => ({ settings: {} }) },
        "@/src/database/db": { parseJson: (v) => (typeof v === "string" ? JSON.parse(v) : v ?? null) },
        "@/src/hooks/useHltb": { refreshHltb: async () => null },
        "@/src/utils/gameEvents": load("src/utils/gameEvents.js"),
        "@/src/platforms": { PLATFORM_ORDER: ["steam", "ra"], PLATFORMS: { steam: steamAdapter, ra: raAdapter } },
        "@/src/platforms/ra/useRaLibrary": load("src/platforms/ra/useRaLibrary.js", {
            "@/src/api/retroachievements": raApi, "@/src/database/raDb": raDb, "@/src/i18n/LanguageContext": language,
            "./adapter": raAdapter, "@/src/utils/toast": toast,
        }),
        "@/src/platforms/steam/useSteamLibrary": load("src/platforms/steam/useSteamLibrary.js", {
            "@/src/api/steam": steamApi, "@/src/database/db": db, "@/src/hooks/useStaleGuard": load("src/hooks/useStaleGuard.js"), "@/src/i18n/langStore": { getLanguageStore: () => "pt" },
            "@/src/i18n/LanguageContext": language, "@/src/utils/achievements": achievements, "@/src/utils/toast": toast,
            "@/src/utils/downloadSpeed": downloadSpeed, "@/src/utils/pool": load("src/utils/pool.js"),
        }),
    });

    const Library = () => { env.library = useLibrary(); return null; };
    const Tabs = () => React.createElement(Library);
    Tabs.Screen = none;
    let setScreen;
    const router = { replace: (path) => { env.redirects.push(path); setScreen(path); } };
    const { default: TabsLayout } = load("app/(tabs)/_layout.jsx", {
        "@expo/vector-icons/Ionicons": component,
        "expo-navigation-bar": { setButtonStyleAsync: none },
        "expo-router": { Tabs, useRouter: () => router },
        "react-native": { StatusBar: none, StyleSheet: { create: x => x }, Text: none, View: ({ children }) => children },
        "@/src/components/ui/Pressable": component,
        "@/src/components/HltbBridge": { __esModule: true, default: none },
        "../globals.css": {},
        "@/src/context/AuthContext": auth,
        "@/src/i18n/LanguageContext": language,
        "@/src/theme/colors": { COLORS: {}, FONTS: {} },
        "@/src/utils/overlayBar": load("src/utils/overlayBar.js"),
        "@/src/utils/downloadSpeed": downloadSpeed,
        "@/src/utils/toast": toast,
    });
    const Root = () => {
        const [screen, set] = React.useState("/(tabs)");
        setScreen = set;
        env.auth = React.useContext(auth.AuthContext);
        return screen === "/(tabs)" ? React.createElement(TabsLayout) : null; // senão, login
    };
    const view = mount(() => React.createElement(auth.AuthProvider, null, React.createElement(Root)), {});

    env.close = view.unmount;
    /** Como o "Sair" das Configurações. */
    env.logout = async () => {
        await env.auth.disconnect("steam");
        await env.auth.disconnect("ra");
        await until("voltar para o login", () => env.redirects.length > 0);
    };
    /** Conecta as duas contas e entra no app de novo. */
    env.login = async () => {
        await env.auth.connect("steam", { steamId: "7" });
        await env.auth.connect("ra", { ulid: "A", user: "eu" });
        env.redirects.length = 0;
        setScreen("/(tabs)");
    };
    /** Linhas salvas em cada tabela que não está vazia. */
    env.saved = () => Object.fromEntries(
        raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all()
            .map(({ name }) => [name, raw.prepare(`SELECT COUNT(*) AS n FROM ${name}`).get().n])
            .filter(([, n]) => n > 0)
    );
    env.synced = () => until("sincronizar tudo", () => {
        const s = env.saved();
        return s.games_7 === GAMES && s.ra_games_A === 5 && s.ra_want_to_play_A === 3
            && env.library && !env.library.syncing && !env.library.refreshingRecent;
    });
    return env;
}
const ALL = { games_7: GAMES, ra_games_A: 5, ra_want_to_play_A: 3 };

test("contas: sair, limpar e desconectar", { skip }, async (t) => {
    t.mock.method(console, "log", () => { });
    t.mock.method(console, "warn", () => { });
    t.mock.method(console, "error", () => { });

    for (const games of [1, 20, 45]) {
        await t.test(`sair com ${games}+ jogos da Steam sincronizados e limpar: nada volta`, async () => {
            const app = openApp();
            await until("começar a sincronizar", () => app.calls.schema.length >= games);
            await app.logout();
            await app.db.clearDB();
            await sleep(250);
            assert.deepEqual(app.saved(), {});
            assert.ok(app.calls.schema.length < GAMES, "a sincronização deveria ter parado");
            assert.deepEqual(app.redirects, ["/(auth)/login"]);
            app.close();
        });
    }

    await t.test("segurar um jogo para atualizar, sair e limpar: o jogo não volta", async () => {
        const app = openApp();
        await app.synced();
        app.netDelay = 100; // a resposta chega depois da limpeza
        app.library.refreshGame({ platform: "steam", id: 5 });
        await app.logout();
        await app.db.clearDB();
        await sleep(700);
        assert.deepEqual(app.saved(), {});
        app.close();
    });

    await t.test("entrar de novo depois de limpar: tudo baixa do zero", async () => {
        const app = openApp();
        await app.synced();
        await app.logout();
        await app.db.clearDB();
        assert.deepEqual(app.saved(), {});

        app.calls.schema.length = 0;
        await app.login();
        await app.synced();
        assert.deepEqual(app.saved(), ALL);
        assert.equal(new Set(app.calls.schema).size, GAMES);
        assert.equal(app.library.games.length, GAMES);
        app.close();
    });

    await t.test("entrar de novo sem limpar: usa o que está salvo", async () => {
        const app = openApp();
        await app.synced();
        await app.logout();
        app.calls.schema.length = 0;
        await app.login();
        await until("mostrar a lista", () => app.library?.games.length === GAMES);
        await app.synced();
        assert.ok(new Set(app.calls.schema).size <= 3, "só os recentes são atualizados");
        app.close();
    });

    await t.test("desconectar só o RA: fica no app, na Steam, e a Steam continua", async () => {
        const app = openApp();
        await app.synced();
        app.library.setActive("ra");
        await until("mostrar o RA", () => app.library.active === "ra" && app.library.games.length === 5);

        await app.auth.disconnect("ra");
        await until("mostrar a Steam", () => app.library.active === "steam");
        await sleep(50);
        assert.deepEqual(app.redirects, []);
        assert.deepEqual(app.library.platforms, ["steam"]);
        assert.equal(app.library.games.length, GAMES);
        assert.equal(app.library.wantToPlayCount, 0);
        assert.equal(app.stops, 1); // a busca dos tempos de mastery usa a key do RA

        // conectar de volta
        await app.auth.connect("ra", { ulid: "A", user: "eu" });
        await until("voltar o RA", () => app.library.active === "ra" && app.library.games.length === 5);
        assert.equal(app.library.wantToPlayCount, 3);
        app.close();
    });

    await t.test("desconectar só o RA durante a sincronização dele: nada do RA aparece", async () => {
        const app = openApp();
        await until("abrir", () => app.library?.platforms.length === 2);
        await app.auth.disconnect("ra");
        await sleep(150);
        assert.deepEqual(app.redirects, []);
        assert.equal(app.library.wantToPlayCount, 0);
        assert.deepEqual(app.library.platforms, ["steam"]);
        await until("a Steam terminar", () => app.saved().games_7 === GAMES);
        app.close();
    });
});
