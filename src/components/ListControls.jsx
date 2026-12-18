import { Ionicons } from "@expo/vector-icons";
import { Keyboard, ScrollView, Text, View } from "react-native";
import { TextField } from "@/src/components/ui";
import Pressable from "@/src/components/ui/Pressable";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { COLORS, FONTS } from "@/src/theme/colors";
import { themedStyles } from "@/src/theme/theme";

/** Campo de busca das listas (jogos por padrão; `placeholder` para outras), com o X de limpar. */
export function GameSearchField({ value, onChange, placeholder }) {
    const { t: tr } = useLanguage();
    const hint = placeholder ?? tr("searchGamesPlaceholder");
    return (
        <TextField
            value={value}
            onChangeText={onChange}
            placeholder={hint}
            accessibilityLabel={hint}
            returnKeyType="search"
            onSubmitEditing={() => Keyboard.dismiss()}
            left={<Ionicons name="search" size={18} color={COLORS.textMuted} />}
            right={value ? (
                <Pressable
                    onPress={() => onChange("")}
                    accessibilityRole="button"
                    accessibilityLabel={tr("clearSearch")}
                    style={styles.clearButton}
                >
                    <Ionicons name="close-circle" size={18} color={COLORS.textMuted} />
                </Pressable>
            ) : null}
        />
    );
}

/**
 * Linha acima da lista: a ordenação atual (tocar troca) e, à direita, o que a
 * tela passar (contagem, sorteio). Props: label, dir ("asc" | "desc"),
 * onPress, accessibilityLabel, children.
 */
export function SortLine({ label, dir, onPress, accessibilityLabel, children }) {
    return (
        <View style={styles.sortLine}>
            <Pressable
                onPress={onPress}
                accessibilityRole="button"
                accessibilityLabel={accessibilityLabel}
                style={({ pressed }) => [styles.sortButton, { opacity: pressed ? 0.7 : 1 }]}
            >
                <Text style={styles.sortLabel} numberOfLines={1}>{label}</Text>
                <Ionicons name={dir === "asc" ? "arrow-up" : "arrow-down"} size={15} color={COLORS.textMuted} />
            </Pressable>
            {children}
        </View>
    );
}

/**
 * Filtros ligados, cada um com o X para tirar (some sem nenhum).
 * Props: items [{ key, label, onClear }].
 */
export function ActiveFilters({ items }) {
    const { t: tr } = useLanguage();
    if (items.length === 0) return null;
    return (
        <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
            keyboardShouldPersistTaps="handled"
        >
            {items.map(({ key, label, onClear }) => (
                <Pressable
                    key={key}
                    onPress={onClear}
                    accessibilityRole="button"
                    accessibilityLabel={tr("removeFilter", { filter: label })}
                    hitSlop={{ top: 6, bottom: 6 }}
                    style={({ pressed }) => [styles.chip, { opacity: pressed ? 0.8 : 1 }]}
                >
                    <Text style={styles.chipText}>{label}</Text>
                    <Ionicons name="close" size={15} color={COLORS.accent} />
                </Pressable>
            ))}
        </ScrollView>
    );
}

const styles = themedStyles(() => ({
    clearButton: { width: 36, height: 44, marginRight: -10, alignItems: "center", justifyContent: "center" },
    sortLine: { flexDirection: "row", alignItems: "center", gap: 14 },
    sortButton: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6 },
    sortLabel: { flexShrink: 1, fontFamily: FONTS.bodyMedium, fontSize: 14, color: COLORS.textSoft },
    chips: { gap: 8, paddingBottom: 8 },
    chip: {
        height: 32,
        paddingLeft: 12,
        paddingRight: 8,
        borderRadius: 16,
        backgroundColor: COLORS.accentSoft,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
    },
    chipText: { fontFamily: FONTS.bodyMedium, fontSize: 13, color: COLORS.accent },
}));
