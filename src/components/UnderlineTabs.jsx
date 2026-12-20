import { Ionicons } from "@expo/vector-icons";
import { Text, View } from "react-native";
import Pressable from "@/src/components/ui/Pressable";
import { COLORS, FONTS } from "@/src/theme/colors";
import { themedStyles } from "@/src/theme/theme";

/**
 * Abas sublinhadas, o padrão do app (biblioteca, amigos, jogos do amigo, tela
 * do jogo): nome, contagem opcional ao lado e um traço na cor de destaque sob
 * a escolhida. Props: tabs [{ key, label, count?, icon?, after?, accessibilityLabel? }]
 * (icon: nome do Ionicons ou um elemento; after: elemento depois do nome),
 * value, onChange(key), stretch (abas dividem a largura em partes iguais;
 * "content": cada uma cresce a partir do próprio tamanho, para nomes longos).
 */
export default function UnderlineTabs({ tabs, value, onChange, stretch = false }) {
    return (
        <View style={styles.tabs} accessibilityRole="tablist">
            {tabs.map(({ key, label, count, icon, after, accessibilityLabel }) => {
                const on = key === value;
                return (
                    <Pressable
                        key={key}
                        onPress={() => !on && onChange(key)}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: on }}
                        accessibilityLabel={accessibilityLabel ?? (count != null ? `${label}, ${count}` : label)}
                        style={[styles.tab, stretch === "content" ? styles.tabGrow : stretch && styles.tabStretch, on && styles.tabOn]}
                    >
                        {typeof icon === "string"
                            ? <Ionicons name={icon} size={17} color={on ? COLORS.accent : COLORS.textMuted} />
                            : icon}
                        <Text style={[styles.label, on && styles.labelOn]} numberOfLines={1}>{label}</Text>
                        {count != null && <Text style={styles.count}>{count.toLocaleString()}</Text>}
                        {after}
                    </Pressable>
                );
            })}
        </View>
    );
}

const styles = themedStyles(() => ({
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
    tabStretch: { flex: 1, justifyContent: "center" },
    tabGrow: { flexGrow: 1, flexShrink: 1, justifyContent: "center" },
    tabOn: { borderBottomColor: COLORS.accent },
    label: { flexShrink: 1, fontFamily: FONTS.bodySemibold, fontSize: 15, color: COLORS.textMuted },
    labelOn: { color: COLORS.text },
    count: { fontFamily: FONTS.body, fontSize: 13, color: COLORS.textMuted },
}));
