import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { clearExternalLeave, isRealLeave } from "@/src/utils/appLeave";
import {
    canUpdateSilently, checkForUpdateThrottled, downloadUpdate, failedVersion, installDownloaded, UPDATES_SUPPORTED,
} from "@/src/utils/appUpdater";
import { showToast } from "@/src/utils/toast";

/**
 * Atualização sem toque: só quando o Android permite instalar sem confirmação
 * (Android 12+ e a versão atual já veio pelo próprio app, ver appUpdater.js).
 * Ao abrir o app (no máximo a cada 6 h), consulta a última release; se houver
 * uma nova que ainda não falhou, baixa em segundo plano e instala quando o
 * usuário sai do app de verdade (ver appLeave.js): instalar encerra o app e o
 * Android não abre de novo sozinho. Sem essa permissão, nada acontece: vale o
 * botão de atualizar.
 */
export default function useAutoUpdate() {
    const { t } = useLanguage();
    // o texto do aviso no idioma atual, sem refazer a busca ao trocar de idioma
    const tRef = useRef(t);
    tRef.current = t;

    useEffect(() => {
        if (!UPDATES_SUPPORTED || !canUpdateSilently()) return undefined;
        let cancelled = false;
        let ready = null; // { uri, version } baixado e pronto para instalar

        const install = () => {
            if (!ready) return;
            const { uri, version } = ready;
            ready = null;
            installDownloaded(uri, version).catch((err) => {
                console.warn("[autoUpdate] instalação falhou", err?.message);
            });
        };

        (async () => {
            try {
                const update = await checkForUpdateThrottled();
                if (cancelled || !update?.available) return;
                if (update.version === await failedVersion()) return;
                const uri = await downloadUpdate(update);
                if (cancelled) return;
                ready = { uri, version: update.version };
                // o download terminou com o app já fora da tela: instala agora
                if (AppState.currentState === "background" && isRealLeave()) install();
                else showToast(tRef.current("updateReadyAuto", { version: update.version }), "info");
            } catch (err) {
                console.warn("[autoUpdate] falhou", err?.message);
            }
        })();

        const sub = AppState.addEventListener("change", (state) => {
            if (state === "active") clearExternalLeave();
            else if (state === "background" && isRealLeave()) install();
        });

        return () => {
            cancelled = true;
            sub.remove();
        };
    }, []);
}
