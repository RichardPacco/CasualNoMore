import { Ionicons } from "@expo/vector-icons";
import { TabActions } from "@react-navigation/native";
import { FlashList } from "@shopify/flash-list";
import { memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Image, Text, View } from "react-native";
import { getUserWantToPlayList, raMedia } from "@/src/api/retroachievements";
import AwardMedal from "@/src/components/AwardMedal";
import DetailsChevron from "@/src/components/DetailsChevron";
import FilterSortSheet from "@/src/components/FilterSortSheet";
import GameStatsBar from "@/src/components/GameStatsBar";
import LibraryTopBar from "@/src/components/LibraryTopBar";
import { ActiveFilters, GameSearchField, SortLine } from "@/src/components/ListControls";
import PullToRefresh from "@/src/components/PullToRefresh";
import RadioSheet from "@/src/components/RadioSheet";
import ScrollTopButton, { SCROLL_TOP_OFFSET } from "@/src/components/ScrollTopButton";
import { AppText, Button } from "@/src/components/ui";
import Pressable from "@/src/components/ui/Pressable";
import useHoldFill from "@/src/components/ui/useHoldFill";
import { AuthContext } from "@/src/context/AuthContext";
import { useLibraryCount } from "@/src/context/LibraryCountContext";
import { useSettings } from "@/src/context/SettingsContext";
import { ensureRaGameRow, getRaPlayedAwards, getWantToPlay, saveWantToPlay } from "@/src/database/raDb";
import useTabVisit from "@/src/hooks/useTabVisit";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { getPlatform, PLATFORM_ORDER } from "@/src/platforms";
import { awardFor, raTitleFlags, toWantToPlayRows } from "@/src/platforms/ra/adapter";
import { consoleIcon } from "@/src/platforms/ra/consoleIcons";
import { refreshGameStats, useFetchMissingStats, useGameStatsMap } from "@/src/platforms/ra/gameStats";
import { shortConsole, splitRaTitle } from "@/src/platforms/ra/title";
import { detailCells, sortMetric } from "@/src/platforms/ra/wantToPlayMetric";
import { inTimeRange, isAnyTime, MASTERY_STOPS, sortEntries, SORTS, timeRangeLabel } from "@/src/platforms/ra/wantToPlaySort";
import { COLORS, FONTS } from "@/src/theme/colors";
import { themedStyles } from "@/src/theme/theme";
import { pointsPerHour, retroRatio } from "@/src/utils/gameStatsFormat";
import { compareText } from "@/src/utils/compareText";
import { showToast } from "@/src/utils/toast";

// Faixa de tempo de mastery como índices em MASTERY_STOPS; tudo = sem filtro
const FULL_TIME = [0, MASTERY_STOPS.length - 1];
const toRange = ([lo, hi]) => ({ min: MASTERY_STOPS[lo], max: MASTERY_STOPS[hi] });

/** Se duas listas simples (do banco ou da API) têm os mesmos dados. */
const sameData = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Linha de um jogo da lista: ícone, nome, console e conquistas; à direita, o
 * dado da ordenação escolhida (sortMetric). Um "M" vermelho ao lado do nome
 * avisa que o jogo tem conquistas perdíveis (missable). A setinha abre todos
 * os dados do jogo. Segurar atualiza as estatísticas dele (`onHold`; jogo sem
 * conquistas não tem estatísticas).
 */
const WtpRow = memo(function WtpRow({ entry, sort, expanded, onOpen, onToggle, onHold }) {
    const { t: tr, language } = useLanguage();
    const metric = sortMetric(entry, sort, tr, language);
    const missable = entry.stats?.missable ?? 0;
    const icon = consoleIcon(entry.consoleId);
    const achievements = tr("wtpAchievements", { n: entry.achievements.toLocaleString() });
    // o card enche na cor de destaque até disparar (como na biblioteca)
    const hold = useHoldFill(entry.achievements > 0 ? () => onHold(entry) : null, { frame: styles.holdFrame });
    return (
        <View style={styles.item}>
            <View style={styles.row}>
                <Pressable
                    onPress={() => onOpen(entry)}
                    {...hold.handlers}
                    accessibilityRole="button"
                    accessibilityHint={entry.achievements > 0 ? tr("gameStatsHoldHint") : undefined}
                    accessibilityLabel={[
                        entry.fullName,
                        entry.consoleName,
                        achievements,
                        metric && `${metric.value} ${metric.label}`,
                        missable > 0 && tr("wtpHasMissable", { n: missable }),
                    ].filter(Boolean).join(", ")}
                    style={({ pressed }) => [styles.main, { opacity: pressed ? 0.75 : 1 }]}
                >
                    {hold.fill}
                    <Image source={{ uri: raMedia(entry.imageIcon) }} style={styles.icon} />
                    <View style={styles.body}>
                        <View style={styles.titleRow}>
                            <Text style={styles.name} numberOfLines={1}>{entry.name}</Text>
                            {missable > 0 && (
                                <View style={styles.missable}>
                                    <Text style={styles.missableText}>M</Text>
                                </View>
                            )}
                            {entry.award && <AwardMedal award={entry.award} size={20} />}
                        </View>
                        <View style={styles.metaRow}>
                            {icon && <Image source={icon} style={styles.consoleIcon} resizeMode="contain" />}
                            <Text style={styles.meta} numberOfLines={1}>
                                {[...entry.tags, shortConsole(entry.consoleName)].filter(Boolean).join(" · ")}
                            </Text>
                            <Ionicons name="trophy-outline" size={13} color={COLORS.textMuted} style={styles.trophy} />
                            <Text style={styles.achievements}>{entry.achievements.toLocaleString()}</Text>
                        </View>
                    </View>
                    {metric && (
                        <View style={styles.metric}>
                            <Text style={styles.metricValue}>{metric.value}</Text>
                            <Text style={styles.metricLabel}>{metric.label}</Text>
                        </View>
                    )}
                </Pressable>
                <DetailsChevron expanded={expanded} name={entry.name} onPress={() => onToggle(entry.key)} />
            </View>

            {expanded && (
                <View style={styles.details}>
                    {detailCells(entry, tr, language).map(({ key, label, value, note }) => (
                        <View key={key} style={styles.cell} accessible>
                            <Text style={styles.cellLabel} numberOfLines={1}>{label}</Text>
                            <Text style={styles.cellValue} numberOfLines={1}>{value}</Text>
                            {note && <Text style={styles.cellNote} numberOfLines={1}>{note}</Text>}
                        </View>
                    ))}
                </View>
            )}
        </View>
    );
});

/**
 * Lista "Quero jogar" do RetroAchievements: a aba ao lado da biblioteca
 * (LibraryTabs), que continua montada depois de aberta. Tem
 * busca, ordenação (tipo + direção), filtros (tempo de mastery, console, só
 * com conquistas, sem perdíveis, hacks/subsets), contagem "X de Y" e sorteio.
 *
 * A lista vem salva da sincronização da biblioteca (uma chamada só) e é
 * atualizada ao puxar para baixo. É uma lista de jogos ainda não jogados,
 * então não mostra progresso (só a medalha, no caso raro de um jogo dela já
 * estar masterizado ou zerado). A API da lista não traz tempos, RetroPoints
 * nem jogadores: vêm das estatísticas de cada jogo (gameStats).
 */
export default function RaWantToPlay({ navigation }) {
    const { t: tr } = useLanguage();
    const { accounts } = useContext(AuthContext);
    const { settings, updateSettings } = useSettings();
    const ulid = accounts.ra?.ulid ?? null;

    const { count: libraryCount } = useLibraryCount();
    const visit = useTabVisit("RaWantToPlay");

    const stats = useGameStatsMap();
    const [items, setItems] = useState(null);          // linhas da lista (null = carregando)
    const [played, setPlayed] = useState(() => new Map()); // jogos com progresso: gameId -> medalha do RA
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState(false);
    const [query, setQuery] = useState("");

    const [sort, setSortType] = useState("name");
    const [sortDir, setSortDir] = useState(SORTS.name.dir);
    const [sortVisible, setSortVisible] = useState(false);
    const [consoleFilter, setConsoleFilter] = useState(null);
    const [onlyWithAch, setOnlyWithAch] = useState(true);
    const [noMissable, setNoMissable] = useState(false);
    // faixa de tempo de mastery: índices em MASTERY_STOPS (tudo = sem filtro)
    const [timeIdx, setTimeIdx] = useState(FULL_TIME);
    const timeRange = useMemo(() => toRange(timeIdx), [timeIdx]);
    const [filterVisible, setFilterVisible] = useState(false);
    const platforms = PLATFORM_ORDER.filter(p => !!accounts[p]);
    // tocar no nome troca para a próxima plataforma (na biblioteca dela)
    const nextPlatform = platforms.length > 1 ? platforms[(platforms.indexOf("ra") + 1) % platforms.length] : null;
    const listRef = useRef(null);
    const [showTopButton, setShowTopButton] = useState(false);
    // jogo com os detalhes abertos (um por vez)
    const [expandedKey, setExpandedKey] = useState(null);
    const toggleDetails = useCallback((key) => setExpandedKey(k => (k === key ? null : key)), []);

    /** Troca o tipo de ordenação e volta a direção para a padrão dele. */
    const setSort = useCallback((type) => {
        setSortType(type);
        setSortDir(SORTS[type]?.dir ?? "asc");
    }, []);

    // Muda na troca de conta e ao sair: respostas pedidas antes são descartadas
    const genRef = useRef(0);

    /** Relê do banco o que já foi jogado e as medalhas (só muda a tela se mudou). */
    const loadPlayed = useCallback(async () => {
        if (!ulid) return;
        const gen = genRef.current;
        const next = await getRaPlayedAwards(ulid);
        if (genRef.current !== gen) return;
        setPlayed(prev => (sameData([...prev], [...next]) ? prev : next));
    }, [ulid]);

    /** Busca a lista no RA e grava. `manual` (puxar para atualizar): avisa se falhar. */
    const fetchList = useCallback(async (manual = false) => {
        if (!ulid) return;
        const gen = genRef.current;
        const stale = () => genRef.current !== gen;
        try {
            const { results } = await getUserWantToPlayList(ulid);
            if (stale()) return;
            const list = toWantToPlayRows(results);
            await saveWantToPlay(ulid, list); // antes: ao entrar, a tela relê o que está salvo
            if (stale()) return;
            setItems(prev => (sameData(prev, list) ? prev : list));
            setError(false);
        } catch (err) {
            console.warn("[RaWantToPlay] falhou", err?.message);
            if (stale()) return;
            setError(true);
            // com uma lista já na tela, o aviso de erro da lista vazia não aparece
            if (manual) showToast(tr("raConnectionError"), "error");
            setItems(prev => prev ?? []);
        }
    }, [ulid, tr]);

    // Ao abrir: lista salva e biblioteca do banco; sem lista salva, busca
    useEffect(() => {
        const gen = ++genRef.current;
        // outra conta
        setItems(null);
        setPlayed(new Map());
        setError(false);
        if (!ulid) {
            // RA desconectado: a aba volta para a biblioteca
            navigation.dispatch(TabActions.jumpTo("GameList"));
            return;
        }
        (async () => {
            const [saved] = await Promise.all([getWantToPlay(ulid), loadPlayed()]);
            if (genRef.current !== gen) return;
            if (saved?.length > 0) setItems(saved);
            else await fetchList();
        })();
        // eslint-disable-next-line react-hooks/exhaustive-deps -- incremento intencional do contador
        return () => { genRef.current++; };
    }, [ulid, loadPlayed, fetchList, navigation]);

    // Ao entrar ou voltar da tela do jogo: o progresso e a lista salva (pela
    // sincronização da biblioteca) podem ter mudado
    useEffect(() => navigation.addListener("focus", async () => {
        if (!ulid) return;
        const gen = genRef.current;
        loadPlayed();
        const saved = await getWantToPlay(ulid);
        if (genRef.current !== gen || !saved) return; // erro de leitura: fica o que está na tela
        setItems(prev => (prev === null || sameData(prev, saved) ? prev : saved));
        if (saved.length > 0) setError(false);
        else if (error) fetchList(); // a busca anterior falhou e não há nada salvo
    }), [navigation, loadPlayed, fetchList, ulid, error]);

    const onRefresh = useCallback(async () => {
        setRefreshing(true);
        try {
            await Promise.all([fetchList(true), loadPlayed()]);
        } finally {
            setRefreshing(false);
        }
    }, [fetchList, loadPlayed]);

    // Cada item da lista; se já estiver na biblioteca, a medalha dele
    const entries = useMemo(() => (items ?? []).map(i => {
        const id = i.gameId;
        const achievements = i.maxPossible;
        const points = i.points;
        const gameStats = stats.get(id) ?? null;
        const { title, tags } = splitRaTitle(i.title);
        return {
            key: `ra:${id}`,
            id,
            name: title, // sem "~Hack~" etc., que vão em tags
            fullName: i.title,
            tags,
            imageIcon: i.imageIcon,
            consoleId: i.consoleId,
            consoleName: i.consoleName,
            achievements,
            points,
            stats: gameStats,
            rate: pointsPerHour(points, gameStats?.masterySeconds),
            ratio: retroRatio(gameStats?.retroPoints, points),
            award: awardFor(played.get(id)),
            flags: raTitleFlags(i.title),
            source: i,
            inLibrary: played.has(id),
        };
    }), [items, played, stats]);

    // Hacks/subsets (preferências) e "só com conquistas"
    const available = useMemo(() => entries.filter(e =>
        !(settings.hideHacks && e.flags.hack)
        && !(settings.hideSubsets && e.flags.subset)
        && (!onlyWithAch || e.achievements > 0)
    ), [entries, settings.hideHacks, settings.hideSubsets, onlyWithAch]);

    // Jogos para buscar as estatísticas (tempo de mastery etc.): com conquistas e não escondidos
    const statsIds = useMemo(() => available.filter(e => e.achievements > 0).map(e => e.id), [available]);

    // ao entrar, busca sozinho os que ainda não têm dados
    useFetchMissingStats(statsIds, visit);

    // Base dos filtros do painel. Jogo ainda sem estatísticas não entra em
    // "sem perdíveis": não dá para saber
    const base = useMemo(
        () => (noMissable ? available.filter(e => e.stats?.missable === 0) : available),
        [available, noMissable]
    );

    const consoleOptions = useMemo(() => {
        const byId = new Map();
        for (const e of base) {
            if (!e.consoleId) continue;
            const entry = byId.get(e.consoleId) ?? { value: e.consoleId, label: e.consoleName, count: 0 };
            entry.count++;
            byId.set(e.consoleId, entry);
        }
        return [...byId.values()].sort((a, b) => compareText(a.label, b.label));
    }, [base]);

    /** Quantos jogos passam pelo console e pela faixa de tempo (o "Ver N jogos"). */
    const countMatches = useCallback((consoleId, idx) => {
        const range = toRange(idx);
        let n = 0;
        for (const e of base) {
            if (consoleId != null && e.consoleId !== consoleId) continue;
            if (inTimeRange(e, range)) n++;
        }
        return n;
    }, [base]);

    const shown = useMemo(() => {
        const q = query.trim().toLowerCase();
        const list = base
            .filter(e => consoleFilter == null || e.consoleId === consoleFilter)
            .filter(e => inTimeRange(e, timeRange))
            .filter(e => !q || e.fullName.toLowerCase().includes(q));
        return sortEntries(list, sort, sortDir);
    }, [base, consoleFilter, timeRange, query, sort, sortDir]);

    /** Abre o jogo (criando a linha no banco se nunca foi jogado). */
    const openGame = useCallback(async (entry) => {
        if (!entry.inLibrary && ulid) await ensureRaGameRow(ulid, entry.source);
        // notInLibrary: jogo nunca jogado (sem alfinete, a linha é temporária)
        navigation.navigate("GameScreen", { platform: "ra", id: entry.id, notInLibrary: !entry.inLibrary });
    }, [navigation, ulid]);

    /** "Sortear": abre um jogo sorteado da lista filtrada. */
    const surprise = useCallback(() => {
        if (shown.length === 0) return;
        openGame(shown[Math.floor(Math.random() * shown.length)]);
    }, [shown, openGame]);

    /** Segurar um card: atualiza as estatísticas só daquele jogo. */
    const refreshStats = useCallback(async (entry) => {
        showToast(tr("gameStatsRefreshing"), "info");
        const ok = await refreshGameStats(entry.id);
        showToast(tr(ok ? "gameStatsRefreshed" : "gameStatsRefreshFailed"), ok ? "success" : "error");
    }, [tr]);

    const renderItem = useCallback(({ item }) => (
        <WtpRow entry={item} sort={sort} expanded={item.key === expandedKey} onOpen={openGame} onToggle={toggleDetails} onHold={refreshStats} />
    ), [openGame, sort, expandedKey, toggleDetails, refreshStats]);

    const sortOptions = useMemo(
        () => Object.keys(SORTS).map(type => ({ value: type, label: tr(SORTS[type].label) })),
        [tr]
    );
    const dirOptions = useMemo(() => [
        { value: "asc", label: tr("dirAsc"), icon: "arrow-up" },
        { value: "desc", label: tr("dirDesc"), icon: "arrow-down" },
    ], [tr]);
    const sortLabel = tr(SORTS[sort].label);

    // Filtros ligados, mostrados acima da lista com o X para tirar
    const activeFilters = [
        !isAnyTime(timeRange) && {
            key: "time",
            label: `${tr("metricMastery")}: ${timeRangeLabel(timeRange, tr)}`,
            onClear: () => setTimeIdx(FULL_TIME),
        },
        consoleFilter != null && {
            key: "console",
            label: entries.find(e => e.consoleId === consoleFilter)?.consoleName ?? tr("console"),
            onClear: () => setConsoleFilter(null),
        },
        noMissable && { key: "noMissable", label: tr("wtpNoMissable"), onClear: () => setNoMissable(false) },
        !onlyWithAch && { key: "withoutAch", label: tr("wtpIncludesWithoutAch"), onClear: () => setOnlyWithAch(true) },
    ].filter(Boolean);

    return (
        <View style={styles.screen}>
            <View style={styles.header}>
                <LibraryTopBar
                    title={getPlatform("ra").label}
                    onTitlePress={nextPlatform ? () => navigation.navigate("GameList", { platform: nextPlatform }) : null}
                    nextTitle={nextPlatform ? getPlatform(nextPlatform).label : null}
                    onOpenFilters={() => setFilterVisible(true)}
                    filtersActive={activeFilters.length > 0}
                    tabs={[
                        { key: "library", label: tr("myGames"), count: libraryCount },
                        { key: "wantToPlay", label: tr("wantToPlay"), count: entries.length },
                    ]}
                    tab="wantToPlay"
                    onTab={() => navigation.navigate("GameList")}
                />
                <GameSearchField value={query} onChange={setQuery} />
                <View>
                    <SortLine
                        label={sortLabel}
                        dir={sortDir}
                        onPress={() => setSortVisible(true)}
                        accessibilityLabel={tr("sortButton", { sort: `${sortLabel}, ${tr(sortDir === "asc" ? "dirAsc" : "dirDesc")}` })}
                    >
                        {items && (
                            <Text
                                style={styles.count}
                                accessibilityLabel={tr("wtpCountOf", { shown: shown.length.toLocaleString(), total: entries.length.toLocaleString() })}
                            >
                                {shown.length.toLocaleString()}/{entries.length.toLocaleString()}
                            </Text>
                        )}
                        <Pressable
                            onPress={surprise}
                            disabled={shown.length === 0}
                            accessibilityRole="button"
                            accessibilityLabel={tr("surpriseMe")}
                            style={({ pressed }) => [styles.surprise, { opacity: shown.length === 0 ? 0.4 : pressed ? 0.8 : 1 }]}
                        >
                            <Ionicons name="shuffle" size={16} color={COLORS.gold} />
                            <Text style={styles.surpriseText}>{tr("surpriseMe")}</Text>
                        </Pressable>
                    </SortLine>
                    <ActiveFilters items={activeFilters} />
                </View>

                <GameStatsBar gameIds={statsIds} onlyWhenNeeded />
            </View>

            {items === null ? (
                <ActivityIndicator size="large" color={COLORS.accent} style={{ marginTop: 40 }} />
            ) : (
                <PullToRefresh refreshing={refreshing} onRefresh={onRefresh}>
                    <FlashList
                        ref={listRef}
                        onScroll={e => setShowTopButton(e.nativeEvent.contentOffset.y > SCROLL_TOP_OFFSET)}
                        data={shown}
                        keyExtractor={(e) => e.key}
                        renderItem={renderItem}
                        contentContainerStyle={styles.listContent}
                        keyboardShouldPersistTaps="handled"
                        ListEmptyComponent={
                            <View style={styles.empty}>
                                <AppText variant="muted" style={{ textAlign: "center", fontSize: 15 }}>
                                    {entries.length > 0 ? tr("noGamesTitle") : error ? tr("raConnectionError") : tr("wantToPlayEmpty")}
                                </AppText>
                                {error && entries.length === 0 && <Button label={tr("profileRetry")} onPress={onRefresh} loading={refreshing} />}
                            </View>
                        }
                    />
                </PullToRefresh>
            )}

            <ScrollTopButton visible={showTopButton} listRef={listRef} />

            <RadioSheet
                visible={sortVisible}
                onClose={() => setSortVisible(false)}
                title={tr("sortTitle")}
                optionsTitle={tr("sortByTitle")}
                options={sortOptions}
                selected={sort}
                onSelect={setSort}
                secondary={{ title: tr("sortDirectionTitle"), options: dirOptions, selected: sortDir, onSelect: setSortDir }}
            />

            <FilterSortSheet
                visible={filterVisible}
                onClose={() => setFilterVisible(false)}
                range={{
                    title: tr("sortMasteryTime"),
                    count: MASTERY_STOPS.length,
                    value: timeIdx,
                    label: idx => timeRangeLabel(toRange(idx), tr),
                    labelOf: i => (MASTERY_STOPS[i] === Infinity ? "∞" : `${MASTERY_STOPS[i]} h`),
                }}
                computeTotal={countMatches}
                consoleOptions={consoleOptions}
                consoleValue={consoleFilter}
                toggles={[
                    { key: "onlyWithAch", label: tr("wtpOnlyWithAch"), value: onlyWithAch, onChange: setOnlyWithAch },
                    { key: "noMissable", label: tr("wtpNoMissable"), value: noMissable, onChange: setNoMissable },
                    { key: "hideHacks", label: tr("hideHacks"), value: settings.hideHacks, onChange: v => updateSettings({ hideHacks: v }) },
                    { key: "hideSubsets", label: tr("hideSubsets"), value: settings.hideSubsets, onChange: v => updateSettings({ hideSubsets: v }) },
                ]}
                onApply={({ console: c, range }) => { setTimeIdx(range ?? FULL_TIME); setConsoleFilter(c ?? null); }}
                extra={<GameStatsBar gameIds={statsIds} />}
            />
        </View>
    );
}

const styles = themedStyles(() => ({
    // camada do segurar: passa um pouco da borda esquerda, cantos arredondados
    holdFrame: { left: -10, right: 0, top: 2, bottom: 2, borderRadius: 14 },
    screen: { flex: 1, backgroundColor: COLORS.bg },
    header: { paddingHorizontal: 20, paddingTop: 12, gap: 8 },
    count: { fontFamily: FONTS.body, fontSize: 13, color: COLORS.textMuted },
    surprise: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6 },
    surpriseText: { fontFamily: FONTS.bodySemibold, fontSize: 14, color: COLORS.gold },
    // espaço no fim para a lista não ficar atrás da tab bar flutuante
    listContent: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 110 },
    item: { borderBottomWidth: 1, borderBottomColor: COLORS.borderSubtle },
    row: { flexDirection: "row", alignItems: "center" },
    main: { flex: 1, minWidth: 0, minHeight: 70, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 12 },
    icon: { width: 48, height: 48, borderRadius: 10, backgroundColor: COLORS.surface2 },
    body: { flex: 1, minWidth: 0, gap: 3 },
    titleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    name: { flexShrink: 1, fontFamily: FONTS.bodySemibold, fontSize: 15, lineHeight: 20, color: COLORS.text },
    metaRow: { flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0 },
    consoleIcon: { width: 16, height: 16 },
    meta: { flexShrink: 1, fontFamily: FONTS.body, fontSize: 13, color: COLORS.textMuted },
    trophy: { marginLeft: 4, marginRight: -2 },
    achievements: { fontFamily: FONTS.body, fontSize: 13, color: COLORS.textMuted },
    metric: { alignItems: "flex-end", gap: 2 },
    metricValue: { fontFamily: FONTS.bodySemibold, fontSize: 15, color: COLORS.text },
    metricLabel: { fontFamily: FONTS.body, fontSize: 12, color: COLORS.textMuted },
    // mesma cor da etiqueta "Perdível" das conquistas
    missable: {
        minWidth: 20,
        height: 20,
        borderRadius: 6,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: `${COLORS.danger}1F`,
    },
    missableText: { fontFamily: FONTS.bodySemibold, fontSize: 12, color: COLORS.danger },
    // detalhes (setinha): 3 colunas
    details: {
        flexDirection: "row",
        flexWrap: "wrap",
        rowGap: 12,
        padding: 14,
        marginBottom: 12,
        borderRadius: 14,
        backgroundColor: COLORS.surface,
    },
    cell: { width: "33.33%", gap: 2, paddingRight: 6 },
    cellLabel: { fontFamily: FONTS.body, fontSize: 12, color: COLORS.textMuted },
    cellValue: { fontFamily: FONTS.bodySemibold, fontSize: 15, color: COLORS.text },
    cellNote: { fontFamily: FONTS.body, fontSize: 11, color: COLORS.textMuted },
    empty: { alignItems: "center", paddingVertical: 48, gap: 12 },
}));
