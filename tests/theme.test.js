/** Esquemas de cores (src/theme/theme.js) com o armazenamento e o StyleSheet falsos. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");

/** O módulo carregado do zero, com `saved` no armazenamento. */
function open(saved) {
    const storage = new Map(saved === undefined ? [] : [["@color_scheme", saved]]);
    const colors = { bg: "#000", accent: "#000", text: "#E8EEF6", gold: "#FFB300" };
    const theme = load("src/theme/theme.js", {
        "expo-sqlite/kv-store": {
            __esModule: true,
            default: {
                getItemSync: (k) => { if (saved === "quebra") throw new Error("disco"); return storage.get(k) ?? null; },
                setItemSync: (k, v) => storage.set(k, v),
            },
        },
        "react-native": { StyleSheet: { create: (s) => s } },
        "./colors": { COLORS: colors },
    });
    return { theme, colors, storage };
}

test("abre no padrão e com a escolha salva; o que não existe volta para o padrão", () => {
    assert.deepEqual(open().theme.getScheme(), { accent: "white", background: "black" });
    const saved = open(JSON.stringify({ accent: "pink", background: "black" }));
    assert.deepEqual(saved.theme.getScheme(), { accent: "pink", background: "black" });
    assert.equal(saved.colors.accent, "#F472B6");
    assert.equal(saved.colors.bg, "#000000");
    assert.deepEqual(open(JSON.stringify({ accent: "laranja", background: 3 })).theme.getScheme(), { accent: "white", background: "black" });
    assert.deepEqual(open("{não é json").theme.getScheme(), { accent: "white", background: "black" });
    assert.deepEqual(open("quebra").theme.getScheme(), { accent: "white", background: "black" });
});

test("toda cor e todo fundo têm nome traduzido e as mesmas chaves", () => {
    const { theme } = open();
    const tr = load("src/i18n/translations.js");
    const texts = tr.translations ?? tr.default ?? tr;
    const colorKeys = Object.keys(require("../src/theme/colors.js").COLORS);
    for (const [id, a] of Object.entries(theme.ACCENTS)) {
        assert.match(a.accent, /^#[0-9A-F]{6}$/i, id);
        assert.match(a.strong, /^#[0-9A-F]{6}$/i, id);
        assert.ok(texts[a.label]?.pt && texts[a.label]?.en, `${id}: tradução ${a.label}`);
        if (a.lightLabel) assert.ok(texts[a.lightLabel]?.pt && texts[a.lightLabel]?.en, `${id}: tradução ${a.lightLabel}`);
    }
    for (const [id, b] of Object.entries(theme.BACKGROUNDS)) {
        for (const k of theme.SURFACE_KEYS) assert.match(b[k] ?? "", /^#[0-9A-F]{6}$/i, `${id}.${k}`);
        // só troca cores que existem no tema
        for (const k of Object.keys(b.colors ?? {})) assert.ok(colorKeys.includes(k), `${id}.colors.${k}`);
        assert.ok(texts[b.label]?.pt && texts[b.label]?.en, `${id}: tradução ${b.label}`);
    }
});

test("trocar refaz os estilos, salva, avisa e guarda para onde voltar", () => {
    const { theme, colors, storage } = open();
    const styles = theme.themedStyles(() => ({ box: { backgroundColor: colors.bg, borderColor: colors.accent } }));
    const sameObject = styles;
    theme.setScheme({ accent: "mint" }, { returnTo: "/(tabs)/SettingsStack" });
    assert.equal(styles, sameObject);
    assert.equal(styles.box.borderColor, "#2DD4BF");
    assert.equal(styles.box.backgroundColor, "#000000");
    assert.equal(colors.accentSoft, "rgba(45, 212, 191, 0.14)");
    assert.deepEqual(JSON.parse(storage.get("@color_scheme")), { accent: "mint", background: "black" });
    assert.equal(theme.consumeReturnTo(), "/(tabs)/SettingsStack");
    assert.equal(theme.consumeReturnTo(), null);

    theme.setScheme({ background: "night" });
    assert.equal(styles.box.backgroundColor, "#0A0E15");
    assert.equal(styles.box.borderColor, "#2DD4BF");
});

test("withAlpha", () => {
    const { theme } = open();
    assert.equal(theme.withAlpha("#0A0E15", 0.6), "rgba(10, 14, 21, 0.6)");
});

test("roda de cores: tom livre vira cor, é salvo e volta ao abrir", () => {
    const { theme, colors, storage } = open();
    theme.setScheme({ accent: 30 });
    assert.equal(theme.getScheme().accent, 30);
    assert.equal(colors.accent, theme.hueColors(30).accent);
    assert.match(colors.accent, /^#[0-9A-F]{6}$/);
    assert.equal(theme.hueOf(colors.accent), 30);
    const reopened = open(storage.get("@color_scheme"));
    assert.equal(reopened.theme.getScheme().accent, 30);
    assert.equal(reopened.colors.accent, colors.accent);
    // fora da faixa dá a volta; o que não é número nem cor pronta volta para o padrão
    assert.equal(theme.normalizeScheme({ accent: 400.4 }).accent, 40);
    assert.equal(theme.normalizeScheme({ accent: -30 }).accent, 330);
    assert.equal(theme.normalizeScheme({ accent: NaN }).accent, "white");
    assert.equal(theme.normalizeScheme({ accent: "200" }).accent, "white");
});

test("hueOf das cores prontas", () => {
    const { theme } = open();
    assert.equal(theme.hueOf("#FF0000"), 0);
    assert.equal(theme.hueOf("#00FF00"), 120);
    assert.equal(theme.hueOf("#0000FF"), 240);
    assert.equal(theme.hueOf("#808080"), 0);
});

test("fundo claro: texto escuro, destaque mais escuro, e voltar ao escuro restaura tudo", () => {
    const { theme, colors } = open();
    const darkText = colors.text;
    theme.setScheme({ background: "light", accent: "blue" });
    assert.equal(theme.isLightScheme(), true);
    assert.equal(colors.bg, "#F4F6FA");
    assert.equal(colors.text, "#0F172A");
    assert.equal(colors.gold, "#C27A00");
    // mesmo tom do azul, bem mais escuro que o do tema escuro
    assert.equal(theme.hueOf(colors.accent), theme.hueOf("#4FB3FF"));
    assert.notEqual(colors.accent, "#4FB3FF");
    theme.setScheme({ accent: 120 });
    assert.equal(colors.accent, theme.hueColors(120, true).accent);

    theme.setScheme({ background: "night" });
    assert.equal(theme.isLightScheme(), false);
    assert.equal(colors.text, darkText);
    assert.equal(colors.gold, "#FFB300");
    assert.equal(colors.accent, theme.hueColors(120).accent);
});

test("cor branca: branca no fundo escuro e preta (com nome próprio) no claro, sem perder o texto sobre ela", () => {
    const { theme, colors } = open();
    theme.setScheme({ accent: "white" });
    assert.equal(theme.getScheme().accent, "white");
    assert.equal(colors.accent, theme.ACCENTS.white.accent);
    theme.setScheme({ background: "light" });
    assert.equal(colors.accent, theme.ACCENTS.white.light.accent);
    assert.equal(colors.onAccent, "#FFFFFF");
});
