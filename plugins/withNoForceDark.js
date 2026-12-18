/**
 * Expo config plugin: impede o "modo escuro forçado" do Android.
 *
 * Alguns Androids (Xiaomi/HyperOS, alguns Samsung e a opção "forçar modo
 * escuro" do Android) escurecem por conta própria as cores dos apps quando o
 * celular está no modo escuro. O app já tem os próprios temas (incluindo o
 * escuro), então essa inversão automática só deixa tudo mais apagado.
 * Grava `android:forceDarkAllowed=false` no tema do app (styles.xml gerado
 * pelo `expo prebuild`).
 */
const { withAndroidStyles } = require("@expo/config-plugins");

const ITEM = "android:forceDarkAllowed";

function withNoForceDark(config) {
    return withAndroidStyles(config, (cfg) => {
        const styles = cfg.modResults.resources.style ?? [];
        for (const style of styles) {
            if (style.$?.name !== "AppTheme") continue;
            style.item = (style.item ?? []).filter(i => i.$?.name !== ITEM);
            style.item.push({ $: { name: ITEM }, _: "false" });
        }
        return cfg;
    });
}

module.exports = withNoForceDark;
