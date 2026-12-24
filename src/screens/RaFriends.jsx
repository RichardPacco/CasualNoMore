import { Ionicons } from "@expo/vector-icons";
import { FlashList } from "@shopify/flash-list";
import { memo, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, Text, View } from "react-native";
import { getUsersFollowingMe, getUsersIFollow, raUserPic } from "@/src/api/retroachievements";
import PullToRefresh from "@/src/components/PullToRefresh";
import { GameSearchField, SortLine } from "@/src/components/ListControls";
import RadioSheet from "@/src/components/RadioSheet";
import UnderlineTabs from "@/src/components/UnderlineTabs";
import { AppText, Button } from "@/src/components/ui";
import Pressable from "@/src/components/ui/Pressable";
import { AuthContext } from "@/src/context/AuthContext";
import { getRaFriends, pruneRaFeed, saveRaFriends } from "@/src/database/raDb";
import useFeedPeopleFilter from "@/src/hooks/useFeedPeopleFilter";
import useStaleGuard from "@/src/hooks/useStaleGuard";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { COLORS, FONTS } from "@/src/theme/colors";
import { themedStyles } from "@/src/theme/theme";
import RaFeed from "@/src/screens/RaFeed";
import { FRIEND_SORT_LABELS, RA_FRIEND_SORTS, sortRaFriends } from "@/src/utils/friendSort";

/**
 * Junta "seguindo" e "seguidores" numa lista só, por ULID, marcando a
 * relação: following (eu sigo), follower (me segue) ou mutual (os dois).
 */
function mergeRelations(following, followers) {
    const byId = new Map();
    for (const u of following) {
        byId.set(u.ULID, { ulid: u.ULID, user: u.User, points: Number(u.Points) || 0, softcore: Number(u.PointsSoftcore) || 0, following: true, follower: !!u.IsFollowingMe });
    }
    for (const u of followers) {
        const prev = byId.get(u.ULID);
        if (prev) prev.follower = true;
        else byId.set(u.ULID, { ulid: u.ULID, user: u.User, points: Number(u.Points) || 0, softcore: Number(u.PointsSoftcore) || 0, following: !!u.AmIFollowing, follower: true });
    }
    return [...byId.values()].sort((a, b) => b.points - a.points);
}

/**
 * Linha de um usuário do RA: avatar, nome, pontos hardcore (e os de softcore
 * ao lado, em cinza, quando houver) e selo "Mútuo".
 */
const RaFriendRow = memo(function RaFriendRow({ friend, onPress }) {
    const { t: tr } = useLanguage();
    const mutual = friend.following && friend.follower;
    return (
        <Pressable
            onPress={() => onPress(friend)}
            accessibilityRole="button"
            accessibilityLabel={[
                friend.user,
                tr("points", { n: friend.points }),
                friend.softcore > 0 ? tr("softcorePoints", { n: friend.softcore }) : null,
                mutual ? tr("mutual") : null,
            ].filter(Boolean).join(", ")}
            style={({ pressed }) => [styles.row, { opacity: pressed ? 0.85 : 1 }]}
        >
            <Image source={{ uri: raUserPic(friend.user) }} style={styles.avatar} />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text style={styles.name} numberOfLines={1}>{friend.user}</Text>
                <Text style={styles.points} numberOfLines={1}>
                    {tr("points", { n: friend.points.toLocaleString() })}
                    {friend.softcore > 0 && (
                        <Text style={styles.softcore}>{` · ${tr("softcorePoints", { n: friend.softcore.toLocaleString() })}`}</Text>
                    )}
                </Text>
            </View>
            {mutual && <Text style={styles.mutual}>{tr("mutual")}</Text>}
            <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
        </Pressable>
    );
});

/**
 * Amigos do RetroAchievements: o RA não tem lista de amigos, e sim
 * "seguindo" e "seguidores" (sempre da conta dona da key). Abas sublinhadas
 * para escolher entre os dois, busca por nome e "Mútuo" à direita.
 * A lista salva no banco aparece na hora e é atualizada em seguida.
 * Tocar abre os jogos do amigo (RaCommonGames).
 * O topo (plataforma) fica em Friends. Props: navigation.
 */
export default function RaFriends({ navigation }) {
    const { t: tr } = useLanguage();
    const { accounts } = useContext(AuthContext);
    const ulid = accounts.ra?.ulid;
    const [list, setList] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState(false);
    const [relation, setRelation] = useState("following");
    const [query, setQuery] = useState("");
    const [sort, setSort] = useState(RA_FRIEND_SORTS[0]);
    const [sortVisible, setSortVisible] = useState(false);
    const startRequest = useStaleGuard(ulid);

    /** Busca as duas listas no RA e grava no banco. Devolve a lista nova (null se falhou ou a conta mudou). */
    const load = useCallback(async () => {
        const isStale = startRequest();
        try {
            const [following, followers] = await Promise.all([getUsersIFollow(), getUsersFollowingMe()]);
            if (isStale()) return null;
            const merged = mergeRelations(following.results, followers.results);
            setList(merged);
            setError(false);
            if (ulid) {
                await saveRaFriends(ulid, merged);
                // quem a conta não segue mais sai do mural (conquistas, período e filtro)
                await pruneRaFeed(ulid, merged.filter(f => f.following).map(f => f.ulid));
            }
            return merged;
        } catch (err) {
            console.warn("[RaFriends] falhou", err?.message);
            if (!isStale()) setError(true);
            return null;
        } finally {
            if (!isStale()) setLoading(false);
        }
    }, [ulid, startRequest]);

    // Primeiro o banco (aparece na hora), depois a API
    useEffect(() => {
        let cancelled = false;
        (async () => {
            if (ulid) {
                const cached = await getRaFriends(ulid);
                if (cancelled) return;
                if (cached.length > 0) {
                    setList(cached);
                    setLoading(false);
                }
            }
            if (!cancelled) load();
        })();
        return () => { cancelled = true; };
    }, [ulid, load]);

    const onRefresh = useCallback(async () => {
        setRefreshing(true);
        try { await load(); } finally { setRefreshing(false); }
    }, [load]);

    // Mural: quem a conta segue e o filtro de pessoas (o painel fica aqui, na raiz, para cobrir a tela toda)
    const followingList = useMemo(() => list.filter(f => f.following), [list]);
    const feedFilter = useFeedPeopleFilter({ ulid, following: followingList, friendsReady: !loading, tr });

    const counts = useMemo(() => ({
        following: list.filter(f => f.following).length,
        followers: list.filter(f => f.follower).length,
    }), [list]);

    const shown = useMemo(() => {
        const q = query.trim().toLowerCase();
        const found = list
            .filter(f => relation === "following" ? f.following : f.follower)
            .filter(f => !q || f.user.toLowerCase().includes(q));
        return sortRaFriends(found, sort);
    }, [list, relation, query, sort]);
    const sortLabel = tr(FRIEND_SORT_LABELS[sort]);

    const openFriend = useCallback((friend) => {
        navigation.navigate("RaCommonGames", { friendUlid: friend.ulid, friendUser: friend.user });
    }, [navigation]);

    return (
        <View style={styles.screen}>
            <View style={styles.header}>
                <UnderlineTabs
                    stretch
                    tabs={[
                        { key: "following", label: tr("following"), count: counts.following },
                        { key: "followers", label: tr("followers"), count: counts.followers },
                        { key: "feed", label: tr("feedTab") },
                    ]}
                    value={relation}
                    onChange={setRelation}
                />
                {relation !== "feed" && (
                    <>
                        <GameSearchField value={query} onChange={setQuery} placeholder={tr("searchFriendsPlaceholder")} />
                        <SortLine
                            label={sortLabel}
                            dir={sort === "name" ? "asc" : "desc"}
                            onPress={() => setSortVisible(true)}
                            accessibilityLabel={tr("sortButton", { sort: sortLabel })}
                        />
                    </>
                )}
            </View>

            {relation === "feed" ? (
                <RaFeed
                    key={ulid}
                    following={followingList}
                    friendsReady={!loading}
                    reloadFriends={load}
                    filter={feedFilter}
                    navigation={navigation}
                />
            ) : loading ? (
                <View style={styles.center}><ActivityIndicator size="large" color={COLORS.accent} /></View>
            ) : (
                <PullToRefresh refreshing={refreshing} onRefresh={onRefresh}>
                    <FlashList
                        data={shown}
                        keyExtractor={(item) => item.ulid}
                        renderItem={({ item }) => <RaFriendRow friend={item} onPress={openFriend} />}
                        contentContainerStyle={styles.listContent}
                        keyboardShouldPersistTaps="handled"
                        ListEmptyComponent={
                            <View style={styles.empty}>
                                <AppText variant="body" style={{ textAlign: "center" }}>
                                    {error ? tr("raConnectionError") : query.trim() ? tr("friendsSearchNoResults") : tr("raNoFriends")}
                                </AppText>
                                {error && <Button label={tr("profileRetry")} onPress={onRefresh} loading={refreshing} />}
                            </View>
                        }
                    />
                </PullToRefresh>
            )}

            <RadioSheet
                visible={sortVisible}
                onClose={() => setSortVisible(false)}
                title={tr("sortTitle")}
                options={RA_FRIEND_SORTS.map(value => ({ value, label: tr(FRIEND_SORT_LABELS[value]) }))}
                selected={sort}
                onSelect={setSort}
            />

            <RadioSheet
                visible={feedFilter.sheet.visible}
                onClose={feedFilter.sheet.close}
                title={tr("feedPeopleTitle")}
                options={feedFilter.people}
                selected={feedFilter.sheet.selected}
                onSelect={feedFilter.sheet.toggle}
                multiple
                extra={
                    <View style={styles.sheetActions}>
                        <Pressable
                            onPress={feedFilter.sheet.showAll}
                            disabled={feedFilter.sheet.allShown}
                            accessibilityRole="button"
                            accessibilityState={{ disabled: feedFilter.sheet.allShown }}
                            hitSlop={8}
                        >
                            <Text style={[styles.sheetAction, feedFilter.sheet.allShown && styles.sheetActionOff]}>{tr("feedPeopleShowAll")}</Text>
                        </Pressable>
                        <Pressable
                            onPress={feedFilter.sheet.hideAll}
                            disabled={feedFilter.sheet.allHidden}
                            accessibilityRole="button"
                            accessibilityState={{ disabled: feedFilter.sheet.allHidden }}
                            hitSlop={8}
                        >
                            <Text style={[styles.sheetAction, feedFilter.sheet.allHidden && styles.sheetActionOff]}>{tr("feedPeopleHideAll")}</Text>
                        </Pressable>
                    </View>
                }
            />
        </View>
    );
}

const styles = themedStyles(() => ({
    screen: { flex: 1, backgroundColor: COLORS.bg },
    header: { paddingHorizontal: 20, paddingBottom: 4, gap: 8 },
    center: { flex: 1, alignItems: "center", justifyContent: "center" },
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
    avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: COLORS.surface2 },
    name: { fontFamily: FONTS.bodySemibold, fontSize: 15, lineHeight: 20, color: COLORS.text },
    points: { fontFamily: FONTS.body, fontSize: 13, color: COLORS.gold },
    softcore: { color: COLORS.textMuted },
    // mútuo: texto na cor de destaque, sem pílula
    mutual: { fontFamily: FONTS.bodySemibold, fontSize: 13, color: COLORS.accent },
    empty: { alignItems: "center", paddingVertical: 60, paddingHorizontal: 12, gap: 12 },
    sheetActions: { flexDirection: "row", gap: 20, paddingVertical: 8 },
    sheetAction: { fontFamily: FONTS.bodySemibold, fontSize: 14, color: COLORS.accent },
    sheetActionOff: { color: COLORS.textMuted },
}));
