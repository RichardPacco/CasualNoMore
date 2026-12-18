import { FlashList } from "@shopify/flash-list";
import { memo, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, Text, View } from "react-native";
import { getUserCompletionProgress, raMedia, raUserPic, raUserUrl } from "@/src/api/retroachievements";
import AwardMedal from "@/src/components/AwardMedal";
import FriendHeader from "@/src/components/FriendHeader";
import { GameSearchField } from "@/src/components/ListControls";
import UnderlineTabs from "@/src/components/UnderlineTabs";
import { AppText, ProgressBar } from "@/src/components/ui";
import Pressable from "@/src/components/ui/Pressable";
import { AuthContext } from "@/src/context/AuthContext";
import { useSettings } from "@/src/context/SettingsContext";
import { ensureRaGameRow, getAllRaGames, getRaFriend, saveRaFriendGames } from "@/src/database/raDb";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { raTitleFlags } from "@/src/platforms/ra/adapter";
import { COLORS, FONTS } from "@/src/theme/colors";
import { themedStyles } from "@/src/theme/theme";
import { openLink } from "@/src/utils/openLink";
import { parseRaDate } from "@/src/utils/raDate";

// Consoles que não são jogos (Hubs, Events), como na biblioteca
const NON_GAME_CONSOLES = new Set([100, 101]);

/** Progresso em hardcore (só hardcore conta, decisão D2) e medalha de um item da biblioteca do RA. */
function progressOf(unlocked, total, kind) {
    const pct = total > 0 ? (Math.min(unlocked, total) / total) * 100 : 0;
    const award = kind === "mastered" ? "mastered" : kind === "beaten-hardcore" ? "beaten" : null;
    return { pct, award };
}

/**
 * Uma barra de progresso com rótulo (você / o amigo) e a medalha, se houver.
 * `softcore`: texto em cinza embaixo quando há desbloqueios só em softcore
 * (o % é só hardcore, então um jogo jogado em softcore aparece como 0%).
 */
function ProgressLine({ label, pct, award, softcore }) {
    return (
        <View style={{ gap: 2 }}>
            <View style={styles.progressRow}>
                <Text style={styles.progressLabel} numberOfLines={1}>{label}</Text>
                <ProgressBar value={pct} height={4} style={{ flex: 1 }} />
                <Text style={styles.progressPct}>{Math.round(pct)}%</Text>
                <View style={styles.medalSlot}>{award && <AwardMedal award={award} size={16} />}</View>
            </View>
            {softcore ? <Text style={styles.softcore}>{softcore}</Text> : null}
        </View>
    );
}

/**
 * "15/40 em softcore" quando a pessoa tem mais desbloqueios no total (casual +
 * hardcore) do que em hardcore; null se não tiver nada só em softcore.
 */
function softcoreText(awarded, awardedHardcore, total, tr) {
    const all = Number(awarded) || 0;
    if (!(Number(total) > 0) || all <= (Number(awardedHardcore) || 0)) return null;
    return tr("softcoreProgress", { n: Math.min(all, total), total });
}

/** Linha de um jogo do amigo: ícone, nome, console e o progresso dos dois. Tocar chama `onPress(item)`. */
const GameRow = memo(function GameRow({ item, mine, friendName, onPress }) {
    const { t: tr } = useLanguage();
    const friend = progressOf(item.NumAwardedHardcore, item.MaxPossible, item.HighestAwardKind);
    const me = mine ? progressOf(mine.numAwardedHardcore, mine.maxPossible, mine.highestAwardKind) : null;

    return (
        <Pressable
            onPress={() => onPress(item)}
            accessibilityRole="button"
            accessibilityLabel={`${item.Title}, ${item.ConsoleName}`}
            style={({ pressed }) => [styles.row, { opacity: pressed ? 0.75 : 1 }]}
        >
            <Image source={{ uri: raMedia(item.ImageIcon) }} style={styles.icon} />
            <View style={styles.rowBody}>
                <Text style={styles.name} numberOfLines={1}>{item.Title}</Text>
                <Text style={styles.console} numberOfLines={1}>{item.ConsoleName}</Text>
                {Number(item.MaxPossible) > 0 && (
                    <>
                        <ProgressLine
                            label={friendName}
                            pct={friend.pct}
                            award={friend.award}
                            softcore={softcoreText(item.NumAwarded, item.NumAwardedHardcore, Number(item.MaxPossible), tr)}
                        />
                        {me && (
                            <ProgressLine
                                label={tr("you")}
                                pct={me.pct}
                                award={me.award}
                                softcore={softcoreText(mine.numAwarded, mine.numAwardedHardcore, mine.maxPossible, tr)}
                            />
                        )}
                    </>
                )}
            </View>
        </Pressable>
    );
});

/**
 * Jogos de um amigo do RetroAchievements: topo com avatar e pontos, abas
 * sublinhadas "Em comum | Todos do amigo", busca e a lista com o progresso
 * hardcore dos dois (e as medalhas). Os jogos do amigo ficam salvos no banco:
 * aparecem na hora e são atualizados ao abrir.
 * Recebe pela rota `friendUlid` e `friendUser` (nome, para mostrar na hora).
 */
export default function RaCommonGames({ route, navigation }) {
    const { friendUlid, friendUser } = route.params;
    const { accounts } = useContext(AuthContext);
    const { settings } = useSettings();
    const { t: tr } = useLanguage();
    const myUlid = accounts.ra?.ulid;

    const [mode, setMode] = useState("common");
    const [query, setQuery] = useState("");
    const [friend, setFriend] = useState(null);
    const [games, setGames] = useState(null);
    const [error, setError] = useState(false);
    // minha biblioteca do RA: gameId -> linha do banco
    const [mine, setMine] = useState(() => new Map());

    useEffect(() => {
        if (!myUlid) return;
        let cancelled = false;
        (async () => {
            // 1️⃣ banco: minha biblioteca e o que já foi salvo do amigo
            const [myRows, saved] = await Promise.all([getAllRaGames(myUlid), getRaFriend(myUlid, friendUlid)]);
            if (cancelled) return;
            setMine(new Map(myRows.map(r => [r.gameId, r])));
            setFriend(saved);
            if (saved?.games) setGames(saved.games);

            // 2️⃣ biblioteca do amigo no RA
            try {
                const { results } = await getUserCompletionProgress(friendUlid);
                if (cancelled) return;
                const list = results.filter(r => !NON_GAME_CONSOLES.has(Number(r.ConsoleID)));
                setGames(list);
                setError(false);
                saveRaFriendGames(myUlid, friendUlid, list);
            } catch (err) {
                console.warn("[RaCommonGames] falhou", err?.message);
                if (!cancelled) setError(true);
            }
        })();
        return () => { cancelled = true; };
    }, [myUlid, friendUlid]);

    // hacks/subsets escondidos como na biblioteca
    const visible = useMemo(() => (games || []).filter(g => {
        const flags = raTitleFlags(g.Title);
        return !(settings.hideHacks && flags.hack) && !(settings.hideSubsets && flags.subset);
    }), [games, settings.hideHacks, settings.hideSubsets]);

    const common = useMemo(() => visible.filter(g => mine.has(Number(g.GameID))), [visible, mine]);

    const shown = useMemo(() => {
        const q = query.trim().toLowerCase();
        return (mode === "all" ? visible : common)
            .filter(g => !q || (g.Title || "").toLowerCase().includes(q))
            // o que o amigo jogou mais recentemente primeiro
            .sort((a, b) => (parseRaDate(b.MostRecentAwardedDate) ?? 0) - (parseRaDate(a.MostRecentAwardedDate) ?? 0));
    }, [mode, visible, common, query]);

    const name = friend?.user || friendUser || tr("friendFallback");

    /**
     * Abre a tela do jogo. Um jogo que você nunca jogou ganha uma linha
     * temporária no banco (como em "Quero jogar"), para a tela conseguir abri-lo.
     */
    const openGame = useCallback(async (item) => {
        const id = Number(item.GameID);
        const inLibrary = mine.has(id);
        if (!inLibrary && myUlid) {
            await ensureRaGameRow(myUlid, {
                gameId: id,
                title: item.Title,
                consoleId: Number(item.ConsoleID),
                consoleName: item.ConsoleName,
                imageIcon: item.ImageIcon,
                maxPossible: Number(item.MaxPossible) || 0,
            });
        }
        navigation.navigate("GameScreen", { platform: "ra", id, notInLibrary: !inLibrary });
    }, [mine, myUlid, navigation]);
    const pointsText = friend?.points ? tr("points", { n: Number(friend.points).toLocaleString() }) : null;
    const subtitle = [tr("raGamesCount", { count: visible.length }), pointsText].filter(Boolean).join(" · ");

    return (
        <View style={styles.screen}>
            <View style={styles.header}>
                {/* avatar e nome abrem o perfil da pessoa no RetroAchievements */}
                <FriendHeader
                    name={name}
                    subtitle={games ? subtitle : null}
                    avatarUri={raUserPic(name)}
                    onBack={() => navigation.goBack()}
                    onOpenProfile={() => openLink(raUserUrl(name))}
                    profileLabel={tr("viewOnRa")}
                />
                <UnderlineTabs
                    stretch
                    tabs={[
                        { key: "common", label: tr("friendTabCommon"), count: common.length },
                        { key: "all", label: tr("friendTabAll"), count: visible.length },
                    ]}
                    value={mode}
                    onChange={setMode}
                />
                <GameSearchField value={query} onChange={setQuery} />
            </View>

            {!games && !error ? (
                <ActivityIndicator size="large" color={COLORS.accent} style={{ marginTop: 40 }} />
            ) : (
                <FlashList
                    key={mode}
                    data={shown}
                    keyExtractor={(item) => String(item.GameID)}
                    contentContainerStyle={styles.listContent}
                    keyboardShouldPersistTaps="handled"
                    extraData={mine}
                    renderItem={({ item }) => (
                        <GameRow item={item} mine={mine.get(Number(item.GameID))} friendName={name} onPress={openGame} />
                    )}
                    ListEmptyComponent={
                        <View style={styles.empty}>
                            <AppText variant="muted" style={{ fontSize: 15, textAlign: "center" }}>
                                {error && !games ? tr("raConnectionError") : mode === "all" ? tr("noGames") : tr("noCommonGames")}
                            </AppText>
                        </View>
                    }
                />
            )}
        </View>
    );
}

const styles = themedStyles(() => ({
    screen: { flex: 1, backgroundColor: COLORS.bg },
    header: { paddingHorizontal: 20, paddingTop: 12, gap: 8 },
    // espaço no fim para a lista não ficar atrás da tab bar flutuante
    listContent: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 110 },
    // linha com divisória, como a biblioteca (sem cartão)
    row: {
        paddingVertical: 12,
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 12,
        borderBottomWidth: 1,
        borderBottomColor: COLORS.borderSubtle,
    },
    icon: { width: 48, height: 48, borderRadius: 10, backgroundColor: COLORS.surface2 },
    rowBody: { flex: 1, minWidth: 0, gap: 4 },
    name: { fontFamily: FONTS.bodySemibold, fontSize: 15, lineHeight: 20, color: COLORS.text },
    console: { fontFamily: FONTS.body, fontSize: 13, color: COLORS.textMuted },
    progressRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    progressLabel: { width: 64, fontFamily: FONTS.bodyMedium, fontSize: 11, color: COLORS.textSoft },
    progressPct: { width: 34, textAlign: "right", fontFamily: FONTS.bodySemibold, fontSize: 11, color: COLORS.textSoft },
    // desbloqueios só em softcore: alinhado com a barra, em cinza
    softcore: { marginLeft: 72, fontFamily: FONTS.body, fontSize: 11, color: COLORS.textMuted },
    medalSlot: { width: 16, alignItems: "center" },
    empty: { paddingVertical: 48, alignItems: "center" },
}));
