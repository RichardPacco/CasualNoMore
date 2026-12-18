import { Ionicons } from "@expo/vector-icons";
import { StyleSheet } from "react-native";
import Pressable from "@/src/components/ui/Pressable";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { COLORS } from "@/src/theme/colors";

/** Setinha que abre/fecha os detalhes de uma linha. Props: expanded, name, onPress. */
export default function DetailsChevron({ expanded, name, onPress }) {
    const { t: tr } = useLanguage();
    return (
        <Pressable
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={tr("gameMoreInfo", { name })}
            accessibilityState={{ expanded: !!expanded }}
            style={({ pressed }) => [styles.button, { opacity: pressed ? 0.6 : 1 }]}
        >
            <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={18} color={COLORS.textMuted} />
        </Pressable>
    );
}

const styles = StyleSheet.create({
    // área de toque grande, avançando na margem da tela para não roubar espaço do nome
    button: { width: 44, minHeight: 48, alignSelf: "stretch", marginLeft: -6, marginRight: -14, alignItems: "center", justifyContent: "center" },
});
