import { parseRaDate } from "@/src/utils/raDate";

/**
 * Mural do RA: conquistas da conta e de quem ela segue, da mais nova para a
 * mais antiga. O RA não tem um feed de seguidos, então é uma chamada
 * (GetAchievementsEarnedBetween) por pessoa e período. Cada pessoa tem um
 * "cursor" com o período já buscado ({ newest, oldest }, em ms): atualizar
 * busca só depois de `newest`, e rolar até o fim busca antes de `oldest`.
 * Aqui só se planeja o que buscar: juntar o buscado com o salvo é do banco
 * (recordFeedFetch em raDb.js), que confere as regras do mural.
 */

const DAY = 24 * 60 * 60 * 1000;
/** Período de cada busca para trás (primeira carga e rolagem infinita). */
export const FEED_WINDOW = 14 * DAY;
/**
 * Margem ao atualizar: o relógio do aparelho pode estar adiantado e
 * conquistas feitas offline chegam depois com a data original. Repetidas não
 * duplicam (chave única no banco).
 */
export const FEED_OVERLAP = DAY;
/**
 * Cada atualização pede até `agora + FEED_AHEAD`: com o relógio do aparelho
 * atrasado, uma conquista recém-feita (que já conta nos pontos) ficaria fora
 * e a pessoa só seria buscada de novo no próximo desbloqueio. O cursor guarda
 * o `agora` do aparelho, para a margem da próxima busca continuar valendo.
 */
export const FEED_AHEAD = DAY;
/** Quem entra no mural (novo ou com buraco) busca no máximo isso de uma vez. */
export const FEED_CATCH_UP = 4 * FEED_WINDOW;
/** Antes disso não existe RA: a rolagem para aí. */
export const RA_START = Date.UTC(2012, 0, 1);

/**
 * Assinatura dos pontos de alguém ("hardcore/softcore", da lista de quem a
 * conta segue). Se não mudou desde a última busca, a pessoa não desbloqueou
 * nada e não precisa de chamada. Separados porque passar uma conquista de
 * softcore para hardcore não muda a soma.
 */
export const pointsKey = (friend) => `${Number(friend.points) || 0}/${Number(friend.softcore) || 0}`;

/** Item de GetAchievementsEarnedBetween -> linha do mural (null se inválido). */
export function mapUnlock(a, userUlid) {
    const date = parseRaDate(a?.Date);
    const achievementId = Number(a?.AchievementID);
    if (!date || !achievementId) return null;
    const hardcore = Number(a.HardcoreMode) === 1 || a.HardcoreMode === true;
    return {
        userUlid,
        achievementId,
        hardcore,
        date,
        title: a.Title ?? "",
        description: a.Description ?? "",
        badge: a.BadgeName ?? null,
        points: Number(a.Points) || 0,
        type: a.Type || null,
        gameId: Number(a.GameID) || null,
        gameTitle: a.GameTitle ?? "",
        gameIcon: a.GameIcon ?? null,
        consoleName: a.ConsoleName ?? "",
    };
}

/** Chave única de uma linha (a mesma conquista pode vir em softcore e depois em hardcore). */
export const unlockKey = (u) => `${u.userUlid}|${u.achievementId}|${u.hardcore ? 1 : 0}`;

/**
 * Até onde o mural está completo para todos: o `oldest` mais recente entre
 * as pessoas com cursor. Abaixo disso faltaria alguém, então não se mostra.
 * null se ninguém foi buscado ainda.
 */
export function feedFloor(cursors, ulids) {
    let floor = null;
    for (const id of ulids) {
        const c = cursors.get(id);
        if (c && (floor === null || c.oldest > floor)) floor = c.oldest;
    }
    return floor;
}

/**
 * Buscas para atualizar até `now`. `users`: [{ ulid, points }] (`points` =
 * pointsKey, ou null para sempre buscar, como a própria conta).
 * - Quem já tem cursor busca a partir do `newest` (com margem), e só se os
 *   pontos mudaram desde a última busca (ou `force`).
 * - Quem é novo, ou ficou para trás dos outros (voltou a ser seguido), busca
 *   desde o piso dos outros, no máximo FEED_CATCH_UP: o mural não abre buraco
 *   (se o piso for mais antigo, ele sobe e a rolagem completa o resto).
 * Cada busca leva `newest` e `points` para gravar no cursor (`to` vai além
 * de `now`: ver FEED_AHEAD).
 */
export function planRefresh(cursors, users, now, { force = false } = {}) {
    const ulids = users.map(u => u.ulid);
    return users.flatMap(({ ulid, points }) => {
        const others = feedFloor(cursors, ulids.filter(id => id !== ulid)) ?? now - FEED_WINDOW;
        const target = Math.min(Math.max(others, now - FEED_CATCH_UP), now - FEED_OVERLAP);
        const c = cursors.get(ulid);
        const to = now + FEED_AHEAD;
        if (!c || c.oldest > target) return [{ ulid, from: target, to, newest: now, points }];
        if (!force && points != null && c.points === points) return [];
        return [{ ulid, from: Math.max(c.oldest, c.newest - FEED_OVERLAP), to, newest: now, points }];
    });
}

/**
 * Buscas para a próxima janela antiga: todos descem até `piso - janela`.
 * Quem já tem esse período (ou nunca foi buscado) fica de fora.
 */
export function planOlder(cursors, ulids) {
    const floor = feedFloor(cursors, ulids);
    if (floor === null) return [];
    const target = Math.max(RA_START, floor - FEED_WINDOW);
    return ulids
        .map(id => ({ ulid: id, c: cursors.get(id) }))
        .filter(({ c }) => c && c.oldest > target)
        .map(({ ulid, c }) => ({ ulid, from: target, to: c.oldest }));
}

/** Chegou ao começo do RA: não há mais o que buscar para trás. */
export const feedExhausted = (cursors, ulids) => {
    const floor = feedFloor(cursors, ulids);
    return floor !== null && floor <= RA_START;
};

const dayKey = (ms) => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

/**
 * Linhas da lista: cabeçalho do dia, cabeçalho da pessoa (só quando muda a
 * pessoa ou o dia) e as conquistas. O piso vem de `ulids` (a conta e quem
 * ela segue agora: todos são buscados); só entra quem está em `shown` (o
 * filtro de pessoas; padrão: todos) e o que está acima do piso. `last` marca
 * a última conquista de um bloco (sem divisória embaixo).
 */
export function buildFeedRows(list, cursors, ulids, shown = ulids) {
    const allowed = new Set(shown);
    const floor = feedFloor(cursors, ulids);
    const seen = new Set();
    const visible = list
        .filter(u => allowed.has(u.userUlid) && (floor === null || u.date >= floor))
        .filter(u => {
            const k = unlockKey(u);
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
        })
        .sort((a, b) => b.date - a.date || b.achievementId - a.achievementId);

    const rows = [];
    let day = null;
    let owner = null;
    const closeBlock = () => {
        const prev = rows[rows.length - 1];
        if (prev?.kind === "unlock") rows[rows.length - 1] = { ...prev, last: true };
    };
    for (const u of visible) {
        const k = dayKey(u.date);
        if (k !== day) {
            closeBlock();
            rows.push({ kind: "day", id: `d${k}`, date: u.date });
            day = k;
            owner = null;
        }
        if (u.userUlid !== owner) {
            closeBlock();
            rows.push({ kind: "owner", id: `o${unlockKey(u)}`, userUlid: u.userUlid });
            owner = u.userUlid;
        }
        rows.push({ kind: "unlock", id: unlockKey(u), ...u });
    }
    closeBlock();
    return rows;
}

/** "Hoje", "Ontem" ou dia e mês ("21 de dezembro"; com o ano se não for o atual). */
export function feedDayLabel(ms, { now = Date.now(), tr, language }) {
    const start = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
    const diff = Math.round((start(now) - start(ms)) / DAY);
    if (diff === 0) return tr("feedToday");
    if (diff === 1) return tr("feedYesterday");
    const sameYear = new Date(ms).getFullYear() === new Date(now).getFullYear();
    return new Date(ms).toLocaleDateString(language === "en" ? "en-US" : "pt-BR", {
        day: "numeric", month: "long", ...(sameYear ? {} : { year: "numeric" }),
    });
}
