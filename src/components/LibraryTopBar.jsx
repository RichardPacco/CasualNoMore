import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown, FadeOutUp, useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import Pressable from "@/src/components/ui/Pressable";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { COLORS, FONTS } from "@/src/theme/colors";

/**
 * Topo das listas de jogos (biblioteca e "Quero jogar"): a plataforma como
 * título. Com mais de uma conectada, tocar nele troca na hora: o botão de
 * setas gira e o nome novo sobe no lugar do antigo, como num placar. atualizar,
 * filtros e, no RA, as abas "Meus jogos" | "Quero jogar". As abas são duas
 * telas (LibraryTabs) com este mesmo topo.
 * Props: title, onTitlePress (null = não troca), nextTitle (para onde o
 * toque troca, para o leitor de tela), refresh { onPress, busy,
 * disabled, label }, onOpenFilters e filtersActive (ponto dourado),
 * tabs [{ key, label, count }], tab, onTab. Sem `onOpenFilters`/`refresh`/
 * `tabs`, a parte correspondente não aparece.
 */
export default function LibraryTopBar({ title, onTitlePress, nextTitle, refresh, onOpenFilters, filtersActive, tabs, tab, onTab }) {
    const { t: tr } = useLanguage();

    // Só anima depois da primeira tela: abrir o app não deve rolar o nome
    const mounted = useRef(false);
    useEffect(() => { mounted.current = true; }, []);
    const animate = mounted.current;

    // Meia volta das setas a cada troca. Começa no próprio toque: montar a
    // lista da outra plataforma ocupa o app por um instante e atrasaria o giro
    const turns = useSharedValue(0);
    const switchPlatform = () => {
        turns.value = withSpring(turns.value + 180, { damping: 14, stiffness: 160 });
        onTitlePress();
    };
    const swapStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${turns.value}deg` }] }));

    return (
        <View>
            <View style={styles.row}>
                <Pressable
                    onPress={switchPlatform}
                    disabled={!onTitlePress}
                    accessibilityRole={onTitlePress ? "button" : "header"}
                    accessibilityLabel={title}
                    accessibilityHint={onTitlePress && nextTitle ? tr("switchPlatformTo", { platform: nextTitle }) : undefined}
                    style={({ pressed }) => [styles.titleButton, { opacity: pressed ? 0.8 : 1 }]}
                >
                    {onTitlePress && (
                        <Animated.View style={[styles.swap, swapStyle]}>
                            <Ionicons name="swap-horizontal" size={18} color={COLORS.accent} />
                        </Animated.View>
                    )}
                    {/* o nome que sai e o que entra ficam um sobre o outro durante a troca */}
                    <View style={styles.titleClip}>
                        <Animated.Text
                            key={title}
                            entering={animate ? FadeInDown.duration(220) : undefined}
                            exiting={animate ? FadeOutUp.duration(160) : undefined}
                            style={styles.title}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.8}
                        >
                            {title}
                        </Animated.Text>
                    </View>
                </Pressable>
                {refresh && (
                    <Pressable
                        onPress={refresh.onPress}
                        disabled={refresh.busy || refresh.disabled}
                        accessibilityRole="button"
                        accessibilityLabel={refresh.label}
                        accessibilityState={{ disabled: !!(refresh.busy || refresh.disabled), busy: !!refresh.busy }}
                        style={({ pressed }) => [styles.iconButton, { opacity: !refresh.busy && refresh.disabled ? 0.5 : pressed ? 0.8 : 1 }]}
                    >
                        {refresh.busy
                            ? <ActivityIndicator size="small" color={COLORS.accent} />
                            : <Ionicons name="refresh" size={20} color={COLORS.accent} />}
                    </Pressable>
                )}
                {onOpenFilters && (
                    <Pressable
                        onPress={onOpenFilters}
                        accessibilityRole="button"
                        accessibilityLabel={tr("moreFilters")}
                        style={({ pressed }) => [styles.iconButton, { opacity: pressed ? 0.8 : 1 }]}
                    >
                        <Ionicons name="options-outline" size={20} color={COLORS.textSoft} />
                        {filtersActive && <View style={styles.dot} />}
                    </Pressable>
                )}
            </View>

            {tabs && (
                <View style={styles.tabs} accessibilityRole="tablist">
                    {tabs.map(({ key, label, count }) => {
                        const on = key === tab;
                        return (
                            <Pressable
                                key={key}
                                onPress={() => !on && onTab(key)}
                                accessibilityRole="tab"
                                accessibilityState={{ selected: on }}
                                accessibilityLabel={`${label}, ${tr("raGamesCount", { count })}`}
                                style={[styles.tab, on && styles.tabOn]}
                            >
                                <Text style={[styles.tabLabel, on && styles.tabLabelOn]}>{label}</Text>
                                <Text style={styles.tabCount}>{count.toLocaleString()}</Text>
                            </Pressable>
                        );
                    })}
                </View>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    row: { flexDirection: "row", alignItems: "center", gap: 8 },
    titleButton: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10 },
    swap: {
        width: 34,
        height: 34,
        borderRadius: 17,
        backgroundColor: COLORS.accentSoft,
        alignItems: "center",
        justifyContent: "center",
    },
    titleClip: { flex: 1, height: 44, overflow: "hidden" },
    title: { position: "absolute", left: 0, right: 0, top: 0, lineHeight: 44, fontFamily: FONTS.display, fontSize: 24, letterSpacing: -0.5, color: COLORS.text },
    iconButton: {
        width: 44,
        height: 44,
        borderRadius: 14,
        backgroundColor: COLORS.surface,
        alignItems: "center",
        justifyContent: "center",
    },
    dot: {
        position: "absolute",
        top: 9,
        right: 9,
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: COLORS.gold,
        borderWidth: 1,
        borderColor: COLORS.surface,
    },
    tabs: { flexDirection: "row", gap: 24, borderBottomWidth: 1, borderBottomColor: COLORS.border },
    tab: {
        height: 44,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        marginBottom: -1,
        borderBottomWidth: 2,
        borderBottomColor: "transparent",
    },
    tabOn: { borderBottomColor: COLORS.accent },
    tabLabel: { fontFamily: FONTS.bodySemibold, fontSize: 15, color: COLORS.textMuted },
    tabLabelOn: { color: COLORS.text },
    tabCount: { fontFamily: FONTS.body, fontSize: 13, color: COLORS.textMuted },
});
