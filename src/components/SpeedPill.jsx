import { Ionicons } from "@expo/vector-icons";
import { useSyncExternalStore } from "react";
import { View } from "react-native";
import { AppText } from "@/src/components/ui";
import Pressable from "@/src/components/ui/Pressable";
import { useSettings } from "@/src/context/SettingsContext";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { COLORS, FONTS } from "@/src/theme/colors";
import { themedStyles, withAlpha } from "@/src/theme/theme";
import { getDownloadSpeed, nextDownloadSpeed, setDownloadSpeed, subscribeDownloadSpeed } from "@/src/utils/downloadSpeed";

const ICONS = { normal: "flash-outline", turbo: "flash", unlimited: "infinite" };

/**
 * Botão da velocidade de download da Steam no card de sincronização: cada
 * toque passa para a próxima (normal → turbo → ilimitada) e salva a preferência. Mostra a que vale agora: depois de um 429, normal.
 */
export default function SpeedPill() {
    const { t: tr } = useLanguage();
    const { updateSettings } = useSettings();
    // a que vale agora (re-renderiza quando muda)
    const { effective } = useSyncExternalStore(subscribeDownloadSpeed, getDownloadSpeed);
    const on = effective !== "normal";
    const label = tr(`speed_${effective}`);
    const color = on ? COLORS.gold : COLORS.textSoft;

    const cycle = () => {
        const next = nextDownloadSpeed(effective);
        // direto também: se a preferência salva já for essa (recuo por 429), o
        // efeito do SettingsProvider não roda
        setDownloadSpeed(next);
        updateSettings({ downloadSpeed: next });
    };

    return (
        <Pressable
            onPress={cycle}
            accessibilityRole="button"
            accessibilityLabel={tr("speedA11y", { speed: label })}
            hitSlop={{ top: 6, bottom: 6 }}
            style={({ pressed }) => [styles.pill, on && styles.pillOn, { opacity: pressed ? 0.8 : 1 }]}
        >
            <View style={styles.row}>
                <Ionicons name={ICONS[effective]} size={14} color={color} />
                <AppText variant="muted" style={[styles.label, { color }]}>{label}</AppText>
            </View>
        </Pressable>
    );
}

const styles = themedStyles(() => ({
    // pílula pequena, dourada fora do normal
    pill: {
        height: 32,
        justifyContent: "center",
        paddingHorizontal: 10,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: COLORS.border,
    },
    pillOn: { borderColor: COLORS.gold, backgroundColor: withAlpha(COLORS.gold, 0.12) },
    row: { flexDirection: "row", alignItems: "center", gap: 4 },
    label: { fontFamily: FONTS.bodySemibold, fontSize: 12 },
}));
