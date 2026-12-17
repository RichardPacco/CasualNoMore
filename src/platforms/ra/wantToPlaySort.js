import { compareText } from "@/src/utils/compareText";

/** Ordenações e faixas de tempo da tela "Quero jogar" (RaWantToPlay). */

// Ordenações: rótulo e direção padrão ("asc" = menor/A primeiro)
export const SORTS = {
    name: { label: "sortName", dir: "asc" },
    console: { label: "console", dir: "asc" },
    achievements: { label: "achievements", dir: "desc" },
    points: { label: "raPoints", dir: "desc" },
    // pelas estatísticas do jogo (gameStats)
    pointsPerHour: { label: "sortPointsPerHour", dir: "desc" },
    masteryTime: { label: "sortMasteryTime", dir: "asc" },
    beatTime: { label: "sortBeatTime", dir: "asc" },
    retroPoints: { label: "truePoints", dir: "desc" },
    ratio: { label: "sortRatio", dir: "asc" },
    players: { label: "players", dir: "desc" },
    rarest: { label: "sortRarest", dir: "desc" },
};

// Faixas do filtro de tempo de mastery, em horas (min incluso, max não)
export const TIME_RANGES = [
    { value: "upTo5", min: 0, max: 5 },
    { value: "5to10", min: 5, max: 10 },
    { value: "10to25", min: 10, max: 25 },
    { value: "25to50", min: 25, max: 50 },
    { value: "over50", min: 50, max: Infinity },
];

/** Faixa de tempo de mastery do jogo, ou null sem o dado. */
export function timeRangeOf(entry) {
    const seconds = entry.stats?.masterySeconds;
    if (!seconds) return null;
    const hours = seconds / 3600;
    return TIME_RANGES.find(r => hours >= r.min && hours < r.max).value;
}

/**
 * Ordena as entradas pelo tipo e direção (desempate pelo nome). Jogos sem o
 * dado da ordenação ficam no fim nas duas direções.
 */
export function sortEntries(list, type, dir) {
    const sign = dir === "desc" ? -1 : 1;
    const byName = (a, b) => compareText(a.name, b.name);
    const value = {
        achievements: e => e.achievements,
        points: e => e.points,
        pointsPerHour: e => e.rate,
        masteryTime: e => e.stats?.masterySeconds,
        beatTime: e => e.stats?.beatSeconds,
        retroPoints: e => e.stats?.retroPoints,
        ratio: e => e.ratio,
        players: e => e.stats?.players,
        rarest: e => e.stats?.rarestPercent,
    }[type];
    return [...list].sort((a, b) => {
        let diff;
        if (type === "name") diff = byName(a, b);
        else if (type === "console") diff = compareText(a.consoleName || "", b.consoleName || "");
        else {
            const va = value(a) ?? null, vb = value(b) ?? null;
            if (va === null || vb === null) {
                return (va === null) - (vb === null) || byName(a, b);
            }
            diff = va - vb;
        }
        return sign * diff || byName(a, b);
    });
}
