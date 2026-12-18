import { Ionicons } from "@expo/vector-icons";

import Pressable from "@/src/components/ui/Pressable";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { COLORS } from "@/src/theme/colors";
import { themedStyles } from "@/src/theme/theme";

/** Rolagem (px) a partir da qual o botão aparece. */
export const SCROLL_TOP_OFFSET = 400;

/**
 * Botão "voltar ao topo" de uma lista, acima da tab bar.
 * Props: visible, listRef (ref da FlashList).
 */
export default function ScrollTopButton({ visible, listRef }) {
    const { t: tr } = useLanguage();
    if (!visible) return null;
    return (
        <Pressable
            onPress={() => listRef.current?.scrollToOffset({ offset: 0, animated: true })}
            accessibilityRole="button"
            accessibilityLabel={tr("scrollToTop")}
            style={({ pressed }) => [styles.button, { opacity: pressed ? 0.8 : 1 }]}
        >
            <Ionicons name="chevron-up" size={22} color={COLORS.accent} />
        </Pressable>
    );
}

const styles = themedStyles(() => ({
    button: {
        position: "absolute",
        right: 20,
        bottom: 100,
        width: 48,
        height: 48,
        borderRadius: 24,
        backgroundColor: COLORS.surface2,
        borderWidth: 1,
        borderColor: COLORS.border,
        alignItems: "center",
        justifyContent: "center",
        elevation: 6,
        shadowColor: "#000",
        shadowOpacity: 0.3,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 4 },
    },
}));
