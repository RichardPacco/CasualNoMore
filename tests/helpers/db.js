/**
 * db.js e raDb.js reais sobre um SQLite em memória, com a interface do
 * expo-sqlite. `delay` (ms) deixa cada comando assíncrono como no aparelho,
 * para outros entrarem no meio.
 */
const { load } = require("./load");

// do próprio Node, a partir do 22.5; antes disso, null (os testes pulam)
let sqlite = null;
try { sqlite = require("node:sqlite"); } catch { /* Node antigo */ }

function openTestDb({ delay = 0 } = {}) {
    const raw = new sqlite.DatabaseSync(":memory:");
    const slow = (fn) => async (...args) => {
        if (delay) await new Promise(resolve => setTimeout(resolve, delay));
        return fn(...args);
    };
    const conn = {
        execAsync: slow(sql => raw.exec(sql)),
        runAsync: slow((sql, params = []) => raw.prepare(sql).run(...params)),
        getAllAsync: slow((sql, params = []) => raw.prepare(sql).all(...params)),
        getFirstAsync: slow((sql, params = []) => raw.prepare(sql).get(...params) ?? null),
        // igual ao do expo-sqlite: não é exclusiva
        withTransactionAsync: async (fn) => {
            try {
                await conn.execAsync("BEGIN");
                await fn();
                await conn.execAsync("COMMIT");
            } catch (err) {
                await conn.execAsync("ROLLBACK");
                throw err;
            }
        },
    };
    const db = load("src/database/db.js", { "expo-sqlite": { openDatabaseAsync: async () => conn } });
    return { raw, conn, db, raDb: load("src/database/raDb.js", { "@/src/database/db": db }) };
}

module.exports = { openTestDb, sqlite };
