/**
 * Velocidade de download da Steam (preferência `downloadSpeed`, escolhida no
 * botão do card de sincronização, SpeedPill): quantos jogos são enriquecidos
 * ao mesmo tempo (schema, conquistas e progresso, ~4 chamadas por jogo).
 *
 * - normal: o padrão, leve para a API
 * - turbo: mais jogos ao mesmo tempo
 * - unlimited: sem limite fixo no app. O teto é o do cliente HTTP do Android
 *   (OkHttp): o plugin withOkHttpConcurrency (app.config.js) o sobe para 64
 *   requisições por servidor no APK. No Expo Go fica o padrão, 5 por
 *   servidor, então lá os três modos dão quase a mesma velocidade
 *
 * O RetroAchievements fica de fora: ele tem limite de requisições (sem número
 * publicado, por janela de tempo) e não fica mais rápido com mais buscas.
 *
 * Se a Steam responder 429 (muitas requisições), reportThrottled() volta para
 * o normal até o fim da sessão ou até o usuário escolher a velocidade de novo.
 * Fica fora do React para a API (steam.js) e a sincronização lerem.
 */

const DOWNLOAD_SPEEDS = ["normal", "turbo", "unlimited"];

// jogos da Steam enriquecidos ao mesmo tempo (cada um faz ~4 chamadas)
const LIMITS = { normal: 5, turbo: 20, unlimited: 64 };

// { speed: escolha do usuário, throttled, effective: a que vale agora }.
// Objeto novo só quando muda (o useSyncExternalStore compara a referência)
const snapshot = (speed, throttled) => ({ speed, throttled, effective: throttled ? "normal" : speed });
let state = snapshot("normal", false);
const listeners = new Set();
const throttleListeners = new Set();

function setState(speed, throttled) {
    state = snapshot(speed, throttled);
    listeners.forEach(l => l());
}

/** Escolha do usuário (preferência salva); também desfaz o recuo por 429. */
export function setDownloadSpeed(speed) {
    const next = DOWNLOAD_SPEEDS.includes(speed) ? speed : "normal";
    if (next === state.speed && !state.throttled) return;
    setState(next, false);
}

/** { speed: escolha do usuário, effective: a que vale agora, throttled } */
export function getDownloadSpeed() {
    return state;
}

/** Quantos jogos ao mesmo tempo, pela velocidade que vale agora. */
export function downloadLimit() {
    return LIMITS[state.effective];
}

/** A API respondeu 429: volta para o normal (avisa uma vez). */
export function reportThrottled() {
    if (state.throttled || state.speed === "normal") return;
    setState(state.speed, true);
    throttleListeners.forEach(l => {
        try { l(); } catch (err) { console.warn("[downloadSpeed] ouvinte falhou", err?.message); }
    });
}

/** Ouvir mudanças (useSyncExternalStore). */
export function subscribeDownloadSpeed(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/** Ouvir o recuo por 429 (para mostrar o aviso). */
export function onThrottled(listener) {
    throttleListeners.add(listener);
    return () => throttleListeners.delete(listener);
}

/** Próxima velocidade do atalho (normal → turbo → ilimitada → normal). */
export function nextDownloadSpeed(speed) {
    return DOWNLOAD_SPEEDS[(DOWNLOAD_SPEEDS.indexOf(speed) + 1) % DOWNLOAD_SPEEDS.length];
}
