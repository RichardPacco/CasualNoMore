import { formatPercent } from "@/src/utils/formatPercent";
import { formatHours, formatRate, formatRatio, MIN_SAMPLES } from "@/src/utils/gameStatsFormat";

const NONE = "—";

/**
 * Coluna da direita de um jogo da lista "Quero jogar": o dado da ordenação
 * escolhida, { value, label }. Por nome e console, o tempo de mastery. Null
 * enquanto as estatísticas do jogo não chegaram. Tempo com poucos jogadores
 * leva o aviso "poucos dados".
 */
export function sortMetric(entry, sort, tr, language) {
    const { stats, rate, ratio } = entry;
    const n = (v) => (v ?? null) === null ? NONE : v.toLocaleString();
    if (sort === "achievements") return { value: n(entry.achievements), label: tr("metricAchievements") };
    if (sort === "points") return { value: n(entry.points), label: tr("metricPoints") };
    if (!stats) return null;

    const few = (samples) => samples < MIN_SAMPLES;
    switch (sort) {
        case "retroPoints": return { value: n(stats.retroPoints), label: tr("truePoints") };
        case "ratio": return { value: ratio === null ? NONE : formatRatio(ratio, language), label: tr("metricRatio") };
        case "players": return { value: n(stats.players), label: tr("metricPlayers") };
        case "rarest": return {
            value: (stats.rarestPercent ?? null) === null ? NONE : formatPercent(stats.rarestPercent, language),
            label: tr("metricRarest"),
        };
        case "beatTime": return stats.beatSeconds
            ? { value: formatHours(stats.beatSeconds, language), label: tr(few(stats.beatSamples) ? "fewData" : "metricBeat") }
            : { value: NONE, label: tr("metricBeat") };
        case "pointsPerHour": return rate === null
            ? { value: NONE, label: tr("metricRate") }
            : { value: formatRate(rate, language), label: tr(few(stats.masterySamples) ? "fewData" : "metricRate") };
        default: {
            if (!stats.masterySeconds) return { value: NONE, label: tr("metricMastery") };
            return {
                value: formatHours(stats.masterySeconds, language),
                label: few(stats.masterySamples) ? tr("fewData")
                    : rate === null ? tr("metricMastery") : tr("pointsPerHour", { n: formatRate(rate, language) }),
            };
        }
    }
}

/** Todos os dados do jogo para os detalhes da linha: [{ key, label, value, note }]. */
export function detailCells(entry, tr, language) {
    const { stats } = entry;
    const value = (sort) => sortMetric(entry, sort, tr, language)?.value ?? NONE;
    const note = (seconds, samples) => (seconds && samples < MIN_SAMPLES ? tr("fewData") : null);
    return [
        { key: "mastery", label: tr("metricMastery"), value: value("masteryTime"), note: note(stats?.masterySeconds, stats?.masterySamples) },
        { key: "beat", label: tr("metricBeat"), value: value("beatTime"), note: note(stats?.beatSeconds, stats?.beatSamples) },
        { key: "rate", label: tr("metricRate"), value: value("pointsPerHour") },
        { key: "points", label: tr("metricPoints"), value: value("points") },
        { key: "retroPoints", label: tr("truePoints"), value: value("retroPoints") },
        { key: "ratio", label: tr("metricRatio"), value: value("ratio") },
        { key: "players", label: tr("metricPlayers"), value: value("players") },
        { key: "rarest", label: tr("metricRarest"), value: value("rarest") },
        { key: "missable", label: tr("metricMissable"), value: (stats?.missable ?? null) === null ? NONE : stats.missable.toLocaleString() },
    ];
}
