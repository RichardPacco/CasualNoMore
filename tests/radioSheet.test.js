/** Painel de escolha (RadioSheet.jsx): fechar usa sempre o onClose atual. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { mount } = require("./helpers/react"); // antes do React: define o NODE_ENV
const { load } = require("./helpers/load");

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const none = () => null;
const component = { __esModule: true, default: none };

function loadSheet() {
    const back = { handler: null };
    const RadioSheet = load("src/components/RadioSheet.jsx", {
        "@expo/vector-icons": { Ionicons: none },
        "react-native": {
            // a animação termina na hora
            Animated: { Value: class { setValue() { } }, View: none, timing: () => ({ start: (done) => done?.({ finished: true }) }) },
            BackHandler: { addEventListener: (_, fn) => { back.handler = fn; return { remove() { back.handler = null; } }; } },
            Dimensions: { get: () => ({ height: 800 }) },
            ScrollView: none, StyleSheet: { create: x => x }, Text: none, View: none,
        },
        "@/src/components/ui/Pressable": component,
        "@/src/components/SheetRows": { OptionRow: none },
        "@/src/components/UnderlineTabs": component,
        "@/src/components/ui": { AppText: none },
        "@/src/i18n/LanguageContext": { useLanguage: () => ({ t: x => x }) },
        "@/src/theme/colors": { COLORS: {}, FONTS: {} },
        "@/src/utils/overlayBar": { openOverlay: () => () => { } },
    }).default;
    return { RadioSheet, back };
}

test("painel: o voltar do Android fecha com o onClose atual (escolhas feitas com o painel aberto valem)", async () => {
    const { RadioSheet, back } = loadSheet();
    const closedWith = [];
    const props = { visible: true, options: [], selected: new Set(), multiple: true, onSelect() { } };
    // o onClose muda a cada escolha (lê o rascunho daquele render)
    const view = mount(RadioSheet, { ...props, onClose: () => closedWith.push("abriu") });
    await sleep(20);
    view.update({ ...props, onClose: () => closedWith.push("depois de escolher") });
    await sleep(20);
    assert.ok(back.handler, "o painel aberto escuta o voltar");
    back.handler();
    await sleep(20);
    assert.deepEqual(closedWith, ["depois de escolher"]);
    view.unmount();
});
