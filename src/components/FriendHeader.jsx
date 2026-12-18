import { Ionicons } from "@expo/vector-icons";
import { Image, Text, View } from "react-native";
import Pressable from "@/src/components/ui/Pressable";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { COLORS, FONTS } from "@/src/theme/colors";
import { themedStyles } from "@/src/theme/theme";

/**
 * Topo das telas de um amigo (Steam e RA), no estilo do topo da biblioteca:
 * voltar, avatar (com a bolinha de status, se houver) e o nome no lugar do
 * título, com uma linha de detalhes embaixo. Tocar no nome abre o perfil.
 * Props: name, subtitle, avatarUri, statusColor, onBack, onOpenProfile
 * (null = não abre), profileLabel (leitor de tela).
 */
export default function FriendHeader({ name, subtitle, avatarUri, statusColor, onBack, onOpenProfile, profileLabel }) {
    const { t: tr } = useLanguage();
    const initials = name.split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase();

    return (
        <View style={styles.row}>
            <Pressable
                onPress={onBack}
                accessibilityRole="button"
                accessibilityLabel={tr("back")}
                style={({ pressed }) => [styles.back, { opacity: pressed ? 0.8 : 1 }]}
            >
                <Ionicons name="chevron-back" size={22} color={COLORS.text} />
            </Pressable>
            <Pressable
                onPress={onOpenProfile}
                disabled={!onOpenProfile}
                accessibilityRole="link"
                accessibilityLabel={profileLabel ? `${name}, ${profileLabel}` : name}
                style={({ pressed }) => [styles.who, { opacity: pressed ? 0.8 : 1 }]}
            >
                <View>
                    {avatarUri ? (
                        <Image source={{ uri: avatarUri }} style={styles.avatar} />
                    ) : (
                        <View style={[styles.avatar, styles.avatarFallback]}>
                            <Text style={styles.initials}>{initials}</Text>
                        </View>
                    )}
                    {statusColor && <View style={[styles.statusDot, { backgroundColor: statusColor }]} />}
                </View>
                <View style={styles.text}>
                    <Text style={styles.name} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{name}</Text>
                    {subtitle ? <Text style={styles.subtitle} numberOfLines={1}>{subtitle}</Text> : null}
                </View>
            </Pressable>
        </View>
    );
}

const styles = themedStyles(() => ({
    row: { flexDirection: "row", alignItems: "center", gap: 12 },
    // mesmo botão quadrado dos ícones do topo da biblioteca
    back: {
        width: 44,
        height: 44,
        borderRadius: 14,
        backgroundColor: COLORS.surface,
        alignItems: "center",
        justifyContent: "center",
    },
    who: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12 },
    avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: COLORS.surface2 },
    avatarFallback: { alignItems: "center", justifyContent: "center" },
    initials: { fontFamily: FONTS.display, fontSize: 16, color: COLORS.text },
    statusDot: {
        position: "absolute",
        right: -1,
        bottom: -1,
        width: 14,
        height: 14,
        borderRadius: 7,
        borderWidth: 3,
        borderColor: COLORS.bg,
    },
    text: { flex: 1, minWidth: 0 },
    name: { fontFamily: FONTS.display, fontSize: 22, letterSpacing: -0.5, color: COLORS.text },
    subtitle: { fontFamily: FONTS.body, fontSize: 13, color: COLORS.textMuted },
}));
