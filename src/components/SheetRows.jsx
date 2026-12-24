import { Ionicons } from "@expo/vector-icons";
import { Switch, Text, View } from "react-native";
import Pressable from "@/src/components/ui/Pressable";
import { COLORS, FONTS } from "@/src/theme/colors";
import { themedStyles } from "@/src/theme/theme";

/**
 * Linhas dos painéis inferiores (filtros, ordenação), no padrão das listas do
 * app: linhas com divisória, sem caixas. A escolhida fica na cor de destaque,
 * com um check à direita.
 */

/** Opção (escolha única, ou várias com role "checkbox"): nome, contagem opcional e o check. */
export function OptionRow({ label, count, on, onPress, compact = false, role = "radio" }) {
    return (
        <Pressable
            onPress={onPress}
            accessibilityRole={role}
            accessibilityState={{ checked: on }}
            accessibilityLabel={count != null ? `${label}, ${count}` : label}
            style={({ pressed }) => [styles.row, compact && styles.compact, { opacity: pressed ? 0.7 : 1 }]}
        >
            <Text style={[styles.label, on && styles.labelOn]} numberOfLines={1}>{label}</Text>
            {count != null && <Text style={[styles.count, on && { color: COLORS.accent }]}>{count.toLocaleString()}</Text>}
            <View style={styles.check}>
                {on && <Ionicons name="checkmark" size={20} color={COLORS.accent} />}
            </View>
        </Pressable>
    );
}

/** Liga/desliga: nome e a chave. */
export function ToggleRow({ label, value, onChange }) {
    return (
        <View style={styles.row}>
            <Text style={styles.label}>{label}</Text>
            <Switch
                value={!!value}
                onValueChange={onChange}
                accessibilityLabel={label}
                trackColor={{ false: COLORS.border, true: COLORS.accent }}
                thumbColor={COLORS.switchThumb}
            />
        </View>
    );
}

const styles = themedStyles(() => ({
    row: {
        minHeight: 50,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        borderBottomWidth: 1,
        borderBottomColor: COLORS.borderSubtle,
    },
    compact: { minHeight: 44 },
    label: { flex: 1, fontFamily: FONTS.body, fontSize: 15, color: COLORS.text },
    labelOn: { fontFamily: FONTS.bodySemibold, color: COLORS.accent },
    count: { fontFamily: FONTS.body, fontSize: 13, color: COLORS.textMuted },
    check: { width: 22, alignItems: "flex-end" },
}));
