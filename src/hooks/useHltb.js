import { useEffect, useRef, useState } from "react";
import { hltbAvailable, searchHltb } from "@/src/api/hltb";
import { getHltbTimes, saveHltbTimes } from "@/src/database/hltbDb";
import { hltbSearchTerms, pickHltbGame } from "@/src/utils/hltbMatch";

// uma busca no site por vez, no app inteiro
let queue = Promise.resolve();
// buscas em andamento por jogo (abrir a mesma aba duas vezes não busca duas vezes)
const inFlight = new Map();
// jogos que não são salvos (Steam, fora da sua biblioteca): só na memória
const memory = new Map();

/** Registro no formato do banco a partir do resultado escolhido (ou null). */
function toRow(platform, gameId, match) {
    return {
        platform, gameId: Number(gameId), status: match ? "ok" : "none",
        hltbId: match?.id ?? null,
        mainSeconds: match?.mainSeconds ?? null,
        extraSeconds: match?.extraSeconds ?? null,
        completionistSeconds: match?.completionistSeconds ?? null,
    };
}

/**
 * Tempos do jogo: do banco (ou da memória) se já buscado; senão busca no
 * site, escolhe o jogo certo e guarda. Qualquer falha da busca devolve null
 * sem guardar nada (a próxima abertura tenta de novo; a tela mostra o link).
 */
export function lookupHltb({ platform, gameId, name, year, hack = false, save = true }) {
    const key = `${platform}:${gameId}`;
    if (inFlight.has(key)) return inFlight.get(key);

    const work = (async () => {
        if (save) {
            const saved = await getHltbTimes(platform, gameId).catch(() => null);
            if (saved) return saved;
        } else if (memory.has(key)) {
            return memory.get(key);
        }
        if (!hltbAvailable()) return null;

        const run = queue.then(async () => {
            const results = await searchHltb(hltbSearchTerms(name));
            return pickHltbGame(results, { name, year, hack });
        });
        queue = run.catch(() => { });
        let match;
        try {
            match = await run;
        } catch (err) {
            console.warn("[hltb] busca falhou", err?.kind ?? "", err?.message);
            return null;
        }
        if (!save) {
            const row = toRow(platform, gameId, match);
            memory.set(key, row);
            return row;
        }
        return saveHltbTimes(platform, gameId, match).catch(() => toRow(platform, gameId, match));
    })().finally(() => inFlight.delete(key));

    inFlight.set(key, work);
    return work;
}

/**
 * Busca de novo e grava por cima, mesmo já salvo (toque longo na biblioteca).
 * "Não achou" também grava (resolve jogo que o site cadastrou depois). Falha
 * da busca não mexe no que está salvo. Retorna o registro novo ou null.
 */
export async function refreshHltb({ platform, gameId, name, year, hack = false }) {
    if (!gameId || !name || !hltbAvailable()) return null;
    const key = `${platform}:${gameId}`;
    const run = queue.then(async () => {
        const results = await searchHltb(hltbSearchTerms(name));
        return pickHltbGame(results, { name, year, hack });
    });
    queue = run.catch(() => { });
    try {
        const match = await run;
        memory.delete(key);
        return await saveHltbTimes(platform, gameId, match);
    } catch (err) {
        console.warn("[hltb] atualizar falhou", err?.kind ?? "", err?.message);
        return null;
    }
}

/**
 * Tempos do HowLongToBeat para a aba Detalhes.
 * `game`: { platform, gameId, name, year?, hack?, save? } (save false = não
 * grava; hack = jogo de fã do RA, só casa com hack no HowLongToBeat).
 * `ready`: false enquanto os detalhes do jogo carregam — espera para ter o
 * ano de lançamento, que desempata jogos de mesmo nome.
 * Retorna { loading, row } — row null = sem dado (mostrar só o link).
 */
export default function useHltb({ platform, gameId, name, year, hack = false, save = true, ready = true }) {
    const [state, setState] = useState({ loading: !!(gameId && name), row: null });
    // o ano só desempata e chega depois dos detalhes: não refaz a busca por ele
    const yearRef = useRef(year);
    yearRef.current = year;

    useEffect(() => {
        if (!gameId || !name) {
            setState({ loading: false, row: null });
            return;
        }
        let alive = true;
        setState({ loading: true, row: null });
        if (!ready) return;
        lookupHltb({ platform, gameId, name, year: yearRef.current, hack, save })
            .then(row => { if (alive) setState({ loading: false, row }); })
            .catch(() => { if (alive) setState({ loading: false, row: null }); });
        return () => { alive = false; };
    }, [platform, gameId, name, hack, save, ready]);

    return state;
}
