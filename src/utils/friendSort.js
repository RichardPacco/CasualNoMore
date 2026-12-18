import { compareText } from "@/src/utils/compareText";

/**
 * Ordenações das listas de amigos. A primeira de cada lista é a padrão.
 * Empates (e "name") vão por nome, em ordem alfabética.
 */
export const STEAM_FRIEND_SORTS = ["common", "online", "games", "name"];
export const RA_FRIEND_SORTS = ["points", "softcore", "name"];

export const FRIEND_SORT_LABELS = {
    common: "friendSortCommon",
    online: "friendSortOnline",
    games: "friendSortGames",
    name: "sortName",
    points: "metricPoints",
    softcore: "friendSortSoftcore",
};

const steamName = (f) => f.profile?.personaname || "";

/** Steam: em jogo primeiro, depois online, depois offline. */
function presence(f) {
    if (f.profile?.gameextrainfo) return 2;
    return Number(f.profile?.personastate) > 0 ? 1 : 0;
}

const STEAM_KEYS = {
    common: (f) => f.commonGames?.length ?? 0,
    online: presence,
    games: (f) => f.games?.game_count ?? 0,
};

/** Ordena (cópia) os amigos da Steam. */
export function sortSteamFriends(list, sort) {
    const key = STEAM_KEYS[sort];
    return [...list].sort((a, b) => (key ? key(b) - key(a) : 0) || compareText(steamName(a), steamName(b)));
}

const RA_KEYS = {
    points: (f) => f.points ?? 0,
    softcore: (f) => f.softcore ?? 0,
};

/** Ordena (cópia) os usuários do RA (seguindo/seguidores). */
export function sortRaFriends(list, sort) {
    const key = RA_KEYS[sort];
    return [...list].sort((a, b) => (key ? key(b) - key(a) : 0) || compareText(a.user ?? "", b.user ?? ""));
}
