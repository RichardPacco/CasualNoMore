import { ActivityIndicator, ScrollView } from "react-native";
import { hltbUrl } from "@/src/api/hltb";
import { raForumUrl, raGameUrl } from "@/src/api/retroachievements";
import { DetailSection, InfoRow, LinkRow } from "@/src/components/DetailRows";
import GameFiles from "@/src/components/GameFiles";
import HltbTimes, { hasHltbTimes } from "@/src/components/HltbTimes";
import useHltb from "@/src/hooks/useHltb";
import { splitRaTitle } from "@/src/platforms/ra/title";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { COLORS } from "@/src/theme/colors";
import { themedStyles } from "@/src/theme/theme";
import { openLink } from "@/src/utils/openLink";

/** Data de lançamento no nível de detalhe que o RA informa (ano, mês ou dia). */
function releaseText(details) {
    const value = details?.released;
    if (!value) return null;
    const [year, month, day] = String(value).slice(0, 10).split("-");
    switch (details.releasedGranularity) {
        case "year": return year;
        case "month": return month ? `${month}/${year}` : year;
        default: return day ? `${day}/${month}/${year}` : year;
    }
}

/**
 * Aba Detalhes de um jogo do RetroAchievements, em seções com linhas (padrão
 * das listas): links primeiro (página no RA, fórum e guia quando existem,
 * HowLongToBeat), depois informações (console, lançamento, gênero,
 * jogadores, publicadora, desenvolvedora), os tempos do HowLongToBeat
 * (quando a busca acha o jogo) e os arquivos compatíveis com o set. O RA não
 * tem descrição do jogo.
 * Props: game (linha do banco, com `name`), details (de useRaGame), loading.
 */
export default function RaGameDetailsTab({ game, details, loading }) {
    const { t: tr } = useLanguage();
    // total de jogadores (a API não separa os de hardcore: os campos
    // NumDistinctPlayersCasual/Hardcore só repetem o total)
    const players = details?.players ? details.players.toLocaleString() : null;
    const releaseYear = Number(String(details?.released ?? "").slice(0, 4)) || null;
    // hack de fã ("~Hack~ ..."): só vale um hack no HowLongToBeat
    const hack = splitRaTitle(game.name || "").tags.includes("Hack");
    const hltb = useHltb({ platform: "ra", gameId: game.gameId, name: game.name, year: releaseYear, hack, ready: !loading });

    return (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>

            <DetailSection title={tr("gameLinks")}>
                <LinkRow icon="trophy-outline" label={tr("viewOnRa")} onPress={() => openLink(raGameUrl(game.gameId))} />
                {details?.forumTopicId && (
                    <LinkRow icon="chatbubbles-outline" label={tr("forum")} onPress={() => openLink(raForumUrl(details.forumTopicId))} />
                )}
                {details?.guideUrl && (
                    <LinkRow icon="book-outline" label={tr("guide")} onPress={() => openLink(details.guideUrl)} />
                )}
                {/* HowLongToBeat: só quando a busca terminou sem tempos (assim o
                    link não aparece e some quando os tempos chegam) */}
                {!hltb.loading && !hasHltbTimes(hltb.row) && (
                    <LinkRow icon="time-outline" label={tr("viewOnHltb")} onPress={() => openLink(hltbUrl(hltb.row?.hltbId, game.name))} />
                )}
            </DetailSection>

            <HltbTimes row={hltb.row} />

            <DetailSection title={tr("gameInfo")}>
                {loading && !details ? (
                    <ActivityIndicator size="small" color={COLORS.accent} style={{ marginVertical: 16 }} />
                ) : (
                    <>
                        <InfoRow label={tr("console")} value={details?.consoleName ?? game.consoleName} />
                        <InfoRow label={tr("release")} value={releaseText(details)} />
                        <InfoRow label={tr("genre")} value={details?.genre} />
                        <InfoRow label={tr("players")} value={players} />
                        <InfoRow label={tr("publisher")} value={details?.publisher} />
                        <InfoRow label={tr("developer")} value={details?.developer} />
                    </>
                )}
            </DetailSection>

            <GameFiles files={details?.hashes} />
        </ScrollView>
    );
}

const styles = themedStyles(() => ({
    scroll: { flex: 1, backgroundColor: COLORS.bg },
    // espaço no fim para o conteúdo não ficar atrás da tab bar flutuante
    content: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 110, gap: 24 },
}));
