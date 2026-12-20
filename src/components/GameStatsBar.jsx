import { useMemo } from "react";
import SyncCard, { SyncCardButton } from "@/src/components/SyncCard";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { fetchGameStats, stopGameStats, useGameStats } from "@/src/platforms/ra/gameStats";
import { COLORS } from "@/src/theme/colors";

/**
 * Faixa das estatísticas dos jogos (tempos de mastery e de zerar, jogadores,
 * perdíveis...) da tela "Quero jogar": quantos jogos já têm o dado salvo, o andamento da busca
 * e o botão de atualizar todos / parar, no card de carregamento padrão (SyncCard).
 * Props: gameIds (jogos da lista que têm conquistas); onlyWhenNeeded: some
 * quando está tudo salvo e nada está sendo buscado.
 */
export default function GameStatsBar({ gameIds, onlyWhenNeeded = false }) {
    const { t: tr } = useLanguage();
    const { stats, loaded, running, done, total, error } = useGameStats();
    const saved = useMemo(() => gameIds.filter(id => stats.has(id)).length, [gameIds, stats]);

    if (!loaded || gameIds.length === 0) return null;

    const complete = saved === gameIds.length;
    if (onlyWhenNeeded && complete && !running && !error) return null;
    const n = (v) => v.toLocaleString();
    const status = running ? tr("syncCount", { current: n(done), total: n(total) })
        : error ? tr(error === "key" ? "gameStatsKeyError" : "gameStatsStopped")
            : complete ? tr("gameStatsComplete", { total: n(saved) })
                : tr("gameStatsSaved", { done: n(saved), total: n(gameIds.length) });
    const action = tr(running ? "gameStatsStop" : "gameStatsRefresh");

    return (
        <SyncCard
            icon={running ? null : "time-outline"}
            title={tr("gameStats")}
            status={status}
            statusColor={!running && error ? COLORS.danger : undefined}
            progress={running ? (total > 0 ? done / total : 0) : null}
            action={(
                <SyncCardButton
                    label={action}
                    accessibilityLabel={`${action}: ${tr("gameStats")}`}
                    onPress={() => (running ? stopGameStats() : fetchGameStats(gameIds))}
                />
            )}
        />
    );
}
