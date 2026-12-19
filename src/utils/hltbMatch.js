/**
 * Escolhe, entre os resultados da busca do HowLongToBeat, o jogo que é o
 * mesmo do app. Na dúvida, nenhum: o resultado fica salvo para sempre, então
 * é melhor não mostrar tempo do que mostrar o de outro jogo (o link continua).
 *
 * Regra: aceita o mesmo nome, ou um nome que só difere por palavras de
 * edição ("Remastered", "GOTY Edition", "The"...). Qualquer outra palavra a
 * mais ou a menos (um número de sequência, "Remake", "Red"/"Blue") recusa.
 */

// só romanos de duas letras ou mais: "X" (Mega Man X), "I" (I Am Setsuna) e
// "V" ficam como estão (os dois lados passam pela mesma regra)
const ROMAN = { ii: "2", iii: "3", iv: "4", vi: "6", vii: "7", viii: "8", ix: "9", xi: "11", xii: "12", xiii: "13", xiv: "14", xv: "15", xvi: "16" };

// palavras que podem sobrar de um lado sem mudar o jogo
const EDITION_WORDS = new Set([
    "remastered", "remaster", "definitive", "edition", "goty", "game", "of", "the", "year",
    "deluxe", "complete", "enhanced", "directors", "cut", "hd", "anniversary", "ultimate",
    "a", "an", "and",
]);

/** Tira marcações do RA ("~Hack~ ", "[Subset - Bonus]") e símbolos de marca. */
function cleanTitle(name = "") {
    return String(name)
        .replace(/^(\s*~[^~]+~\s*)+/, "")
        .replace(/\[subset[^\]]*\]/gi, "")
        .replace(/[™®©]/g, "")
        .trim();
}

/** Nome comparável: sem marcações, acentos e pontuação; romanos viram números. */
export function normalizeName(name = "") {
    return cleanTitle(name)
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/&/g, " and ")
        .replace(/['’]/g, "")
        .replace(/[^a-z0-9]+/g, " ")
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map(w => ROMAN[w] ?? w)
        .join(" ");
}

/**
 * Palavras para a busca no site: o nome como o usuário digitaria (romanos,
 * "&" e apóstrofos mantidos, que é como o site guarda os nomes), só sem as
 * marcações e a pontuação solta.
 */
export function hltbSearchTerms(name) {
    return cleanTitle(name)
        .replace(/[:;,!?()[\]{}"“”]/g, " ")
        .replace(/\s-\s/g, " ")
        .split(/\s+/)
        .filter(Boolean);
}

/** Palavras que sobram de cada lado (contando repetidas). */
function difference(a, b) {
    const pool = [...b];
    const onlyA = [];
    for (const w of a) {
        const i = pool.indexOf(w);
        if (i >= 0) pool.splice(i, 1);
        else onlyA.push(w);
    }
    return [onlyA, pool];
}

/**
 * Nota de um resultado: 1 = mesmo nome; 0.9 = só palavras de edição de
 * diferença; 1.01 = mesmo nome + o ano do jogo ("DOOM (2016)" para o DOOM
 * de 2016, que senão pegaria o de 1993); 0 = outro jogo.
 */
function scoreFor(target, year, game) {
    let best = 0;
    const targetWords = target.split(" ");
    for (const candidate of [game.name, game.alias].filter(Boolean)) {
        const n = normalizeName(candidate);
        if (n === target) {
            best = Math.max(best, 1);
            continue;
        }
        const [extraTarget, extraCandidate] = difference(targetWords, n.split(" "));
        const onlyEdition = (words) => words.every(w => EDITION_WORDS.has(w));
        if (extraTarget.length === 0 && extraCandidate.length === 1 && year
            && /^\d{4}$/.test(extraCandidate[0]) && Math.abs(Number(extraCandidate[0]) - year) <= 1) {
            best = Math.max(best, 1.01);
        } else if (onlyEdition(extraTarget) && onlyEdition(extraCandidate)) {
            best = Math.max(best, 0.9);
        }
    }
    return best;
}

/**
 * O resultado que corresponde ao jogo, ou null.
 * `game`: { name, year?, hack? } — hack: jogo de fã (no HowLongToBeat, só os
 * marcados como hack). `results`: lista de toHltbGame (na ordem do site, dos
 * mais populares para os menos).
 */
export function pickHltbGame(results, { name, year, hack = false } = {}) {
    const target = normalizeName(name);
    if (!target || !Array.isArray(results)) return null;
    let best = null;
    for (const game of results) {
        const isHack = game.type === "hack" || game.type === "mod";
        if (hack !== isHack) continue;
        let score = scoreFor(target, year, game);
        if (score === 0) continue;
        // mesmo nome em mais de um resultado: o de ano mais próximo
        if (year && game.year) score -= Math.min(Math.abs(game.year - year), 50) / 1000;
        if (!best || score > best.score) best = { game, score };
    }
    return best?.game ?? null;
}
