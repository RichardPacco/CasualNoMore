import { Ionicons } from "@expo/vector-icons";
import { Text, View } from "react-native";
import { AppText } from "@/src/components/ui";
import Pressable from "@/src/components/ui/Pressable";
import { COLORS, FONTS } from "@/src/theme/colors";
import { themedStyles } from "@/src/theme/theme";

/**
 * Peças da aba Detalhes do jogo (Steam e RA) e do painel da conquista, no
 * padrão das listas do app: título de seção em caixa alta (como "Jogados recentemente" da biblioteca)
 * e linhas com divisória, sem cartões.
 */

/** Seção com título (`color`: cor do título, ex.: a da plataforma). */
export function DetailSection({ title, color, children }) {
    return (
        <View style={styles.section}>
            <AppText variant="label" style={color ? { color } : null}>{title}</AppText>
            <View>{children}</View>
        </View>
    );
}

/** Linha "rótulo ... valor" (valor vazio vira "—"). */
export function InfoRow({ label, value }) {
    return (
        <View style={styles.row} accessible accessibilityLabel={`${label}: ${value || "—"}`}>
            <Text style={styles.label} numberOfLines={1}>{label}</Text>
            <Text style={styles.value} numberOfLines={2}>{value || "—"}</Text>
        </View>
    );
}

/**
 * Link: ícone na cor de destaque, nome e, à direita, o ícone de "abre fora"
 * (ou a setinha, com `internal`: abre uma tela do app).
 */
export function LinkRow({ icon, label, onPress, accessibilityLabel, internal = false }) {
    return (
        <Pressable
            onPress={onPress}
            accessibilityRole={internal ? "button" : "link"}
            accessibilityLabel={accessibilityLabel ?? label}
            style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]}
        >
            <Ionicons name={icon} size={20} color={COLORS.accent} />
            <Text style={styles.link} numberOfLines={1}>{label}</Text>
            <Ionicons name={internal ? "chevron-forward" : "open-outline"} size={16} color={COLORS.textMuted} />
        </Pressable>
    );
}

const styles = themedStyles(() => ({
    section: { gap: 4 },
    row: {
        minHeight: 52,
        paddingVertical: 12,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        borderBottomWidth: 1,
        borderBottomColor: COLORS.borderSubtle,
    },
    label: { fontFamily: FONTS.body, fontSize: 14, color: COLORS.textMuted },
    value: { flex: 1, textAlign: "right", fontFamily: FONTS.bodySemibold, fontSize: 14, color: COLORS.text },
    link: { flex: 1, fontFamily: FONTS.bodySemibold, fontSize: 15, color: COLORS.text },
}));
