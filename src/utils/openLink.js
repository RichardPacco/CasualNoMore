import { router } from "expo-router";
import { Linking } from "react-native";

// Sites da Steam: o Android abre no app da Steam (quando instalado), então
// não passam pelo navegador interno.
const STEAM_HOST = /^https?:\/\/([^/?#]+\.)?(steampowered\.com|steamcommunity\.com|s\.team)([/?#:]|$)/i;

/** Link da Steam (loja, comunidade, perfis...)? */
export const isSteamUrl = (url) => STEAM_HOST.test(url || "");

// Preferência do Perfil ("Abrir links dentro do app"), espelhada aqui pelo
// SettingsProvider para openLink funcionar fora de componentes.
let useInAppBrowser = true;
export const setInAppBrowser = (enabled) => { useInAppBrowser = !!enabled; };

/**
 * Abre um link: páginas web no navegador interno (app/web.jsx) ou, com a
 * opção do Perfil desligada, no navegador do celular. Links da Steam e os
 * que não são web (steam://, mailto:...) sempre vão para o sistema.
 */
export function openLink(url) {
    if (!url) return;
    if (useInAppBrowser && /^https?:\/\//i.test(url) && !isSteamUrl(url)) {
        router.push({ pathname: "/web", params: { url } });
        return;
    }
    Linking.openURL(url).catch(err => console.error("Failed to open URL:", url, err));
}
