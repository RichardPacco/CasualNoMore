import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { BackHandler, Linking, StyleSheet, Text, View } from "react-native";
import { WebView } from "react-native-webview";
import Pressable from "@/src/components/ui/Pressable";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { opensInApp } from "@/src/utils/openLink";
import { COLORS, FONTS } from "@/src/theme/colors";
import { themedStyles } from "@/src/theme/theme";
import { markExternalLeave } from "@/src/utils/appLeave";

/** Domínio sem "www." para a linha de baixo do cabeçalho. */
function hostOf(url) {
    const m = /^https?:\/\/([^/?#]+)/i.exec(url || "");
    return m ? m[1].replace(/^www\./, "") : "";
}

/**
 * Navegador interno: abre páginas web dentro do app (rota /web?url=...).
 * Cabeçalho com fechar, título e domínio da página, recarregar e abrir no
 * navegador do sistema; barra de carregamento; o voltar do Android volta
 * no histórico da página antes de fechar a tela. Links da Steam e os http://
 * sem criptografia vão para o sistema (ver openLink).
 */
export default function WebScreen() {
    const { url } = useLocalSearchParams();
    const { t: tr } = useLanguage();
    const webRef = useRef(null);
    const [nav, setNav] = useState({ url, title: "", canGoBack: false });
    const [progress, setProgress] = useState(0);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);

    // voltar do Android: histórico da página primeiro, depois fecha
    useEffect(() => {
        const sub = BackHandler.addEventListener("hardwareBackPress", () => {
            if (nav.canGoBack) {
                webRef.current?.goBack();
                return true;
            }
            return false;
        });
        return () => sub.remove();
    }, [nav.canGoBack]);

    const close = () => (router.canGoBack() ? router.back() : router.replace("/"));
    const reload = () => { setFailed(false); webRef.current?.reload(); };
    const openExternal = () => {
        markExternalLeave(); // não instala a atualização nessa saída (appLeave.js)
        Linking.openURL(nav.url || url).catch(err => console.error("Failed to open URL:", err));
    };

    return (
        <View style={styles.screen}>
            <View style={styles.header}>
                <Pressable onPress={close} hitSlop={10} accessibilityLabel={tr("close")} style={styles.iconBtn}>
                    <Ionicons name="close" size={24} color={COLORS.text} />
                </Pressable>
                <View style={styles.titleBox}>
                    <Text style={styles.title} numberOfLines={1}>{nav.title || hostOf(nav.url)}</Text>
                    <Text style={styles.host} numberOfLines={1}>{hostOf(nav.url)}</Text>
                </View>
                <Pressable onPress={reload} hitSlop={10} accessibilityLabel={tr("webReload")} style={styles.iconBtn}>
                    <Ionicons name="refresh" size={21} color={COLORS.text} />
                </Pressable>
                <Pressable onPress={openExternal} hitSlop={10} accessibilityLabel={tr("webOpenExternal")} style={styles.iconBtn}>
                    <Ionicons name="open-outline" size={21} color={COLORS.text} />
                </Pressable>
            </View>
            <View style={styles.progressTrack}>
                {loading && <View style={[styles.progressFill, { width: `${Math.max(5, progress * 100)}%` }]} />}
            </View>

            {url ? (
                <WebView
                    ref={webRef}
                    source={{ uri: String(url) }}
                    style={styles.web}
                    containerStyle={styles.web}
                    forceDarkOn
                    allowsBackForwardNavigationGestures
                    setSupportMultipleWindows={false}
                    pullToRefreshEnabled
                    onNavigationStateChange={s => setNav({ url: s.url, title: s.title, canGoBack: s.canGoBack })}
                    onLoadStart={() => { setLoading(true); setFailed(false); }}
                    onLoadProgress={e => setProgress(e.nativeEvent.progress)}
                    onLoadEnd={() => setLoading(false)}
                    onError={() => setFailed(true)}
                    onShouldStartLoadWithRequest={req => {
                        if (opensInApp(req.url) || /^(about|data|blob):/i.test(req.url)) return true;
                        markExternalLeave();
                        Linking.openURL(req.url).catch(() => { });
                        return false;
                    }}
                />
            ) : null}

            {failed && (
                <View style={styles.errorBox}>
                    <Ionicons name="cloud-offline-outline" size={40} color={COLORS.textMuted} />
                    <Text style={styles.errorText}>{tr("webLoadError")}</Text>
                    <Pressable onPress={reload} style={styles.retryBtn}>
                        <Text style={styles.retryText}>{tr("webRetry")}</Text>
                    </Pressable>
                </View>
            )}
        </View>
    );
}

const styles = themedStyles(() => ({
    screen: { flex: 1, backgroundColor: COLORS.bg },
    header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingVertical: 6, gap: 4 },
    iconBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 20 },
    titleBox: { flex: 1, paddingHorizontal: 6 },
    title: { color: COLORS.text, fontFamily: FONTS.bodySemibold, fontSize: 15 },
    host: { color: COLORS.textMuted, fontFamily: FONTS.body, fontSize: 12 },
    progressTrack: { height: 2 },
    progressFill: { height: 2, backgroundColor: COLORS.accent },
    web: { flex: 1, backgroundColor: COLORS.bg },
    errorBox: { ...StyleSheet.absoluteFillObject, top: 54, alignItems: "center", justifyContent: "center", gap: 12, backgroundColor: COLORS.bg, padding: 24 },
    errorText: { color: COLORS.text, fontFamily: FONTS.body, fontSize: 14, textAlign: "center" },
    retryBtn: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10, backgroundColor: COLORS.accent },
    retryText: { color: "#fff", fontFamily: FONTS.bodySemibold, fontSize: 14 },
}));
