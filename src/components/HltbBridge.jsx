import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";
import { HltbError, setHltbTransport } from "@/src/api/hltb";

/**
 * Navegador escondido para a busca do HowLongToBeat. No celular o site
 * responde aos pedidos diretos com um desafio contra robôs (Fastly "Client
 * Challenge"), que só um navegador resolve. Este componente abre uma WebView
 * de 1×1 px num endereço leve do site (a rota do token, sem anúncios), deixa
 * o desafio se resolver e faz a busca de dentro da página, como o próprio
 * site faz. Só existe enquanto há buscas: some depois de um tempo parado.
 *
 * Montado uma vez no layout das abas. Registra o transporte em api/hltb.js.
 */

const ORIGIN = "https://howlongtobeat.com";
const startUrl = () => `${ORIGIN}/api/search/site/init?t=${Date.now()}`;
// tempo para a página ficar pronta (inclui resolver o desafio)
const READY_MS = 20000;
// tempo para uma busca responder
const SEARCH_MS = 15000;
// some depois de parado
const IDLE_MS = 60000;

// estado compartilhado entre o transporte (fora do React) e o componente
const bridge = {
    activate: null,     // liga/desliga a WebView (setState do componente)
    webview: null,      // ref da WebView
    ready: false,
    sawChallenge: false, // a página mostrou o desafio desde que ligou
    reload: null,       // recarrega a página (setState do componente)
    needsReload: false, // a última carga deu erro: recarrega na próxima busca
    waiters: [],        // quem espera a página ficar pronta
    pending: new Map(), // buscas esperando resposta, por id
    seq: 0,
    idleTimer: null,
};

/** Libera quem espera a página: `error` null = pronta; senão rejeita com ele. */
function settleWaiters(error = null) {
    const waiters = bridge.waiters;
    bridge.waiters = [];
    waiters.forEach(w => (error ? w.reject(error) : w.resolve()));
}

/** Rejeita tudo que está esperando (página com erro ou componente saiu). */
function failAll(error) {
    settleWaiters(error);
    for (const [id, waiting] of bridge.pending) {
        bridge.pending.delete(id);
        waiting.reject(error);
    }
}

/** Liga a WebView (se preciso) e espera a página do site ficar pronta. */
function whenReady() {
    clearTimeout(bridge.idleTimer);
    if (!bridge.activate) return Promise.reject(new HltbError("network", "navegador escondido indisponível"));
    bridge.activate(true);
    if (bridge.needsReload) {
        bridge.needsReload = false;
        bridge.ready = false;
        bridge.reload?.();
    }
    if (bridge.ready) return Promise.resolve();
    return new Promise((resolve, reject) => {
        const waiter = { resolve, reject };
        bridge.waiters.push(waiter);
        setTimeout(() => {
            if (!bridge.waiters.includes(waiter)) return;
            bridge.waiters = bridge.waiters.filter(w => w !== waiter);
            // só é "barrado" se o desafio apareceu e não se resolveu; página
            // lenta ou sem internet é falha passageira (tenta na próxima)
            reject(bridge.sawChallenge
                ? new HltbError("blocked", "desafio não resolvido a tempo")
                : new HltbError("network", "página não carregou a tempo"));
        }, READY_MS);
    });
}

/** Desliga a WebView depois de um tempo sem buscas. */
function scheduleIdle() {
    clearTimeout(bridge.idleTimer);
    bridge.idleTimer = setTimeout(() => {
        if (bridge.pending.size > 0 || bridge.waiters.length > 0) return;
        bridge.ready = false;
        bridge.activate?.(false);
    }, IDLE_MS);
}

/** Script que roda dentro da página: pega o token e faz a busca. */
function searchScript(id, body) {
    return `(async () => {
        const post = (m) => window.ReactNativeWebView.postMessage(JSON.stringify(Object.assign({ id: ${id} }, m)));
        try {
            const init = await fetch("/api/search/site/init?t=" + Date.now());
            const initText = await init.text();
            if (!initText.trim().startsWith("{")) { post({ challenge: true }); return; }
            const token = JSON.parse(initText).token;
            const res = await fetch("/api/search/site", {
                method: "POST",
                headers: { "Content-Type": "application/json", "x-auth-token": token },
                body: ${JSON.stringify(JSON.stringify(body))},
            });
            post({ status: res.status, text: await res.text() });
        } catch (e) {
            post({ error: String(e && e.message || e) });
        }
    })(); true;`;
}

/** Uma busca pela página; `retry`: se cair num desafio, espera resolver e tenta de novo. */
async function runSearch(body, retry = true) {
    await whenReady();
    const id = ++bridge.seq;
    const result = await new Promise((resolve, reject) => {
        bridge.pending.set(id, { resolve, reject });
        bridge.webview?.injectJavaScript(searchScript(id, body));
        setTimeout(() => {
            if (!bridge.pending.has(id)) return;
            bridge.pending.delete(id);
            reject(new HltbError("network", "busca sem resposta"));
        }, SEARCH_MS);
    });
    if (result.challenge) {
        if (!retry) throw new HltbError("blocked", "desafio na busca");
        // recarrega a página para o navegador resolver o desafio de novo
        bridge.ready = false;
        bridge.webview?.injectJavaScript(`window.location.replace(${JSON.stringify(startUrl())}); true;`);
        return runSearch(body, false);
    }
    if (result.error) throw new HltbError("network", result.error);
    return { status: result.status, text: result.text };
}

/** Transporte registrado em api/hltb.js. */
async function transport(body) {
    try {
        return await runSearch(body);
    } finally {
        scheduleIdle();
    }
}

// a página terminou de carregar: é o desafio ou já é a resposta do site?
const PAGE_CHECK = `(function () {
    var text = (document.body && document.body.innerText || "").trim();
    window.ReactNativeWebView.postMessage(JSON.stringify({ page: true, ok: text.charAt(0) === "{" }));
})(); true;`;

export default function HltbBridge() {
    const [active, setActive] = useState(false);
    const ref = useRef(null);
    // endereço fixo enquanto ligada (um novo só ao religar)
    const [uri, setUri] = useState(startUrl);

    useEffect(() => {
        bridge.activate = (on) => {
            if (on) setUri(u => (bridge.webview ? u : startUrl()));
            if (on && !bridge.webview) bridge.sawChallenge = false;
            setActive(on);
        };
        // endereço novo = a WebView carrega de novo (depois de um erro)
        bridge.reload = () => setUri(startUrl());
        setHltbTransport(transport);
        return () => {
            bridge.activate = null;
            bridge.reload = null;
            bridge.ready = false;
            setHltbTransport(null);
            failAll(new HltbError("network", "navegador escondido saiu"));
        };
    }, []);

    if (!active) return null;

    // página com erro (sem internet, 5xx...): falha passageira; recarrega
    // na próxima busca (não na hora, para não entrar em loop sem internet)
    const onLoadFailed = () => {
        bridge.ready = false;
        bridge.needsReload = true;
        failAll(new HltbError("network", "página do site com erro"));
    };

    const onMessage = (event) => {
        let msg;
        try {
            msg = JSON.parse(event.nativeEvent.data);
        } catch {
            return;
        }
        if (msg.page) {
            bridge.ready = !!msg.ok;
            if (msg.ok) settleWaiters();
            else bridge.sawChallenge = true;
            return;
        }
        const waiting = bridge.pending.get(msg.id);
        if (!waiting) return;
        bridge.pending.delete(msg.id);
        waiting.resolve(msg);
    };

    return (
        <View pointerEvents="none" style={styles.hidden} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <WebView
                ref={(r) => { ref.current = r; bridge.webview = r; }}
                source={{ uri }}
                onLoadEnd={() => ref.current?.injectJavaScript(PAGE_CHECK)}
                onMessage={onMessage}
                // só falha de carregamento de verdade (sem internet, DNS...): o
                // desafio do site chega com status HTTP de erro e se resolve sozinho
                onError={onLoadFailed}
                javaScriptEnabled
                domStorageEnabled
                // só o site do HowLongToBeat; qualquer outro endereço é
                // ignorado (sem isso a WebView abriria o navegador do celular)
                originWhitelist={["*"]}
                onShouldStartLoadWithRequest={(req) => req.url.startsWith(ORIGIN) || req.url === "about:blank"}
                setSupportMultipleWindows={false}
                style={styles.webview}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    hidden: { position: "absolute", width: 1, height: 1, opacity: 0, left: -10, top: -10 },
    webview: { width: 1, height: 1 },
});
