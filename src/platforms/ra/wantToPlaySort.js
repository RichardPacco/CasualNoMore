import { compareText } from "@/src/utils/compareText";

/** Ordenações e filtro de tempo da tela "Quero jogar" (RaWantToPlay). */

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

/**
 * Pontos do controle deslizante de tempo de mastery, em horas: mais juntos
 * no começo (onde está a maioria dos jogos). O último (Infinity) é "sem
 * limite". A faixa escolhida é { min, max } com dois desses valores.
 */
export const MASTERY_STOPS = [0, 1, 2, 3, 5, 8, 10, 15, 20, 30, 50, 75, 100, Infinity];
export const ANY_TIME = { min: 0, max: Infinity };

/** Faixa sem limite nenhum (= não filtra). */
export const isAnyTime = (range) => !range || (range.min === 0 && range.max === Infinity);

/**
 * O jogo está na faixa de tempo (min e max inclusos)? Sem limite, todos
 * passam; com limite, jogos sem o dado ficam de fora.
 */
export function inTimeRange(entry, range) {
    if (isAnyTime(range)) return true;
    const seconds = entry.stats?.masterySeconds;
    if (!seconds) return false;
    const hours = seconds / 3600;
    return hours >= range.min && hours <= range.max;
}

/** Texto da faixa: "Qualquer", "Até 10 h", "Mais de 20 h" ou "5 a 10 h". */
export function timeRangeLabel(range, tr) {
    if (isAnyTime(range)) return tr("timeAny");
    if (range.min === 0) return tr("timeUpTo", { n: range.max });
    if (range.max === Infinity) return tr("timeOver", { n: range.min });
    return tr("timeBetween", { min: range.min, max: range.max });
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
