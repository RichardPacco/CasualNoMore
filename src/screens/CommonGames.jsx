import { FlashList } from "@shopify/flash-list";
import { memo, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, Text, View } from "react-native";
import { getStoreAssets } from "@/src/api/steam";
import FriendHeader from "@/src/components/FriendHeader";
import { GameSearchField } from "@/src/components/ListControls";
import UnderlineTabs from "@/src/components/UnderlineTabs";
import { AppText, ProgressBar } from "@/src/components/ui";
import Pressable from "@/src/components/ui/Pressable";
import { AuthContext } from "@/src/context/AuthContext";
import { getGamesProgress, loadFriend } from "@/src/database/db";
import { useImageCdnFallback } from "@/src/hooks/useImageCdnFallback";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { COLORS, FONTS } from "@/src/theme/colors";
import { themedStyles } from "@/src/theme/theme";
import { openLink } from "@/src/utils/openLink";
import { capsuleUri, imageCandidates } from "@/src/utils/cdn";
import { personaStatus } from "@/src/utils/personaStatus";

const placeholderImage = require("../../assets/images/placeholder_gamelist.jpg");

/**
 * Linha de um jogo do amigo (com divisória, como a biblioteca): cápsula, nome
 * e, se você também tem o jogo com conquistas, o seu progresso à direita. `capsuleUrl` = URL da loja (com
 * hash, funciona para jogos novos), quando já buscada; senão CDNs antigos.
 * Tocar chama `onPress(item)`.
 */
function GameRowComponent({ item, capsuleUrl, mine, onPress }) {
    const { t: tr } = useLanguage();
    const candidates = imageCandidates(capsuleUrl, fb => capsuleUri(item.appid, fb));
    const { stage, onError } = useImageCdnFallback(
        `${item.appid}|${capsuleUrl ?? ""}`,
        candidates.length
    );
    const pct = mine && mine.total > 0 ? (mine.unlocked / mine.total) * 100 : null;

    const complete = pct === 100;

    return (
        <Pressable
            onPress={() => onPress(item)}
            accessibilityRole="button"
            accessibilityLabel={item.name}
            style={({ pressed }) => [styles.row, { opacity: pressed ? 0.75 : 1 }]}
        >
            <Image
                source={stage >= candidates.length ? placeholderImage : { uri: candidates[stage] }}
                onError={onError}
                style={styles.capsule}
                resizeMode="cover"
            />
            <View style={styles.rowBody}>
                <Text style={styles.name} numberOfLines={2}>{item.name}</Text>
                {pct != null && <ProgressBar value={pct} height={3} />}
            </View>
            {/* seu progresso à direita, como o % da biblioteca */}
            {pct != null && (
                <View style={styles.progress} accessible accessibilityLabel={tr("youProgress", { percent: `${Math.floor(pct)}%` })}>
                    <Text style={[styles.percent, complete && { color: COLORS.gold }]}>{Math.floor(pct)}%</Text>
                    <Text style={styles.you}>{`${mine.unlocked}/${mine.total} · ${tr("you").toLowerCase()}`}</Text>
                </View>
            )}
        </Pressable>
    );
}

const GameRow = memo(GameRowComponent);

/**
 * Jogos de um amigo: topo com avatar e status, abas sublinhadas
 * "Em comum | Todos do amigo", busca e a lista com o seu progresso
 * nos jogos que vocês dois têm.
 *
 * Recebe só o `friendId` (SteamID do amigo) pela rota e lê o amigo do banco,
 * onde a lista de amigos já o salvou.
 */
export default function CommonGames({ route, navigation }) {
    const { friendId } = route.params;
    const { steamId } = useContext(AuthContext);
    const [friend, setFriend] = useState(null);
    const [loadingFriend, setLoadingFriend] = useState(true);
    useEffect(() => {
        if (!steamId || !friendId) return;
        let cancelled = false;
        loadFriend(steamId, friendId).then(row => {
            if (cancelled) return;
            setFriend(row);
            setLoadingFriend(false);
        });
        return () => { cancelled = true; };
    }, [steamId, friendId]);
    const { t: tr } = useLanguage();
    const [mode, setMode] = useState(route.params?.mode === "all" ? "all" : "common");
    const [searchQuery, setSearchQuery] = useState("");

    const commonGames = useMemo(() => friend?.commonGames || [], [friend]);
    const allGames = useMemo(() => friend?.games?.games || [], [friend]);
    const games = mode === "all" ? allGames : commonGames;
    // jogos que você também tem (estão na sua biblioteca)
    const ownedIds = useMemo(() => new Set(commonGames.map(g => g.appid)), [commonGames]);

    /**
     * Abre a tela do jogo. Um jogo que você não tem abre só com os dados gerais
     * (conquistas bloqueadas com a raridade, detalhes da loja); o nome vai pela rota.
     */
    const openGame = useCallback((item) => {
        const owned = ownedIds.has(item.appid);
        navigation.navigate("GameScreen", owned
            ? { platform: "steam", id: item.appid }
            : { platform: "steam", id: item.appid, notInLibrary: true, name: item.name });
    }, [ownedIds, navigation]);

    const friendName = friend?.profile?.personaname || tr("friendFallback");
    const status = personaStatus(friend?.profile?.personastate, tr);
    const gameCount = friend?.games?.game_count ?? allGames.length;

    // Seu progresso por jogo (appid -> { unlocked, total }), lido do banco
    const [myProgress, setMyProgress] = useState(() => new Map());
    useEffect(() => {
        if (!steamId) return;
        let cancelled = false;
        getGamesProgress(steamId).then(map => { if (!cancelled) setMyProgress(map); });
        return () => { cancelled = true; };
    }, [steamId]);

    // URLs das imagens da loja dos jogos exibidos (appid -> { capsuleUrl }).
    // Esses jogos não estão no banco do usuário, então busca ao trocar de lista;
    // o que já foi buscado fica guardado.
    const [assets, setAssets] = useState(() => new Map());
    useEffect(() => {
        let cancelled = false;
        const missing = games.map(g => g.appid).filter(id => !assets.has(id));
        if (missing.length === 0) return;
        getStoreAssets(missing).then(map => {
            if (!cancelled && map.size > 0) setAssets(prev => new Map([...prev, ...map]));
        });
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- assets só serve para pular o que já foi buscado
    }, [games]);

    const filteredGames = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return games
            .filter(g => (g.name || "").toLowerCase().includes(q))
            .sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    }, [games, searchQuery]);

    return (
        <View style={styles.screen}>
            <View style={styles.header}>
                {/* avatar e nome abrem o perfil da pessoa na Steam */}
                <FriendHeader
                    name={friendName}
                    subtitle={tr("friendGamesStatus", { count: gameCount, status: status.text })}
                    avatarUri={friend?.profile?.avatarfull}
                    statusColor={friend ? status.color : null}
                    onBack={() => navigation.goBack()}
                    onOpenProfile={friend?.profile?.profileurl ? () => openLink(friend.profile.profileurl) : null}
                    profileLabel={tr("viewSteamProfile")}
                />
                <UnderlineTabs
                    stretch
                    tabs={[
                        { key: "common", label: tr("friendTabCommon"), count: commonGames.length },
                        { key: "all", label: tr("friendTabAll"), count: gameCount },
                    ]}
                    value={mode}
                    onChange={setMode}
                />
                <GameSearchField value={searchQuery} onChange={setSearchQuery} />
            </View>

            {loadingFriend ? (
                <ActivityIndicator size="large" color={COLORS.accent} style={{ marginTop: 40 }} />
            ) : (
            <FlashList
                key={mode}
                data={filteredGames}
                keyExtractor={(item) => item.appid.toString()}
                maintainVisibleContentPosition={{ disabled: true }}
                contentContainerStyle={styles.listContent}
                keyboardShouldPersistTaps="handled"
                extraData={{ assets, myProgress }}
                renderItem={({ item }) => (
                    <GameRow
                        item={item}
                        capsuleUrl={assets.get(item.appid)?.capsuleUrl}
                        mine={myProgress.get(item.appid)}
                        onPress={openGame}
                    />
                )}
                ListEmptyComponent={
                    <View style={styles.empty}>
                        <AppText variant="muted" style={{ fontSize: 15, textAlign: "center" }}>
                            {mode === "all" ? tr("noGames") : tr("noCommonGames")}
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
        minHeight: 70,
        paddingVertical: 10,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        borderBottomWidth: 1,
        borderBottomColor: COLORS.borderSubtle,
    },
    // cápsula na proporção da imagem da Steam, como na biblioteca
    capsule: { width: 104, aspectRatio: 231 / 87, borderRadius: 8, backgroundColor: COLORS.surface2 },
    rowBody: { flex: 1, minWidth: 0, gap: 6 },
    name: { fontFamily: FONTS.bodySemibold, fontSize: 15, lineHeight: 20, color: COLORS.text },
    progress: { alignItems: "flex-end", gap: 2 },
    percent: { fontFamily: FONTS.bodySemibold, fontSize: 15, color: COLORS.accent },
    you: { fontFamily: FONTS.body, fontSize: 12, color: COLORS.textMuted },
    empty: { paddingVertical: 48, alignItems: "center" },
}));
