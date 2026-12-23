import { router } from "expo-router";
import { Linking } from "react-native";
import { markExternalLeave } from "@/src/utils/appLeave";

// Sites da Steam: o Android abre no app da Steam (quando instalado), então
// não passam pelo navegador interno.
const STEAM_HOST = /^https?:\/\/([^/?#]+\.)?(steampowered\.com|steamcommunity\.com|s\.team)([/?#:]|$)/i;

/** Link da Steam (loja, comunidade, perfis...)? */
export const isSteamUrl = (url) => STEAM_HOST.test(url || "");

/** Página que o navegador interno pode abrir: https e fora da Steam. */
export const opensInApp = (url) => /^https:\/\//i.test(url || "") && !isSteamUrl(url);

// Preferência do Perfil ("Abrir links dentro do app"), espelhada aqui pelo
// SettingsProvider para openLink funcionar fora de componentes.
let useInAppBrowser = true;
export const setInAppBrowser = (enabled) => { useInAppBrowser = !!enabled; };

/**
 * Abre um link: páginas https no navegador interno (app/web.jsx) ou, com a
 * opção das configurações desligada, no navegador do celular. Links da Steam, os
 * http:// sem criptografia (o APK bloqueia no WebView) e os que não são web
 * (steam://, mailto:...) sempre vão para o sistema.
 */
export function openLink(url) {
    if (!url) return;
    if (useInAppBrowser && opensInApp(url)) {
        // O expo-router decodifica o parâmetro duas vezes: sem codificar uma a
        // mais, "&", "#" e "+" dentro da URL (nomes de jogos) se perdem
        router.push({ pathname: "/web", params: { url: encodeURIComponent(url) } });
        return;
    }
    // fora do app: essa saída não instala a atualização (ver appLeave.js)
    markExternalLeave();
    Linking.openURL(url).catch(err => console.error("Failed to open URL:", url, err));
}
