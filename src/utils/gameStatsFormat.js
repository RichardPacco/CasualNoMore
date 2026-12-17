// Menos jogadores que isso na mediana: o tempo é mostrado como "poucos dados"
export const MIN_SAMPLES = 5;

/** Uma casa decimal abaixo de 10 (sem ",0"), inteiro acima, no separador do idioma. */
function short(value, language) {
    const digits = value < 10 ? 1 : 0;
    return Number(value.toFixed(digits)).toLocaleString(language === "pt" ? "pt-BR" : "en-US");
}

/** Duração aproximada em horas ("~5,5 h", "~22 h") ou minutos ("~40 min"). */
export function formatHours(seconds, language) {
    const minutes = Math.round(seconds / 60);
    return minutes < 60 ? `~${Math.max(1, minutes)} min` : `~${short(seconds / 3600, language)} h`;
}

/** Pontos do set por hora até a mastery, ou null sem tempo ou sem pontos. */
export function pointsPerHour(points, masterySeconds) {
    return points > 0 && masterySeconds > 0 ? points / (masterySeconds / 3600) : null;
}

/** Multiplicador: RetroPoints ÷ pontos (quanto maior, mais difícil), ou null sem os dados. */
export function retroRatio(retroPoints, points) {
    return points > 0 && retroPoints > 0 ? retroPoints / points : null;
}

/** Multiplicador para mostrar ("1,21x"). */
export function formatRatio(ratio, language) {
    const text = ratio.toFixed(2);
    return `${language === "pt" ? text.replace(".", ",") : text}x`;
}

/** Pontos por hora para mostrar ("60", "7,5"). */
export const formatRate = short;
