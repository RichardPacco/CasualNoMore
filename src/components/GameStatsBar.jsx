import { Ionicons } from "@expo/vector-icons";
import { useMemo } from "react";
import { Text, View } from "react-native";
import { ProgressBar } from "@/src/components/ui";
import Pressable from "@/src/components/ui/Pressable";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { fetchGameStats, stopGameStats, useGameStats } from "@/src/platforms/ra/gameStats";
import { COLORS, FONTS } from "@/src/theme/colors";
import { themedStyles } from "@/src/theme/theme";

/**
 * Faixa dos tempos de mastery (e das outras estatísticas, que vêm juntas) da
 * tela "Quero jogar": quantos jogos já têm o dado salvo, o andamento da busca
 * e o botão de atualizar todos / parar.
 * Props: gameIds (jogos da lista que têm conquistas); onlyWhenNeeded: some
 * quando está tudo salvo e nada está sendo buscado.
 */
export default function GameStatsBar({ gameIds, onlyWhenNeeded = false }) {
    const { t: tr } = useLanguage();
    const { stats, loaded, running, done, total, error } = useGameStats();
    const saved = useMemo(() => gameIds.filter(id => stats.has(id)).length, [gameIds, stats]);

    if (!loaded || gameIds.length === 0) return null;

    const complete = saved === gameIds.length;
    if (onlyWhenNeeded && complete && !running && !error) return null;
    const n = (v) => v.toLocaleString();
    const status = running ? tr("masteryTimesProgress", { done: n(done), total: n(total) })
        : error ? tr(error === "key" ? "masteryTimesKeyError" : "masteryTimesStopped")
            : complete ? tr("masteryTimesComplete", { total: n(saved) })
                : tr("masteryTimesSaved", { done: n(saved), total: n(gameIds.length) });
    const action = tr(running ? "masteryTimesStop" : "masteryTimesRefresh");

    return (
        <View style={styles.box}>
            <View style={styles.row}>
                <Ionicons name="time-outline" size={20} color={COLORS.gold} />
                <View style={styles.texts}>
                    <Text style={styles.title}>{tr("masteryTimes")}</Text>
                    <Text style={[styles.status, !running && error && styles.error]}>{status}</Text>
                </View>
                <Pressable
                    onPress={() => (running ? stopGameStats() : fetchGameStats(gameIds))}
                    accessibilityRole="button"
                    accessibilityLabel={`${action}: ${tr("masteryTimes")}`}
                    style={({ pressed }) => [styles.button, { opacity: pressed ? 0.8 : 1 }]}
                >
                    <Text style={styles.buttonText}>{action}</Text>
                </Pressable>
            </View>
            {running && <ProgressBar value={total > 0 ? (done / total) * 100 : 0} color={COLORS.gold} />}
        </View>
    );
}

const styles = themedStyles(() => ({
    box: {
        padding: 12,
        gap: 10,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: COLORS.borderSubtle,
        backgroundColor: COLORS.surface,
    },
    row: { flexDirection: "row", alignItems: "center", gap: 10 },
    texts: { flex: 1, minWidth: 0, gap: 2 },
    title: { fontFamily: FONTS.bodySemibold, fontSize: 14, color: COLORS.text },
    status: { fontFamily: FONTS.body, fontSize: 12, color: COLORS.textMuted },
    error: { color: COLORS.danger },
    button: {
        minHeight: 40,
        paddingHorizontal: 14,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: COLORS.border,
        alignItems: "center",
        justifyContent: "center",
    },
    buttonText: { fontFamily: FONTS.bodySemibold, fontSize: 13, color: COLORS.gold },
}));
