const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");
const { load, ROOT } = require("./helpers/load");

let opened = null; // ["app" | "sistema", href ou url]
const appLeave = load("src/utils/appLeave.js");
const { isSteamUrl, openLink, setInAppBrowser } = load("src/utils/openLink.js", {
    "expo-router": { router: { push: (href) => { opened = ["app", href]; } } },
    "react-native": { Linking: { openURL: async (url) => { opened = ["sistema", url]; } } },
    "@/src/utils/appLeave": appLeave,
});

/** Para onde o link vai: "app", "sistema" ou null (nada). */
function destination(inApp, url) {
    opened = null;
    setInAppBrowser(inApp);
    openLink(url);
    return opened?.[0] ?? null;
}

test("isSteamUrl: só os domínios da Steam", () => {
    for (const url of [
        "https://store.steampowered.com/app/10", "https://steamcommunity.com/dev/apikey",
        "http://STEAMCOMMUNITY.com", "https://s.team/p/x", "https://steamcommunity.com:443/x",
    ]) assert.equal(isSteamUrl(url), true, url);
    for (const url of [
        "https://bus.team/", "https://notsteamcommunity.com/", "https://steamcommunity.com.evil.com/",
        "https://google.com/?q=steamcommunity.com", "https://google.com/steamcommunity.com/", "", null,
    ]) assert.equal(isSteamUrl(url), false, String(url));
});

test("openLink: https segue a opção do Perfil", () => {
    assert.equal(destination(true, "https://retroachievements.org"), "app");
    assert.equal(destination(false, "https://retroachievements.org"), "sistema");
});

test("openLink: Steam, http:// e outros esquemas sempre vão para o sistema", () => {
    for (const inApp of [true, false]) {
        for (const url of ["https://store.steampowered.com/app/1", "http://exemplo.com/guia", "steam://run/1", "mailto:a@b.c"]) {
            assert.equal(destination(inApp, url), "sistema", url);
        }
    }
    for (const url of ["", null, undefined]) assert.equal(destination(true, url), null);
});

// ---------- a URL chega inteira à tela, passando pelo expo-router real ----------

const BUILD = path.join(ROOT, "node_modules", "expo-router", "build");

/** Parser de rotas do expo-router instalado (com os imports nativos trocados). */
function loadRouterParser() {
    const dir = path.join(BUILD, "fork");
    const run = (file) => {
        const mod = { exports: {} };
        const req = createRequire(path.join(dir, file));
        const stub = (name) => {
            if (name.startsWith("./getStateFromPath-forks")) return run("getStateFromPath-forks.js");
            if (name === "expo-constants") return { default: { expoConfig: {} } };
            if (name === "react-native") return {};
            try { return req(name); } catch { return { validatePathConfig() { } }; }
        };
        new Function("module", "exports", "require", "process", fs.readFileSync(path.join(dir, file), "utf8"))(
            mod, mod.exports, stub, { env: { EXPO_OS: "android" } }
        );
        return mod.exports;
    };
    return run("getStateFromPath.js").getStateFromPath;
}

/** O que `useLocalSearchParams().url` devolve para o href que o openLink abriu. */
function urlOnScreen(href) {
    const { resolveHref } = require(path.join(BUILD, "link", "href.js"));
    const params = loadRouterParser()(resolveHref(href), { screens: { web: "web" } }).routes[0].params;
    const source = fs.readFileSync(path.join(BUILD, "hooks.js"), "utf8")
        .match(/function useLocalSearchParams\(\) \{[\s\S]*?\n\}/)[0];
    const readParams = new Function("react_1", "Route_1", `${source}; return useLocalSearchParams;`)(
        { default: { use: () => params } }, { LocalRouteParamsContext: {} }
    );
    return readParams().url;
}

test("openLink: a URL chega intacta ao navegador interno", () => {
    for (const name of ["Super Metroid", "Ratchet & Clank", "100% Orange Juice", "C# Game", "Sonic + Tails", "Who? What?", "Pokémon"]) {
        const url = `https://www.google.com/search?q=${encodeURIComponent(`${name} Achievement Guide`)}`;
        assert.equal(destination(true, url), "app");
        assert.equal(urlOnScreen(opened[1]), url, name);
    }
});

test("abrir fora do app marca a saída (não instala a atualização nela); o navegador interno não", () => {
    setInAppBrowser(true);
    appLeave.clearExternalLeave();
    openLink("https://example.com/");
    assert.equal(appLeave.isRealLeave(), true); // ficou dentro do app
    openLink("https://store.steampowered.com/app/1");
    assert.equal(appLeave.isRealLeave(), false); // saiu para o app da Steam
    assert.equal(appLeave.isRealLeave(), true); // a marca vale para uma saída só
});

test("tela que segura a instalação: nenhuma saída conta até soltar", () => {
    const release = appLeave.holdAutoInstall();
    assert.equal(appLeave.isRealLeave(), false);
    release();
    release(); // soltar duas vezes não desconta de outra tela
    assert.equal(appLeave.isRealLeave(), true);
});
