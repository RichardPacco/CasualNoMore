import { getGameHashes, getGameInfoAndUserProgress } from "@/src/api/retroachievements";
import { saveRaGameHashes, saveRaGameInfo } from "@/src/database/raDb";
import { computeProgress } from "@/src/utils/achievements";
import { useCallback, useEffect, useRef, useState } from "react";
import { toAchievements, toDetails, toHashes } from "./adapter";

/**
 * Dados de um jogo do RetroAchievements para a tela do jogo: conquistas
 * (formato comum), detalhes e a linha atualizada do banco. Com o jogo já
 * salvo, usa só o banco: busca GetGameInfoAndUserProgress na primeira vez que
 * o jogo é aberto, quando a contagem da biblioteca mudou desde a última busca
 * ou quando o usuário atualiza (`refresh`), gravando o resultado no banco.
 *
 * Uma busca serve às duas abas (Conquistas e Detalhes): a GameScreen chama
 * este hook e repassa os dados. `row` null = não é jogo do RA (não faz nada).
 */
export default function useRaGame(row, account) {
    const ulid = account?.ulid ?? null;
    const gameId = row?.gameId ?? null;

    const [current, setCurrent] = useState(row);
    const [achievements, setAchievements] = useState(row?.achievements || []);
    const [loading, setLoading] = useState(!!row && !row?.achievements);
    const [error, setError] = useState(false);

    // a busca em andamento é descartada se o jogo mudar ou a tela fechar
    const genRef = useRef(0);
    // Arquivos compatíveis: buscados uma vez por jogo e guardados; depois só
    // o toque longo na biblioteca busca de novo (refreshGame em useRaLibrary)
    const savedHashes = useRef(undefined);
    savedHashes.current = current?.details?.hashes;

    /**
     * Busca o jogo no RA e grava. Retorna as conquistas (ou null se falhar).
     * `known`: arquivos compatíveis já salvos (passados por quem chama, para
     * não depender de um estado que ainda não atualizou).
     */
    const fetchGame = useCallback(async (known) => {
        if (!ulid || !gameId) return null;
        const gen = ++genRef.current;
        try {
            // arquivos compatíveis: os já salvos; sem eles, busca junto (se
            // falhar, fica sem o campo e a próxima abertura tenta de novo)
            const [info, hashes] = await Promise.all([
                getGameInfoAndUserProgress(ulid, gameId),
                Array.isArray(known) ? known : getGameHashes(gameId).then(toHashes).catch(() => undefined),
            ]);
            if (genRef.current !== gen) return null;
            const list = toAchievements(info);
            const saved = await saveRaGameInfo(ulid, gameId, {
                achievements: list,
                details: { ...toDetails(info), hashes },
                info,
            });
            if (genRef.current !== gen) return null;
            setAchievements(list);
            if (saved) setCurrent(saved);
            setError(false);
            return list;
        } catch (err) {
            console.warn("[RaGame] busca falhou", gameId, err?.message);
            if (genRef.current === gen) setError(true);
            return null;
        } finally {
            if (genRef.current === gen) setLoading(false);
        }
    }, [ulid, gameId]);

    /** Só os arquivos compatíveis (jogo já salvo sem eles). Falha: tenta na próxima abertura. */
    const fetchHashes = useCallback(async () => {
        if (!ulid || !gameId) return;
        const gen = genRef.current;
        try {
            const hashes = toHashes(await getGameHashes(gameId));
            if (genRef.current !== gen) return;
            const saved = await saveRaGameHashes(ulid, gameId, hashes);
            if (genRef.current === gen && saved) setCurrent(saved);
        } catch (err) {
            console.warn("[RaGame] arquivos compatíveis falharam", gameId, err?.message);
        }
    }, [ulid, gameId]);

    useEffect(() => {
        if (!row) return;
        setCurrent(row);
        setAchievements(row.achievements || []);
        // Já buscado antes e a biblioteca não viu mudança: fica com o banco.
        // A sincronização da biblioteca atualiza a contagem (numAwardedHardcore,
        // maxPossible) mas não a lista; se a contagem não bate com a lista
        // salva, alguma coisa mudou (ex.: conquista nova no emulador) e busca.
        const saved = Array.isArray(row.achievements) ? row.achievements : [];
        const savedUnlocked = saved.filter(a => a.achieved).length;
        const changed = (row.numAwardedHardcore ?? savedUnlocked) !== savedUnlocked
            || (row.maxPossible ?? saved.length) !== saved.length
            // lista salva antes do detalhe de raridade (casual/hardcore): busca de novo
            || (saved.length > 0 && saved[0].players === undefined);
        if (row.achievementsStatus === "done" && !changed) {
            setLoading(false);
            // jogo salvo antes dos arquivos compatíveis: busca só eles, uma vez
            if (!Array.isArray(row.details?.hashes)) fetchHashes();
        } else {
            // com a lista antiga na tela, busca por cima sem a tela de carregamento
            setLoading(saved.length === 0);
            fetchGame(row.details?.hashes);
        }
        return () => {
            // jogo trocou ou a tela fechou: a busca em andamento para de escrever
            // eslint-disable-next-line react-hooks/exhaustive-deps -- incremento intencional do counter
            genRef.current++;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- só quando o jogo muda
    }, [gameId, ulid]);

    // atualizar a tela do jogo reaproveita os arquivos já salvos
    const refresh = useCallback(() => fetchGame(savedHashes.current), [fetchGame]);

    const { unlocked, total, percent } = computeProgress(achievements);
    const points = achievements.reduce((sum, a) => sum + (a.points || 0), 0);
    const pointsEarned = achievements.reduce((sum, a) => sum + (a.achieved ? a.points || 0 : 0), 0);

    return {
        row: current,
        details: current?.details ?? null,
        mergedCheevos: achievements,
        loading,
        error,
        unlocked,
        total,
        percent,
        points,
        pointsEarned,
        refresh,
    };
}
