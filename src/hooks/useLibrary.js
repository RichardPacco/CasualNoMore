import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AuthContext } from "@/src/context/AuthContext";
import { parseJson } from "@/src/database/db";
import { refreshHltb } from "@/src/hooks/useHltb";
import { useSettings } from "@/src/context/SettingsContext";
import { PLATFORM_ORDER, PLATFORMS } from "@/src/platforms";
import useRaLibrary from "@/src/platforms/ra/useRaLibrary";
import useSteamLibrary from "@/src/platforms/steam/useSteamLibrary";
import { onGameChanged } from "@/src/utils/gameEvents";

// Plataforma escolhida no seletor da biblioteca (salva no aparelho)
const ACTIVE_PLATFORM_KEY = "@library_platform";

/** Dados da busca no HowLongToBeat para um jogo da biblioteca (nome, ano, hack). */
function hltbInputFor(game, rows) {
    if (game.platform === "steam") {
        const row = rows.steam.find(r => r.appid === game.id);
        const details = parseJson(row?.details);
        const year = Number(details?.release_date?.date?.match(/\d{4}/)?.[0]) || null;
        return { platform: "steam", gameId: game.id, name: row?.name || game.name, year };
    }
    const row = rows.ra.find(r => r.gameId === game.id);
    const year = Number(String(row?.details?.released ?? "").slice(0, 4)) || null;
    return { platform: "ra", gameId: game.id, name: row?.title || game.name, year, hack: !!game.flags?.hack };
}

/**
 * Biblioteca separada por plataforma (decisão D1 do plano): as bibliotecas
 * de todas as plataformas conectadas sincronizam em segundo plano, e a tela
 * mostra uma por vez (`active`, escolhida no seletor e salva no aparelho).
 *
 * Os jogos vêm no formato comum (LibraryGame). No RA, as opções de
 * esconder hacks/subsets vêm das preferências. As ações (atualizar, fixar, reler) vão para a plataforma do
 * próprio jogo.
 */
export default function useLibrary() {
    const { accounts } = useContext(AuthContext);
    const { settings } = useSettings();
    const steam = useSteamLibrary(accounts.steam?.steamId ?? null);
    const ra = useRaLibrary(accounts.ra);

    // ---------- plataforma ativa ----------
    const connected = useMemo(() => PLATFORM_ORDER.filter(p => !!accounts[p]), [accounts]);
    const [preferred, setPreferred] = useState(null);
    useEffect(() => {
        AsyncStorage.getItem(ACTIVE_PLATFORM_KEY)
            .then(saved => { if (saved) setPreferred(saved); })
            .catch(() => { });
    }, []);
    const setActive = useCallback((platform) => {
        setPreferred(platform);
        AsyncStorage.setItem(ACTIVE_PLATFORM_KEY, platform).catch(() => { });
    }, []);
    // a escolhida, se ainda estiver conectada; senão a primeira conectada
    const active = connected.includes(preferred) ? preferred : (connected[0] ?? "steam");

    // ---------- jogos no formato comum ----------
    const steamGames = useMemo(() => steam.rows.map(PLATFORMS.steam.toLibraryGame), [steam.rows]);

    const { hideHacks, hideSubsets } = settings;
    const raGames = useMemo(() => {
        const all = ra.rows.map(PLATFORMS.ra.toLibraryGame);
        return all.filter(g => !(hideHacks && g.flags.hack) && !(hideSubsets && g.flags.subset));
    }, [ra.rows, hideHacks, hideSubsets]);

    // ---------- ações pela plataforma do jogo ----------
    // Os callbacks dependem só das funções (estáveis) de cada plataforma,
    // para o GameCard (memo) não re-renderizar.
    const { refreshGame: steamRefresh, reloadGame: steamReload } = steam;
    const { refreshGame: raRefresh, reloadGame: raReload } = ra;
    const byPlatform = useMemo(() => ({
        steam: { refreshGame: steamRefresh, reloadGame: steamReload },
        ra: { refreshGame: raRefresh, reloadGame: raReload },
    }), [steamRefresh, steamReload, raRefresh, raReload]);

    // linhas cruas (com os detalhes) para o toque longo achar o ano de lançamento
    const rowsRef = useRef({ steam: [], ra: [] });
    rowsRef.current = { steam: steam.rows, ra: ra.rows };

    /**
     * Toque longo: atualiza o jogo na plataforma e, em paralelo, busca de novo
     * os tempos do HowLongToBeat (por cima do que estava salvo).
     */
    const refreshGame = useCallback((game) => {
        refreshHltb(hltbInputFor(game, rowsRef.current));
        return byPlatform[game.platform]?.refreshGame(game.id);
    }, [byPlatform]);
    const reloadGame = useCallback((game) => byPlatform[game.platform]?.reloadGame(game.id), [byPlatform]);

    // jogo mudou em outra tela (ex.: fixado pela lista de um amigo): relê só ele
    useEffect(() => onGameChanged(g => byPlatform[g.platform]?.reloadGame(g.id)), [byPlatform]);

    const isRa = active === "ra";
    return {
        platforms: connected,
        active,
        setActive,
        games: isRa ? raGames : steamGames,
        loading: isRa ? ra.loading : steam.loading,
        syncing: isRa ? ra.syncing : steam.syncing,
        // progresso numérico só na Steam (o RA sincroniza em poucas chamadas)
        progress: isRa ? null : steam.progress,
        refreshingRecent: isRa ? false : steam.refreshingRecent,
        error: isRa ? ra.error : false,
        turbo: steam.turbo,
        toggleTurbo: steam.toggleTurbo,
        reload: isRa ? ra.reload : steam.reload,
        refreshGame,
        reloadGame,
        // RA: quantos jogos na lista "Quero jogar" (a tela própria lê a lista)
        wantToPlayCount: ra.wantToPlayCount,
        reloadWantToPlay: ra.reloadWantToPlay,
    };
}
