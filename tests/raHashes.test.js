/** Arquivos compatíveis do RA (GetGameHashes → toHashes). */
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");

const adapter = load("src/platforms/ra/adapter.js", {
    "@/src/api/retroachievements": { raBadge: x => x, raMedia: x => x },
    "@/src/utils/raDate": load("src/utils/raDate.js"),
    "./title": load("src/platforms/ra/title.js"),
});

test("converte a resposta: nome, MD5, etiquetas e patch", () => {
    const files = adapter.toHashes({
        Results: [
            { Name: "Rayman 2 - Revolution (USA) (En,Fr,De,Es,It)", MD5: "BFB764EB384F618B72496EB66578FEA5", Labels: ["redump"], PatchUrl: null },
            { Name: "Rayman 2 (Brazil) [T-Pt]", MD5: "0123456789abcdef0123456789abcdef", Labels: [], PatchUrl: "https://github.com/x/patch.zip" },
        ],
    });
    assert.deepEqual(files, [
        { name: "Rayman 2 - Revolution (USA) (En,Fr,De,Es,It)", md5: "bfb764eb384f618b72496eb66578fea5", labels: ["redump"], patchUrl: null },
        { name: "Rayman 2 (Brazil) [T-Pt]", md5: "0123456789abcdef0123456789abcdef", labels: [], patchUrl: "https://github.com/x/patch.zip" },
    ]);
});

test("resposta sem a lista é falha (não grava por cima); lista vazia vale", () => {
    assert.throws(() => adapter.toHashes(null));
    assert.throws(() => adapter.toHashes({ Results: "x" }));
    assert.deepEqual(adapter.toHashes({ Results: [] }), []);
    assert.deepEqual(adapter.toHashes({ Results: [{}] }), []);
});

test("patch sem http é ignorado e etiquetas repetidas saem", () => {
    const [file] = adapter.toHashes({ Results: [{ MD5: "aa", PatchUrl: "javascript:alert(1)", Labels: ["redump", "redump", ""] }] });
    assert.equal(file.patchUrl, null);
    assert.deepEqual(file.labels, ["redump"]);
});

const { openTestDb } = require("./helpers/db");

test("gravar só os arquivos não mexe no resto dos detalhes; jogo inexistente = null", async () => {
    const { raDb } = openTestDb();
    await raDb.saveRaProgressBatch("U", [{ GameID: 7, Title: "Rayman 2", ConsoleID: 12, ConsoleName: "PlayStation", MaxPossible: 69, NumAwarded: 69, NumAwardedHardcore: 69 }]);
    await raDb.saveRaGameInfo("U", 7, { achievements: [], details: { genre: "Plataforma" }, info: {} });
    const files = [{ name: "Rayman 2 (USA)", md5: "ab", labels: ["redump"], patchUrl: null }];
    const row = await raDb.saveRaGameHashes("U", 7, files);
    assert.equal(row.details.genre, "Plataforma");
    assert.deepEqual(row.details.hashes, files);
    assert.equal(await raDb.saveRaGameHashes("U", 99, files), null);
});
