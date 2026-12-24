import { Ionicons } from "@expo/vector-icons";
import { FlashList } from "@shopify/flash-list";
import { memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Image, Text, View } from "react-native";
import { getAchievementsEarnedBetween, raBadge, raMedia, raUserPic } from "@/src/api/retroachievements";
import PullToRefresh from "@/src/components/PullToRefresh";
import ScrollTopButton, { SCROLL_TOP_OFFSET } from "@/src/components/ScrollTopButton";
import { AppText, Button } from "@/src/components/ui";
import Pressable from "@/src/components/ui/Pressable";
import { AuthContext } from "@/src/context/AuthContext";
import { ensureRaGameRow, getRaFeed, getRaPlayedAwards, recordFeedFetch } from "@/src/database/raDb";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { COLORS, FONTS } from "@/src/theme/colors";
import { themedStyles } from "@/src/theme/theme";
import {
    buildFeedRows, feedDayLabel, feedExhausted, mapUnlock, planOlder, planRefresh, pointsKey, unlockKey,
} from "@/src/utils/raFeed";
import { showToast } from "@/src/utils/toast";

// Rolagem: janelas vazias seguidas antes de parar e mostrar o botão
const MAX_EMPTY_WINDOWS = 4;

/**
 * Erro que vale para todo mundo (parar de buscar): sem internet, key recusada
 * ou o RA pedindo pausa (429 depois das novas tentativas). null se não for.
 */
function fatalProblem(err) {
    if (err?.status === 0) return "connection";
    if (err?.status === 401) return "key";
    if (err?.status === 429) return "rateLimit";
    return null;
}
const PROBLEM_TEXT = { connection: "raConnectionError", key: "raKeyRevoked", rateLimit: "feedRateLimited", other: "feedLoadError" };

const timeText = (ms, language) =>
    new Date(ms).toLocaleTimeString(language === "en" ? "en-US" : "pt-BR", { hour: "2-digit", minute: "2-digit" });

/** Cabeçalho da pessoa: aparece quando muda a pessoa ou o dia. */
const OwnerRow = memo(function OwnerRow({ name, me }) {
    const { t: tr } = useLanguage();
    return (
        <View style={styles.owner} accessibilityRole="header">
            <Image source={{ uri: raUserPic(name) }} style={styles.ownerPic} />
            <Text style={[styles.ownerName, me && styles.ownerMe]} numberOfLines={1}>{me ? tr("feedYou") : name}</Text>
        </View>
    );
});

/** Uma conquista, no padrão das listas do app (linha com divisória, sem cartão). */
const UnlockRow = memo(function UnlockRow({ item, name, onPress }) {
    const { t: tr, language } = useLanguage();
    const time = timeText(item.date, language);
    const points = item.points === 1 ? tr("feedPointOne") : tr("points", { n: item.points.toLocaleString() });
    return (
        <Pressable
            onPress={() => onPress(item)}
            accessibilityRole="button"
            accessibilityLabel={[
                tr("feedUnlockA11y", { user: name, title: item.title, game: item.gameTitle, time }),
                points,
                item.hardcore ? null : tr("feedSoftcore"),
            ].filter(Boolean).join(", ")}
            style={({ pressed }) => [styles.row, item.last && styles.rowLast, { opacity: pressed ? 0.85 : 1 }]}
        >
            <View style={styles.iconFrame}>
                <Image source={{ uri: raBadge(item.badge) }} style={styles.icon} />
            </View>
            <View style={styles.rowBody}>
                <Text style={styles.name} numberOfLines={2}>{item.title}</Text>
                {!!item.description && <Text style={styles.desc} numberOfLines={1}>{item.description}</Text>}
                <View style={styles.meta}>
                    <Text style={styles.points}>{points}</Text>
                    {!item.hardcore && <Text style={styles.softcore}>{tr("feedSoftcore")}</Text>}
                    {!!item.gameIcon && <Image source={{ uri: raMedia(item.gameIcon) }} style={styles.gameIcon} />}
                    <Text style={styles.game} numberOfLines={1}>{item.gameTitle}</Text>
                </View>
            </View>
            <Text style={styles.time}>{time}</Text>
        </Pressable>
    );
});

const NO_ONE_HIDDEN = new Set();

/**
 * Mural do RA (terceira aba de RaFriends): conquistas da conta e de quem ela
 * segue, da mais nova para a mais antiga, agrupadas por dia e por pessoa.
 * O salvo no banco aparece na hora. A cada visita recarrega a lista de quem a
 * conta segue (traz os pontos de cada um) e busca, uma pessoa por vez (o RA
 * limita as requisições), só quem teve os pontos mudados: quem não desbloqueou
 * nada não gasta chamada. Rolar até o fim busca as semanas anteriores. Tocar
 * abre o jogo. Em cima, a linha do filtro de pessoas (o painel e o estado
 * ficam em RaFriends, para cobrir a tela toda): o filtro só esconde da tela,
 * todo mundo continua sendo buscado e salvo, e mudar o filtro não busca nada.
 * Uma instância por conta (RaFriends usa key={ulid}). Props: following
 * ([{ ulid, user, points, softcore }], quem a conta segue), friendsReady (a
 * lista salva desta conta já foi lida), reloadFriends() (recarrega a lista;
 * devolve a nova ou null), filter (de useFeedPeopleFilter: hidden, label,
 * filtered, clear, sheet.open), navigation.
 */
export default function RaFeed({ following, friendsReady, reloadFriends, filter, navigation }) {
    const { t: tr, language } = useLanguage();
    const { accounts } = useContext(AuthContext);
    const me = accounts.ra;
    const ulid = me?.ulid;

    // Ordenados: a lista de amigos vem por pontos, e a ordem não pode disparar nada
    const ulidsKey = [ulid, ...following.map(f => f.ulid)].filter(Boolean).sort().join(",");
    const ulids = useMemo(() => (ulidsKey ? ulidsKey.split(",") : []), [ulidsKey]);
    // quem aparece na tela (o filtro não muda o que é buscado)
    const hidden = filter.hidden ?? NO_ONE_HIDDEN;
    const shownUlids = useMemo(() => ulids.filter(id => !hidden.has(id)), [ulids, hidden]);
    const hiddenRef = useRef(hidden);
    hiddenRef.current = hidden;
    // a rolagem infinita só busca depois de o usuário rolar de verdade: mudar o
    // filtro encolhe a lista e mostraria o fim sem ninguém ter rolado
    const userScrolled = useRef(false);
    useEffect(() => { userScrolled.current = false; }, [shownUlids]);
    const names = useMemo(() => {
        const map = new Map(following.map(f => [f.ulid, f.user]));
        if (ulid) map.set(ulid, me.user);
        return map;
    }, [following, ulid, me?.user]);

    const [unlocks, setUnlocks] = useState(() => new Map());
    const [cursors, setCursors] = useState(() => new Map());
    const [ready, setReady] = useState(false);
    const [fetching, setFetching] = useState(false);
    const [loadingOlder, setLoadingOlder] = useState(false);
    const [olderError, setOlderError] = useState(null); // como `error`
    const [refreshing, setRefreshing] = useState(false);
    // a primeira atualização da visita terminou: antes disso a rolagem não
    // busca o passado (o novo vem primeiro)
    const [settled, setSettled] = useState(false);
    const [error, setError] = useState(null); // null ou uma chave de PROBLEM_TEXT
    const [played, setPlayed] = useState(() => new Map());
    const [showTopButton, setShowTopButton] = useState(false);
    const listRef = useRef(null);

    // Estado lido pelas buscas em andamento (sem esperar o render)
    const cursorsRef = useRef(cursors);
    const ulidsRef = useRef(ulids);
    ulidsRef.current = ulids;
    // Uma busca por vez: atualizar e rolar entram na mesma fila
    const queue = useRef(Promise.resolve());
    const session = useRef(null);
    const olderBusy = useRef(false);
    const pendingRefresh = useRef(null);
    const dbFailed = useRef(false);

    // Sair da tela (ou trocar de conta, que recria a tela) cancela o que estiver em andamento
    useEffect(() => {
        if (!ulid) return undefined;
        const ctrl = new AbortController();
        session.current = ctrl;
        getRaPlayedAwards(ulid).then(map => { if (!ctrl.signal.aborted) setPlayed(map); });
        return () => ctrl.abort();
    }, [ulid]);

    const addUnlocks = useCallback((list) => {
        if (list.length === 0) return;
        setUnlocks(prev => {
            const next = new Map(prev);
            for (const u of list) next.set(unlockKey(u), u);
            return next;
        });
    }, []);

    /** Põe na memória o período que o banco gravou (o banco é quem decide). */
    const setCursor = useCallback((userUlid, cursor) => {
        cursorsRef.current = new Map(cursorsRef.current).set(userUlid, cursor);
        setCursors(cursorsRef.current);
    }, []);

    /**
     * Faz as buscas uma a uma, gravando cada pessoa assim que chega. Para na
     * primeira falha que vale para todos (as outras dariam o mesmo).
     * `mode`: "refresh" ou "older". `failed`: [{ req, status }].
     */
    const run = useCallback(async (requests, ctrl, mode) => {
        let found = 0;
        const failed = [];
        let fatal = null;
        for (const req of requests) {
            if (ctrl.signal.aborted) break;
            try {
                const raw = await getAchievementsEarnedBetween(req.ulid, req.from, req.to, { signal: ctrl.signal });
                if (ctrl.signal.aborted) break;
                const list = raw.map(a => mapUnlock(a, req.ulid)).filter(Boolean);
                // manda só o que foi buscado; a junção com o salvo é feita no banco
                const res = await recordFeedFetch(ulid, req.ulid, {
                    from: req.from, newest: req.newest ?? req.to, points: req.points, unlocks: list, mode,
                });
                if (ctrl.signal.aborted) break;
                if (!res.saved) {
                    // deixou de ser seguido no meio, ou a memória estava velha: fica o que o banco tem
                    if (res.cursor) setCursor(req.ulid, res.cursor);
                    continue;
                }
                setCursor(req.ulid, res.cursor);
                // na rolagem, só conta o que aparece (escondidos não enchem a tela)
                found += list.filter(u => !hiddenRef.current.has(u.userUlid)).length;
                addUnlocks(list);
            } catch (err) {
                if (ctrl.signal.aborted) break;
                console.warn("[RaFeed] falhou", req.ulid, err?.message);
                failed.push({ req, status: err?.status });
                fatal = fatalProblem(err);
                if (fatal) break;
            }
        }
        return { found, failed, fatal };
    }, [ulid, addUnlocks, setCursor]);

    /**
     * Atualiza: `friends` é a lista recém-buscada de quem a conta segue (com
     * os pontos), ou null se a busca falhou; aí busca todo mundo (`force`),
     * porque os pontos salvos podem estar velhos.
     */
    const refresh = useCallback((friends) => {
        const ctrl = session.current;
        const task = queue.current.catch(() => { }).then(async () => {
            if (!ctrl || ctrl.signal.aborted) return;
            const list = friends ?? following;
            const users = [
                { ulid, points: null },
                ...list.filter(f => f.following).map(f => ({ ulid: f.ulid, points: pointsKey(f) })),
            ];
            const requests = planRefresh(cursorsRef.current, users, Date.now(), { force: !friends });
            if (requests.length === 0) return;
            setFetching(true);
            const { failed, fatal } = await run(requests, ctrl, "refresh");
            if (ctrl.signal.aborted) return;
            setFetching(false);
            const problem = fatal ?? (failed.length === requests.length ? "other" : null);
            setError(problem);
            // com o mural na tela, o erro vira aviso (sem ele, a tela vazia mostra)
            if (problem && cursorsRef.current.size > 0) showToast(tr(PROBLEM_TEXT[problem]), "error");
        });
        queue.current = task;
        return task;
    }, [following, ulid, run, tr]);

    /**
     * Recarrega a lista de quem a conta segue e atualiza o mural com ela. Se
     * já houver uma em andamento (abrir + puxar para atualizar), usa a mesma.
     */
    const reloadAndRefresh = useCallback(() => {
        if (pendingRefresh.current) return pendingRefresh.current;
        const task = (async () => {
            try {
                const friends = await reloadFriends();
                await refresh(friends);
            } finally {
                pendingRefresh.current = null;
            }
        })();
        pendingRefresh.current = task;
        return task;
    }, [reloadFriends, refresh]);

    // Abrir: lê o banco (com a lista salva de quem a conta segue) e atualiza
    useEffect(() => {
        const ctrl = session.current;
        if (!ulid || !friendsReady || !ctrl || ready) return;
        let loaded = false;
        queue.current = queue.current.catch(() => { }).then(async () => {
            if (ctrl.signal.aborted) return;
            const saved = await getRaFeed(ulid, ulidsRef.current);
            if (ctrl.signal.aborted) return;
            setReady(true);
            // sem o que já foi buscado, atualizar gravaria períodos errados por cima
            if (!saved) {
                dbFailed.current = true;
                setError("other");
                return;
            }
            loaded = true;
            cursorsRef.current = saved.cursors;
            setCursors(saved.cursors);
            addUnlocks(saved.list);
        });
        queue.current.then(async () => {
            if (!loaded || ctrl.signal.aborted) return;
            try { await reloadAndRefresh(); } finally { if (!ctrl.signal.aborted) setSettled(true); }
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao abrir (e ao trocar de conta)
    }, [ulid, friendsReady, ready]);

    /** Próximas semanas para trás; pula janelas vazias até achar algo. */
    const loadOlder = useCallback(() => {
        const ctrl = session.current;
        if (!ctrl || olderBusy.current) return;
        olderBusy.current = true;
        setLoadingOlder(true);
        setOlderError(null);
        queue.current = queue.current.catch(() => { }).then(async () => {
            try {
                for (let i = 0; i < MAX_EMPTY_WINDOWS; i++) {
                    if (ctrl.signal.aborted) return;
                    const requests = planOlder(cursorsRef.current, ulidsRef.current);
                    if (requests.length === 0) return;
                    const { found, failed, fatal } = await run(requests, ctrl, "older");
                    if (ctrl.signal.aborted) return;
                    if (fatal) {
                        setOlderError(fatal);
                        return;
                    }
                    // falha ao descer: não marca nada como buscado; aparece "tentar de novo"
                    if (failed.length > 0) {
                        setOlderError("other");
                        return;
                    }
                    if (found > 0) return;
                }
            } finally {
                olderBusy.current = false;
                if (!ctrl.signal.aborted) setLoadingOlder(false);
            }
        });
    }, [run]);

    const onRefresh = useCallback(async () => {
        // o banco não foi lido: tentar de novo é ler o banco (e então atualizar)
        if (dbFailed.current) {
            dbFailed.current = false;
            setError(null);
            setReady(false);
            return;
        }
        setRefreshing(true);
        try { await reloadAndRefresh(); } finally { setRefreshing(false); }
    }, [reloadAndRefresh]);

    const openGame = useCallback(async (item) => {
        if (!item.gameId) return;
        const inLibrary = played.has(item.gameId);
        try {
            if (!inLibrary && ulid) {
                await ensureRaGameRow(ulid, {
                    gameId: item.gameId,
                    title: item.gameTitle,
                    consoleName: item.consoleName,
                    imageIcon: item.gameIcon,
                });
            }
        } catch (err) {
            console.warn("[RaFeed] não abriu o jogo", err?.message);
            return;
        }
        navigation.navigate("GameScreen", { platform: "ra", id: item.gameId, notInLibrary: !inLibrary });
    }, [played, ulid, navigation]);

    const rows = useMemo(() => buildFeedRows([...unlocks.values()], cursors, ulids, shownUlids), [unlocks, cursors, ulids, shownUlids]);
    const exhausted = feedExhausted(cursors, ulids);

    const renderItem = useCallback(({ item: row }) => {
        if (row.kind === "day") {
            return (
                <AppText variant="label" style={styles.day} accessibilityRole="header">
                    {feedDayLabel(row.date, { tr, language })}
                </AppText>
            );
        }
        if (row.kind === "owner") {
            return <OwnerRow name={names.get(row.userUlid)} me={row.userUlid === ulid} />;
        }
        return <UnlockRow item={row} name={row.userUlid === ulid ? tr("feedYou") : names.get(row.userUlid)} onPress={openGame} />;
    }, [names, ulid, openGame, tr, language]);

    if (!ulid) {
        return <View style={styles.empty}><AppText variant="body">{tr("raNoFriends")}</AppText></View>;
    }

    const filterLine = (
        <View style={styles.filterLine}>
            <Pressable
                onPress={filter.sheet.open}
                disabled={!filter.hidden}
                accessibilityRole="button"
                accessibilityLabel={tr("feedPeopleA11y", { people: filter.label })}
                style={({ pressed }) => [styles.filterButton, { opacity: pressed ? 0.7 : 1 }]}
            >
                <Ionicons name="people-outline" size={16} color={filter.filtered ? COLORS.accent : COLORS.textMuted} />
                <Text style={[styles.filterLabel, filter.filtered && styles.filterOn]} numberOfLines={1}>
                    {`${tr("feedPeople")}: ${filter.label}`}
                </Text>
                <Ionicons name="chevron-down" size={15} color={COLORS.textMuted} />
            </Pressable>
            {filter.filtered && (
                <Pressable
                    onPress={filter.clear}
                    accessibilityRole="button"
                    accessibilityLabel={tr("feedPeopleShowAll")}
                    hitSlop={8}
                    style={styles.clearButton}
                >
                    <Ionicons name="close" size={18} color={COLORS.textMuted} />
                </Pressable>
            )}
        </View>
    );

    // com ninguém no filtro não há o que esperar: a mensagem fica na tela
    if ((rows.length === 0 && (!ready || (fetching && shownUlids.length > 0))) || !filter.hidden) {
        return (
            <View style={styles.screen}>
                {filterLine}
                <View style={styles.center}><ActivityIndicator size="large" color={COLORS.accent} /></View>
            </View>
        );
    }

    // Fim da lista (com ou sem conquistas): carregando, fim do RA ou "carregar mais antigas"
    let more = null;
    if (loadingOlder) {
        more = <ActivityIndicator style={styles.footer} color={COLORS.accent} />;
    } else if (exhausted) {
        more = rows.length > 0 ? <Text style={[styles.footer, styles.footerText]}>{tr("feedEnd")}</Text> : null;
    } else if (cursors.size > 0 && shownUlids.length > 0) {
        more = (
            <Pressable
                onPress={loadOlder}
                disabled={fetching}
                accessibilityRole="button"
                accessibilityState={{ disabled: fetching }}
                style={styles.footer}
            >
                {olderError && <Text style={styles.footerText}>{tr(olderError === "other" ? "feedOlderError" : PROBLEM_TEXT[olderError])}</Text>}
                <Text style={[styles.footerText, styles.footerLink]}>{tr(olderError ? "profileRetry" : "feedLoadOlder")}</Text>
            </Pressable>
        );
    }

    return (
        <View style={styles.screen}>
            {filterLine}
            <PullToRefresh refreshing={refreshing} onRefresh={onRefresh}>
                <FlashList
                    ref={listRef}
                    data={rows}
                    keyExtractor={(row) => row.id}
                    getItemType={(row) => row.kind}
                    renderItem={renderItem}
                    contentContainerStyle={styles.listContent}
                    onEndReached={settled && rows.length > 0 && !exhausted && !olderError
                        ? () => { if (userScrolled.current) loadOlder(); }
                        : undefined}
                    onScrollBeginDrag={() => { userScrolled.current = true; }}
                    onEndReachedThreshold={0.6}
                    onScroll={(e) => setShowTopButton(e.nativeEvent.contentOffset.y > SCROLL_TOP_OFFSET)}
                    ListEmptyComponent={
                        <View style={styles.empty}>
                            <AppText variant="body" style={{ textAlign: "center" }}>
                                {tr(error ? PROBLEM_TEXT[error] : shownUlids.length === 0 ? "feedPeopleNone" : "feedEmpty")}
                            </AppText>
                            {error ? <Button label={tr("profileRetry")} onPress={onRefresh} loading={refreshing} /> : more}
                        </View>
                    }
                    ListFooterComponent={rows.length > 0 ? more : null}
                />
            </PullToRefresh>
            <ScrollTopButton visible={showTopButton} listRef={listRef} />
        </View>
    );
}

const styles = themedStyles(() => ({
    screen: { flex: 1 },
    filterLine: { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, gap: 8 },
    filterButton: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6 },
    filterLabel: { flexShrink: 1, fontFamily: FONTS.bodyMedium, fontSize: 14, color: COLORS.textSoft },
    filterOn: { color: COLORS.accent },
    clearButton: { width: 36, height: 44, alignItems: "center", justifyContent: "center" },
    center: { flex: 1, alignItems: "center", justifyContent: "center" },
    // espaço no fim para a lista não ficar atrás da tab bar flutuante
    listContent: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 110 },
    day: { marginTop: 22, marginBottom: 4 },
    owner: { flexDirection: "row", alignItems: "center", gap: 10, paddingTop: 12, paddingBottom: 2 },
    ownerPic: { width: 28, height: 28, borderRadius: 14, backgroundColor: COLORS.surface2 },
    ownerName: { flex: 1, fontFamily: FONTS.bodySemibold, fontSize: 14, color: COLORS.text },
    ownerMe: { color: COLORS.accent },
    // linha com divisória, como a lista de conquistas (sem cartão)
    row: {
        paddingVertical: 12,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        borderBottomWidth: 1,
        borderBottomColor: COLORS.borderSubtle,
    },
    rowLast: { borderBottomWidth: 0 },
    iconFrame: {
        width: 48,
        height: 48,
        borderRadius: 12,
        borderWidth: 2,
        borderColor: COLORS.borderSubtle,
        overflow: "hidden",
        backgroundColor: COLORS.surface2,
    },
    icon: { width: "100%", height: "100%" },
    rowBody: { flex: 1, minWidth: 0, gap: 3 },
    name: { fontFamily: FONTS.bodySemibold, fontSize: 15, color: COLORS.text },
    desc: { fontFamily: FONTS.body, fontSize: 12, lineHeight: 17, color: COLORS.textMuted },
    meta: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 1 },
    points: { fontFamily: FONTS.bodySemibold, fontSize: 11, color: COLORS.gold },
    softcore: { fontFamily: FONTS.bodyMedium, fontSize: 11, color: COLORS.textMuted },
    gameIcon: { width: 16, height: 16, borderRadius: 3 },
    game: { flex: 1, fontFamily: FONTS.body, fontSize: 12, color: COLORS.textMuted },
    time: { fontFamily: FONTS.body, fontSize: 12, color: COLORS.textMuted, alignSelf: "flex-start", marginTop: 2 },
    empty: { alignItems: "center", paddingVertical: 60, paddingHorizontal: 12, gap: 12 },
    footer: { marginVertical: 20, alignSelf: "center" },
    footerText: { fontFamily: FONTS.body, fontSize: 13, color: COLORS.textMuted, textAlign: "center" },
    footerLink: { fontFamily: FONTS.bodySemibold, color: COLORS.accent },
}));
