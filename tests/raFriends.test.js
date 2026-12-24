/** Amigos do RA (RaFriends.jsx) com banco real: resposta que chega depois de sair. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { mount } = require("./helpers/react");
const React = require("react");
const { load } = require("./helpers/load");
const { openTestDb, sqlite } = require("./helpers/db");

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

test("amigos do RA: sair e limpar durante a busca não grava a lista de volta", { skip: !sqlite && "precisa do node:sqlite" }, async (t) => {
    t.mock.method(console, "log", () => { });
    const { db, raDb } = openTestDb();
    const none = () => null;
    const component = { __esModule: true, default: none };
    const AuthContext = React.createContext({ accounts: { ra: { ulid: "A" } } });
    let delay = 0, asked = 0;
    const following = async () => { asked++; await sleep(delay); return { results: [{ ULID: "B", User: "amigo", Points: 5 }] }; };
    const tr = (key) => key;
    const RaFriends = load("src/screens/RaFriends.jsx", {
        "@expo/vector-icons": { Ionicons: none },
        "@shopify/flash-list": { FlashList: none },
        "react-native": { ActivityIndicator: none, Image: none, StyleSheet: { create: x => x }, Text: none, View: none },
        "@/src/api/retroachievements": { getUsersIFollow: following, getUsersFollowingMe: async () => ({ results: [] }), raUserPic: none },
        "@/src/components/PullToRefresh": component,
        "@/src/components/ListControls": { GameSearchField: none, SortLine: none },
        "@/src/components/RadioSheet": component,
        "@/src/screens/RaFeed": component,
        "@/src/hooks/useFeedPeopleFilter": {
            __esModule: true,
            default: () => ({ hidden: new Set(), people: [], label: "", filtered: false, clear() { }, sheet: { visible: false, selected: new Set(), open() { }, close() { }, toggle() { }, showAll() { }, hideAll() { } } }),
        },
        "@/src/utils/friendSort": load("src/utils/friendSort.js", { "@/src/utils/compareText": load("src/utils/compareText.js") }),
        "@/src/components/UnderlineTabs": component,
        "@/src/components/ui": { AppText: none, Button: none },
        "@/src/components/ui/Pressable": component,
        "@/src/context/AuthContext": { AuthContext },
        "@/src/database/raDb": raDb,
        "@/src/hooks/useStaleGuard": load("src/hooks/useStaleGuard.js"),
        "@/src/i18n/LanguageContext": { useLanguage: () => ({ t: tr }) },
        "@/src/theme/colors": { COLORS: {}, FONTS: {} },
    }).default;
    const visit = async () => {
        const before = asked;
        const view = mount(RaFriends, { navigation: {} });
        while (asked === before) await sleep(2);
        return view;
    };

    const first = await visit();
    await sleep(50);
    assert.equal((await raDb.getRaFriends("A")).length, 1); // sem sair, grava
    first.unmount();

    delay = 100;
    const second = await visit();
    second.unmount();
    await db.clearDB();
    await sleep(200);
    assert.equal((await raDb.getRaFriends("A")).length, 0);
});
