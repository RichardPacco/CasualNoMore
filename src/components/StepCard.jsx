import { Ionicons } from "@expo/vector-icons";
import { Text, View } from "react-native";
import { COLORS, FONTS } from "@/src/theme/colors";
import { themedStyles, withAlpha } from "@/src/theme/theme";

/**
 * Passo do login, no estilo das listas do app (sem cartão): número, título em
 * caixa alta e o conteúdo, com uma divisória embaixo. `state`:
 * - "active": passo atual (número na cor de destaque)
 * - "done": concluído (número vira check verde)
 * - "locked": ainda não liberado (apagado)
 */
export default function StepCard({ number, title, state, children }) {
    const active = state === "active";
    const done = state === "done";
    return (
        <View style={[styles.step, state === "locked" && { opacity: 0.5 }]}>
            <View style={styles.header}>
                <View
                    style={[
                        styles.badge,
                        active && { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
                        done && { backgroundColor: withAlpha(COLORS.success, 0.16), borderColor: "transparent" },
                    ]}
                >
                    {done ? (
                        <Ionicons name="checkmark" size={14} color={COLORS.success} />
                    ) : (
                        <Text style={[styles.number, { color: active ? COLORS.onAccent : COLORS.textMuted }]}>{number}</Text>
                    )}
                </View>
                <Text style={[styles.title, active && { color: COLORS.text }]} numberOfLines={1}>{title}</Text>
            </View>
            {children}
        </View>
    );
}

const styles = themedStyles(() => ({
    step: { paddingVertical: 18, gap: 12, borderBottomWidth: 1, borderBottomColor: COLORS.borderSubtle },
    header: { flexDirection: "row", alignItems: "center", gap: 10 },
    badge: {
        width: 24,
        height: 24,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: COLORS.border,
        alignItems: "center",
        justifyContent: "center",
    },
    number: { fontFamily: FONTS.bodySemibold, fontSize: 12 },
    title: {
        flex: 1,
        fontFamily: FONTS.bodySemibold,
        fontSize: 12,
        letterSpacing: 1.2,
        textTransform: "uppercase",
        color: COLORS.textMuted,
    },
}));
