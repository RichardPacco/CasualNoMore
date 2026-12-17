import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import Pressable from "@/src/components/ui/Pressable";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { COLORS, FONTS } from "@/src/theme/colors";

/**
 * Topo das listas de jogos (biblioteca e "Quero jogar"): a plataforma como
 * título (com mais de uma conectada, tocar nele abre a troca), atualizar,
 * filtros e, no RA, as abas "Meus jogos" | "Quero jogar". As abas são duas
 * telas (LibraryTabs) com este mesmo topo.
 * Props: title, onTitlePress (null = não troca), refresh { onPress, busy,
 * disabled, label }, onOpenFilters e filtersActive (ponto dourado),
 * tabs [{ key, label, count }], tab, onTab. Sem `onOpenFilters`/`refresh`/
 * `tabs`, a parte correspondente não aparece.
 */
export default function LibraryTopBar({ title, onTitlePress, refresh, onOpenFilters, filtersActive, tabs, tab, onTab }) {
    const { t: tr } = useLanguage();
    return (
        <View>
            <View style={styles.row}>
                <Pressable
                    onPress={onTitlePress}
                    disabled={!onTitlePress}
                    accessibilityRole={onTitlePress ? "button" : "header"}
                    accessibilityLabel={title}
                    accessibilityHint={onTitlePress ? tr("choosePlatform") : undefined}
                    style={({ pressed }) => [styles.titleButton, { opacity: pressed ? 0.8 : 1 }]}
                >
                    <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{title}</Text>
                    {onTitlePress && <Ionicons name="chevron-down" size={20} color={COLORS.textMuted} />}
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
    titleButton: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6 },
    title: { flexShrink: 1, fontFamily: FONTS.display, fontSize: 24, letterSpacing: -0.5, color: COLORS.text },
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
