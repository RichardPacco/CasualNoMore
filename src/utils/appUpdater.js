import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Application from "expo-application";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as FileSystem from "expo-file-system";
import * as IntentLauncher from "expo-intent-launcher";
import { Platform } from "react-native";
import ApkInstaller from "@/modules/apk-installer";

/**
 * Atualização do app pelas releases do GitHub (Android).
 *
 * O workflow .github/workflows/release.yml publica, a cada tag "vX.Y.Z", uma
 * release com o APK assinado. Aqui o app consulta a última release, compara a
 * versão com a instalada, baixa o APK e instala.
 *
 * Instalação: pelo módulo nativo ApkInstaller (modules/apk-installer), que usa
 * o PackageInstaller do Android. A primeira atualização feita assim ainda pede
 * confirmação (e, se for o caso, liberar "instalar apps desconhecidos"); a
 * partir daí o app é o próprio instalador e, no Android 12+, as seguintes
 * passam sem confirmação (useAutoUpdate baixa sozinho e instala quando o
 * usuário sai do app, ver appLeave.js). Sem o módulo (Expo Go), abre o
 * instalador comum.
 *
 * Um download por vez (o automático e o do botão dividem o mesmo), o APK já
 * baixado é reaproveitado e uma versão que falhou ao instalar não é baixada de
 * novo sozinha (o botão ainda tenta).
 * A atualização só instala se o APK novo tiver a mesma assinatura do
 * instalado (ver plugins/withReleaseSigning.js).
 */

const REPO = "RichardPacco/CasualNoMore";
const LATEST_RELEASE_URL = `https://api.github.com/repos/${REPO}/releases/latest`;

/** O botão de atualizar só existe no Android (APK fora da loja). */
export const UPDATES_SUPPORTED = Platform.OS === "android";

/**
 * Versão instalada ("3.2.0"). No Expo Go a versão nativa é a do Expo Go,
 * então usa a do app.config.js.
 */
export function installedVersion() {
    const config = Constants.expoConfig?.version ?? "0.0.0";
    if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return config;
    return Application.nativeApplicationVersion ?? config;
}

/** Compara versões "a.b.c": > 0 se `a` é mais nova, 0 se igual, < 0 se mais velha. */
export function compareVersions(a, b) {
    const pa = String(a).replace(/^v/i, "").split(".").map(n => parseInt(n, 10) || 0);
    const pb = String(b).replace(/^v/i, "").split(".").map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
        if (diff !== 0) return diff;
    }
    return 0;
}

/**
 * Consulta a última release no GitHub. Retorna
 * `{ available, current, version, notes, url, size }`; `available` só é true
 * se a release for mais nova que a instalada e tiver um .apk anexado.
 * Sem nenhuma release publicada ainda, retorna `available: false`.
 */
export async function checkForUpdate() {
    const current = installedVersion();
    const res = await fetch(LATEST_RELEASE_URL, { headers: { Accept: "application/vnd.github+json" } });
    if (res.status === 404) return { available: false, current, version: current };
    if (!res.ok) throw Object.assign(new Error(`GitHub HTTP ${res.status}`), { status: res.status });

    const release = await res.json();
    const version = String(release.tag_name || "").replace(/^v/i, "");
    const apk = (release.assets || []).find(a => /\.apk$/i.test(a.name));
    return {
        available: !!apk && compareVersions(version, current) > 0,
        current,
        version,
        notes: (release.body || "").trim(),
        url: apk?.browser_download_url ?? null,
        size: apk?.size ?? 0,
    };
}

/** O Android instala a próxima atualização sem pedir confirmação? */
export function canUpdateSilently() {
    try {
        return !!ApkInstaller?.canInstallSilently();
    } catch {
        return false;
    }
}

const FAILED_KEY = "@updateFailedVersion";
const CHECKED_KEY = "@updateCheckedAt";
// a busca automática consulta o GitHub no máximo a cada 6 h (limite da API sem
// login: 60 por hora por IP)
const AUTO_CHECK_MS = 6 * 60 * 60 * 1000;

/** Busca automática: a mesma do botão, mas no máximo a cada AUTO_CHECK_MS. */
export async function checkForUpdateThrottled() {
    const last = Number(await AsyncStorage.getItem(CHECKED_KEY).catch(() => null)) || 0;
    if (Date.now() - last < AUTO_CHECK_MS) return null;
    const result = await checkForUpdate();
    await AsyncStorage.setItem(CHECKED_KEY, String(Date.now())).catch(() => { });
    return result;
}

/** Versão que falhou ao instalar (a automática não tenta de novo). */
export async function failedVersion() {
    return AsyncStorage.getItem(FAILED_KEY).catch(() => null);
}

const apkPath = (version) => `${FileSystem.cacheDirectory}CasualNoMore-${version}.apk`;

// download em andamento: { version, promise, listeners } (o automático e o
// do botão dividem o mesmo, em vez de escreverem no mesmo arquivo)
let current = null;

/**
 * Baixa o APK da atualização para o cache e retorna o file:// dele. Se a
 * mesma versão já foi baixada inteira, reaproveita; se já está baixando,
 * espera o mesmo download. `onProgress(fração 0..1)` acompanha o download.
 */
export async function downloadUpdate(update, onProgress) {
    if (!UPDATES_SUPPORTED || !update?.url) throw new Error("atualização indisponível");
    if (current?.version === update.version) {
        if (onProgress) current.listeners.add(onProgress);
        return current.promise;
    }
    const listeners = new Set(onProgress ? [onProgress] : []);
    const promise = fetchApk(update, (p) => listeners.forEach(fn => fn(p)));
    const mine = { version: update.version, promise, listeners };
    current = mine;
    try {
        return await promise;
    } finally {
        if (current === mine) current = null;
    }
}

async function fetchApk(update, onProgress) {
    const target = apkPath(update.version);

    // já baixado inteiro (mesmo tamanho da release): reaproveita
    const info = await FileSystem.getInfoAsync(target).catch(() => null);
    if (info?.exists && update.size > 0 && info.size === update.size) {
        onProgress(1);
        return target;
    }

    // apaga APKs de outras versões e downloads interrompidos
    const cached = await FileSystem.readDirectoryAsync(FileSystem.cacheDirectory).catch(() => []);
    await Promise.all(cached
        .filter(name => /^CasualNoMore-.*\.apk$/.test(name))
        .map(name => FileSystem.deleteAsync(`${FileSystem.cacheDirectory}${name}`, { idempotent: true })));

    const download = FileSystem.createDownloadResumable(update.url, target, {}, (p) => {
        const total = p.totalBytesExpectedToWrite || update.size;
        if (total > 0) onProgress(Math.min(1, p.totalBytesWritten / total));
    });
    const result = await download.downloadAsync();
    if (!result?.uri || (result.status && result.status >= 400)) {
        await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => { });
        throw new Error(`download falhou (HTTP ${result?.status})`);
    }
    return result.uri;
}

/**
 * Instala o APK baixado: pelo PackageInstaller (módulo nativo) ou, sem ele,
 * pelo instalador comum do Android.
 */
export async function installDownloaded(uri, version) {
    if (ApkInstaller) {
        // uma instalação por vez: a segunda espera o resultado da primeira
        if (installing) return;
        installing = version ?? true;
        try {
            await ApkInstaller.install(uri);
        } catch (err) {
            installing = null;
            throw err;
        }
        return;
    }
    // O instalador comum precisa de um content:// com permissão de leitura
    const contentUri = await FileSystem.getContentUriAsync(uri);
    await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
        data: contentUri,
        flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
        type: "application/vnd.android.package-archive",
    });
}

/** Baixa e instala (botão de atualizar nas Configurações e no login). */
export async function downloadAndInstall(update, onProgress) {
    await installDownloaded(await downloadUpdate(update, onProgress), update.version);
}

/**
 * Ouvir o resultado da instalação pelo módulo nativo:
 * fn({ status: "pendingUserAction" | "success" | "aborted" | "failure", message }).
 * Retorna a função para parar de ouvir.
 */
export function onInstallStatus(fn) {
    const sub = ApkInstaller?.addListener?.("onStatus", fn);
    return () => sub?.remove();
}

// Instalação em andamento (versão), até o Android responder. Em caso de sucesso
// o app é encerrado, então só falha e cancelamento chegam aqui
let installing = null;
onInstallStatus(({ status, message }) => {
    if (status !== "failure" && status !== "aborted") return;
    const version = installing;
    installing = null;
    // falhou de verdade: a busca automática não baixa essa versão de novo
    if (status === "failure" && typeof version === "string") {
        AsyncStorage.setItem(FAILED_KEY, version).catch(() => { });
    }
    console.warn("[update] instalação", status, message);
});
