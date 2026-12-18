import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { Image, View } from "react-native";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { COLORS } from "@/src/theme/colors";
import { themedStyles } from "@/src/theme/theme";

// medalha de jogo completo, a mesma de antes do redesign
const completionIcon = require("../../assets/images/completion_icon.png");

// prata para o "completo" do RA (100% em softcore): o cinza de texto do tema
const silver = () => COLORS.textSoft;

/**
 * Medalha do card pelo nível (`award` do LibraryGame):
 * - "complete" (Steam, 100%): a medalha dourada;
 * - "mastered" (RA, 100% hardcore): coroa dourada, como no site do RA;
 * - "completed" (100% softcore): a mesma medalha em prata (sem uso hoje: só
 *   hardcore conta no RA, decisão D2);
 * - "beaten" (RA, zerou): bandeira.
 * Props: award, size.
 */
export default function AwardMedal({ award, size = 24 }) {
    const { t: tr } = useLanguage();
    if (!award) return null;

    if (award === "beaten") {
        return (
            <View
                style={[styles.flag, { width: size, height: size, borderRadius: size / 2 }]}
                accessibilityLabel={tr("awardBeaten")}
            >
                <Ionicons name="flag" size={Math.round(size * 0.6)} color={COLORS.accent} />
            </View>
        );
    }

    if (award === "mastered") {
        return (
            <View
                style={[styles.crown, { width: size, height: size }]}
                accessibilityLabel={tr("awardMastered")}
            >
                <MaterialCommunityIcons name="crown" size={size} color={COLORS.gold} />
            </View>
        );
    }

    const label = award === "completed" ? tr("awardCompleted")
            : tr("filterCompleted");
    return (
        <Image
            source={completionIcon}
            style={[{ width: size, height: size }, award === "completed" && { tintColor: silver() }]}
            resizeMode="contain"
            accessibilityLabel={label}
        />
    );
}

const styles = themedStyles(() => ({
    flag: { backgroundColor: COLORS.accentSoft, alignItems: "center", justifyContent: "center" },
    crown: { alignItems: "center", justifyContent: "center" },
}));
