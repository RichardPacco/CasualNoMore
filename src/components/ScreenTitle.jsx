import { Text, View } from "react-native";
import { COLORS, FONTS } from "@/src/theme/colors";
import { themedStyles } from "@/src/theme/theme";

/**
 * Título fixo de uma aba (Perfil, Configurações), fora da rolagem: mesmo
 * tamanho e posição do título da biblioteca (LibraryTopBar).
 */
export default function ScreenTitle({ children }) {
    return (
        <View style={styles.header}>
            <Text style={styles.title} accessibilityRole="header" numberOfLines={1}>{children}</Text>
        </View>
    );
}

const styles = themedStyles(() => ({
    header: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 4 },
    title: { lineHeight: 44, fontFamily: FONTS.display, fontSize: 24, letterSpacing: -0.5, color: COLORS.text },
}));
