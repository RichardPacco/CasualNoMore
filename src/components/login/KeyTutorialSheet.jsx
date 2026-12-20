import { Ionicons } from "@expo/vector-icons";
import { Text, View } from "react-native";
import { AppText, BottomSheet, Button } from "@/src/components/ui";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { COLORS, FONTS } from "@/src/theme/colors";
import { themedStyles } from "@/src/theme/theme";
import { openLink } from "@/src/utils/openLink";
import { LOGIN_PLATFORMS } from "./loginPlatforms";

/**
 * Painel "Como pego minha chave?" do login: o passo a passo da plataforma
 * (textos em LOGIN_PLATFORMS[platform].texts), um aviso opcional, o botão que
 * abre a página da chave e a nota de privacidade.
 * Props: platform, visible, onClose.
 */
export default function KeyTutorialSheet({ platform, visible, onClose }) {
    const { t } = useLanguage();
    const config = LOGIN_PLATFORMS[platform];
    const txt = config.texts;

    return (
        <BottomSheet visible={visible} onClose={onClose} title={t(txt.tutorialTitle)}>
            <View style={styles.content}>
                {txt.tutorialSteps.map((key, index) => (
                    <View key={key} style={styles.step}>
                        <View style={styles.badge}>
                            <Text style={styles.number}>{index + 1}</Text>
                        </View>
                        <AppText variant="body" style={styles.stepText}>{t(key)}</AppText>
                    </View>
                ))}
                {txt.tutorialNote && (
                    <View style={styles.note}>
                        <Ionicons name="information-circle-outline" size={18} color={COLORS.textMuted} />
                        <AppText variant="muted" style={styles.noteText}>{t(txt.tutorialNote)}</AppText>
                    </View>
                )}
                <Button
                    label={t(txt.getKey)}
                    icon={<Ionicons name="open-outline" size={18} color={COLORS.onAccent} />}
                    onPress={() => openLink(config.getKeyUrl)}
                    accessibilityRole="link"
                />
                <View style={styles.note}>
                    <Ionicons name="lock-closed-outline" size={16} color={COLORS.textMuted} />
                    <AppText variant="muted" style={styles.noteText}>{t("loginApiKeyPrivacy")}</AppText>
                </View>
            </View>
        </BottomSheet>
    );
}

const styles = themedStyles(() => ({
    content: { gap: 16, paddingBottom: 8 },
    step: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
    badge: {
        width: 24,
        height: 24,
        marginTop: 1,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: COLORS.border,
        alignItems: "center",
        justifyContent: "center",
    },
    number: { fontFamily: FONTS.bodySemibold, fontSize: 12, color: COLORS.textSoft },
    stepText: { flex: 1 },
    note: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
    noteText: { flex: 1, fontSize: 12, lineHeight: 18 },
}));
