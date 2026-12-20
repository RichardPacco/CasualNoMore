import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Text, View } from "react-native";
import { ProgressBar } from "@/src/components/ui";
import Pressable from "@/src/components/ui/Pressable";
import { COLORS, FONTS } from "@/src/theme/colors";
import { themedStyles } from "@/src/theme/theme";

/**
 * Card de carregamento padrão do app (sincronização da biblioteca, amigos,
 * estatísticas do "Quero jogar"): à esquerda o indicador girando (ou `icon`,
 * um nome do Ionicons, quando nada está carregando), título e status, à
 * direita a ação (`action`, ex.: SpeedPill ou SyncCardButton) e, embaixo, a
 * barra quando o total é conhecido (`progress` de 0 a 1; null = sem barra).
 * `statusColor` muda a cor do status (ex.: erro); `children` vai no fim;
 * `style` soma ao estilo do card (ex.: margens de cada tela).
 */
export default function SyncCard({ title, status, statusColor, progress = null, action = null, icon = null, style, children }) {
    const loading = !icon;
    return (
        <View
            style={[styles.card, style]}
            accessibilityRole={loading ? "progressbar" : undefined}
            accessibilityLabel={[title, status].filter(Boolean).join(", ")}
        >
            <View style={styles.row}>
                <View style={styles.lead}>
                    {loading
                        ? <ActivityIndicator size="small" color={COLORS.accent} />
                        : <Ionicons name={icon} size={20} color={COLORS.textMuted} />}
                </View>
                <View style={styles.texts}>
                    <Text style={styles.title} numberOfLines={1}>{title}</Text>
                    {status ? <Text style={[styles.status, statusColor && { color: statusColor }]}>{status}</Text> : null}
                </View>
                {action}
            </View>
            {progress != null && <ProgressBar value={progress * 100} color={COLORS.accent} />}
            {children}
        </View>
    );
}

/** Ação do card no mesmo formato da SpeedPill: pílula pequena com borda. */
export function SyncCardButton({ label, onPress, accessibilityLabel }) {
    return (
        <Pressable
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel ?? label}
            hitSlop={{ top: 6, bottom: 6 }}
            style={({ pressed }) => [styles.button, { opacity: pressed ? 0.8 : 1 }]}
        >
            <Text style={styles.buttonText}>{label}</Text>
        </Pressable>
    );
}

const styles = themedStyles(() => ({
    card: {
        padding: 14,
        gap: 12,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: COLORS.borderSubtle,
        backgroundColor: COLORS.surface,
    },
    row: { flexDirection: "row", alignItems: "center", gap: 12 },
    lead: { width: 22, alignItems: "center" },
    texts: { flex: 1, minWidth: 0, gap: 2 },
    title: { fontFamily: FONTS.bodySemibold, fontSize: 14, color: COLORS.text },
    status: { fontFamily: FONTS.body, fontSize: 12, color: COLORS.textMuted },
    button: {
        height: 32,
        justifyContent: "center",
        paddingHorizontal: 12,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: COLORS.border,
    },
    buttonText: { fontFamily: FONTS.bodySemibold, fontSize: 12, color: COLORS.text },
}));
