import { hltbUrl } from "@/src/api/hltb";
import { getGameStoreDetails } from "@/src/api/steam";
import { DetailSection, InfoRow, LinkRow } from "@/src/components/DetailRows";
import HltbTimes, { hasHltbTimes } from "@/src/components/HltbTimes";
import { AuthContext } from "@/src/context/AuthContext";
import useHltb from "@/src/hooks/useHltb";
import { getGame, parseJson, updateGameDetails } from "@/src/database/db";
import { getLanguageStore } from "@/src/i18n/langStore";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { COLORS, FONTS } from "@/src/theme/colors";
import { themedStyles } from "@/src/theme/theme";
import { openLink } from "@/src/utils/openLink";
import { memo, useContext, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import RenderHTML, { defaultSystemFonts } from 'react-native-render-html';

// Fontes do app liberadas para o HTML da descrição da loja
const HTML_FONTS = [...defaultSystemFonts, FONTS.body, FONTS.bodySemibold];
const HTML_IGNORED_TAGS = ["video", "iframe", "source", "picture", "object", "embed", "noscript", "style", "script", "track"];

/**
 * Aba Detalhes do jogo da Steam, em seções com linhas (padrão das listas):
 * links primeiro (loja, guias, discussões, HowLongToBeat), depois
 * informações (gênero, lançamento, Metacritic), os tempos do HowLongToBeat
 * (quando a busca acha o jogo) e a descrição da loja com "Ler mais".
 */
export default function GameDetailsTab({ game }) {
    const { steamId } = useContext(AuthContext);
    const { t: tr, language } = useLanguage();
    const cachedDetails = parseJson(game?.details);
    const [gameDetail, setGameDetail] = useState(cachedDetails);
    const [showFull, setShowFull] = useState(false);
    // detalhes da loja resolvidos (com ou sem sucesso): a busca no HowLongToBeat espera o ano
    const [detailsDone, setDetailsDone] = useState(!!cachedDetails);
    const { width } = useWindowDimensions();
    // tempos do HowLongToBeat; jogo fora da sua biblioteca não é gravado
    const releaseYear = Number(gameDetail?.release_date?.date?.match(/\d{4}/)?.[0]) || null;
    const hltb = useHltb({ platform: "steam", gameId: game?.appid, name: game?.name, year: releaseYear, save: !game?.notOwned, ready: detailsDone });

    useEffect(() => {
        if (!game) return;

        let cancelled = false;
        const currentLang = getLanguageStore();
        const details = parseJson(game?.details);
        // Os detalhes têm o próprio idioma (detailsLang), separado do lang da
        // linha, que vale para schema/conquistas.
        const staleGameDetails = details && game.detailsLang !== currentLang;

        /**
         * Carrega os detalhes da loja: do objeto do jogo, do cache do banco
         * ou da API da Steam, persistindo o resultado após a busca.
         */
        const loadDetails = async () => {
            // 1️⃣ Detalhes já no objeto do jogo
            if (details && !staleGameDetails) {
                setGameDetail(details);
                return;
            }

            // 2️⃣ Detalhes cacheados no banco
            let cached = null;
            if (steamId) {
                cached = await getGame(steamId, game.appid);
                if (cancelled) return;
            }
            if (cached?.details && cached.detailsLang === currentLang) {
                setGameDetail(cached.details);
                return;
            }

            // 3️⃣ Busca na loja e persiste
            try {
                const details = await getGameStoreDetails(game.appid);
                if (cancelled) return;
                setGameDetail(details);
                // jogo que você não tem: só mostra (não há linha no banco)
                if (details && steamId && !game.notOwned) {
                    // Atualiza só os detalhes. Não usa a cópia do jogo da rota (pode estar
                    // desatualizada) nem muda a coluna lang, que vale para schema/conquistas.
                    await updateGameDetails(steamId, game.appid, details, currentLang);
                }
            } catch (err) {
                console.warn(`No Details for ${game.name}`, err);
            }
        };

        loadDetails().finally(() => { if (!cancelled) setDetailsDone(true); });
        return () => {
            cancelled = true;
        };
    }, [game, steamId, language]);

    const appid = game.appid;
    const genre = gameDetail?.genres?.slice(0, 2).map(g => g.description).join(", ");
    const releaseDate = gameDetail?.release_date?.date;
    const metacritic = gameDetail?.metacritic?.score;
    const description = showFull ? gameDetail?.detailed_description : gameDetail?.short_description;

    return (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>

            <DetailSection title={tr("gameLinks")}>
                <LinkRow icon="storefront-outline" label={tr("viewInSteamStore")} onPress={() => openLink(`https://store.steampowered.com/app/${appid}`)} />
                <LinkRow icon="book-outline" label={tr("communityGuides")} onPress={() => openLink(`https://steamcommunity.com/app/${appid}/guides/`)} />
                <LinkRow icon="chatbubbles-outline" label={tr("steamDiscussions")} onPress={() => openLink(`https://steamcommunity.com/app/${appid}/discussions/`)} />
                {/* HowLongToBeat: só quando a busca terminou sem tempos (assim o
                    link não aparece e some quando os tempos chegam) */}
                {!hltb.loading && !hasHltbTimes(hltb.row) && (
                    <LinkRow icon="time-outline" label={tr("viewOnHltb")} onPress={() => openLink(hltbUrl(hltb.row?.hltbId, game.name))} />
                )}
            </DetailSection>

            <HltbTimes row={hltb.row} />

            <DetailSection title={tr("gameInfo")}>
                <InfoRow label={tr("genre")} value={genre} />
                <InfoRow label={tr("release")} value={releaseDate} />
                <InfoRow label="Metacritic" value={metacritic != null ? String(metacritic) : null} />
            </DetailSection>

            {(gameDetail?.short_description || gameDetail?.detailed_description) && (
                <DetailSection title={tr("aboutGame")}>
                    <View style={styles.about}>
                        <StoreDescription html={description || gameDetail.short_description || ""} width={width - 40} />
                        {gameDetail.detailed_description && (
                            <Pressable
                                onPress={() => setShowFull(v => !v)}
                                accessibilityRole="button"
                                style={styles.readMore}
                            >
                                <Text style={styles.readMoreText}>{showFull ? tr("readLess") : tr("readMore")}</Text>
                            </Pressable>
                        )}
                    </View>
                </DetailSection>
            )}
        </ScrollView>
    );
}

/**
 * Descrição da loja em HTML. Separada e memorizada: a aba redesenha várias
 * vezes enquanto carrega (detalhes, HowLongToBeat), e o RenderHTML reclama
 * (e refaz a árvore inteira) se as props mudam a cada redesenho.
 */
const StoreDescription = memo(function StoreDescription({ html, width }) {
    const source = useMemo(() => ({ html }), [html]);
    const tagsStyles = useMemo(() => ({
        a: { color: COLORS.accent },
        strong: { fontFamily: FONTS.bodySemibold },
    }), []);
    return (
        <RenderHTML
            contentWidth={width}
            source={source}
            systemFonts={HTML_FONTS}
            baseStyle={styles.html}
            tagsStyles={tagsStyles}
            ignoredDomTags={HTML_IGNORED_TAGS}
        />
    );
});

const styles = themedStyles(() => ({
    scroll: { flex: 1, backgroundColor: COLORS.bg },
    // espaço no fim para o conteúdo não ficar atrás da tab bar flutuante
    content: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 110, gap: 24 },
    about: { paddingTop: 8 },
    html: { fontFamily: FONTS.body, fontSize: 15, lineHeight: 23, color: COLORS.textSoft },
    readMore: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center" },
    readMoreText: { fontFamily: FONTS.bodySemibold, fontSize: 14, color: COLORS.accent },
}));
