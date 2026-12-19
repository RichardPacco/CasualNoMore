import { ensureCustomTable, openDB } from "@/src/database/db";

/**
 * Tempos do HowLongToBeat por jogo, das duas plataformas. Um jogo buscado
 * fica salvo e não é buscado de novo (os tempos mudam pouco): status "ok" com
 * os tempos ou "none" (o site não tem o jogo). Limpar o banco apaga tudo.
 */
const TABLE = "hltb_times";
const COLUMNS_SQL = `
    platform TEXT NOT NULL,
    gameId INTEGER NOT NULL,
    status TEXT NOT NULL,
    hltbId INTEGER,
    mainSeconds INTEGER,
    extraSeconds INTEGER,
    completionistSeconds INTEGER,
    syncedAt INTEGER,
    PRIMARY KEY (platform, gameId)
`;

/** O registro salvo do jogo, ou null se ainda não foi buscado. */
export async function getHltbTimes(platform, gameId) {
    await ensureCustomTable(TABLE, COLUMNS_SQL);
    const db = await openDB();
    return (await db.getFirstAsync(
        `SELECT * FROM ${TABLE} WHERE platform = ? AND gameId = ?`,
        [platform, Number(gameId)]
    )) ?? null;
}

/**
 * Salva o resultado da busca: `match` (de pickHltbGame) ou null quando o
 * site não tem o jogo. Retorna o registro salvo.
 */
export async function saveHltbTimes(platform, gameId, match) {
    await ensureCustomTable(TABLE, COLUMNS_SQL);
    const db = await openDB();
    const row = {
        platform,
        gameId: Number(gameId),
        status: match ? "ok" : "none",
        hltbId: match?.id ?? null,
        mainSeconds: match?.mainSeconds ?? null,
        extraSeconds: match?.extraSeconds ?? null,
        completionistSeconds: match?.completionistSeconds ?? null,
        syncedAt: Date.now(),
    };
    const cols = Object.keys(row);
    await db.runAsync(
        `INSERT OR REPLACE INTO ${TABLE} (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`,
        cols.map(c => row[c])
    );
    return row;
}
