import GameCard from "@/src/components/GameCard";
import { AppText, Button, ProgressBar } from "@/src/components/ui";
import LibraryTopBar from "@/src/components/LibraryTopBar";
import { ActiveFilters, GameSearchField, SortLine } from "@/src/components/ListControls";
import PullToRefresh from "@/src/components/PullToRefresh";
import FilterSortSheet from "@/src/components/FilterSortSheet";
import RadioSheet from "@/src/components/RadioSheet";
import ScrollTopButton, { SCROLL_TOP_OFFSET } from "@/src/components/ScrollTopButton";
import { RA_SITE_URL } from "@/src/api/retroachievements";
import { useLibraryCount } from "@/src/context/LibraryCountContext";
import { useSettings } from "@/src/context/SettingsContext";
import useLibrary from "@/src/hooks/useLibrary";
import { getPlatform } from "@/src/platforms";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { COLORS, FONTS } from "@/src/theme/colors";
import { Ionicons } from "@expo/vector-icons";
import { FlashList } from "@shopify/flash-list";
import { compareText } from "@/src/utils/compareText";
import { openLink } from "@/src/utils/openLink";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Pressable from "@/src/components/ui/Pressable";

// Configurações de privacidade do perfil na Steam (para deixar os jogos públicos)
const STEAM_PRIVACY_URL = "https://steamcommunity.com/my/edit/settings";

// Modos de exibição da biblioteca (salvos no aparelho com esta chave)
const VIEW_MODE_KEY = "@library_view_mode";
const VIEW_MODES = ["compact", "card", "grid"];
const VIEW_MODE_OPTIONS = [
    { value: "compact", icon: "list", label: "viewCompact", short: "viewCompactShort" },
    { value: "card", icon: "albums-outline", label: "viewCards", short: "viewCardsShort" },
    { value: "grid", icon: "grid-outline", label: "viewGrid", short: "viewGrid" },
];

/** Jogo tem conquistas e todas foram desbloqueadas. */
function isCompleted(g) {
    return g.total > 0 && g.unlocked === g.total;
}

/**
 * Definição única de cada filtro da lista (valor -> regra). Usada tanto para
 * filtrar quanto para contar, então os números do menu sempre batem com a
 * lista exibida. Para um filtro novo: a regra aqui + a opção em filterOptions.
 * As regras usam só o formato comum de jogo (LibraryGame).
 */
const GAME_FILTERS = {
    all: () => true,
    played: g => g.played,
    neverPlayed: g => !g.played,
    withAchievements: g => g.total > 0,
    withoutAchievements: g => g.total === 0,
    completed: isCompleted,
    notCompleted: g => g.total > 0 && !isCompleted(g),
    progress: g => g.total > 0 && g.unlocked > 0 && g.unlocked !== g.total,
    pinned: g => g.pinned,
};

/** Regra do filtro pelo valor; valor desconhecido = sem filtro. */
function filterRule(value) {
    return GAME_FILTERS[value] ?? GAME_FILTERS.all;
}

/**
 * Biblioteca: lista de jogos do usuário com busca, filtros, ordenação, seções
 * de fixados e jogados recentemente, e progresso de conquistas. No topo, a
 * plataforma (tocar troca) e, no RA, a aba "Quero jogar" (RaWantToPlay). Os
 * filtros, o console e o modo de exibição ficam no painel de filtros.
 *
 * Os jogos vêm do useLibrary, já no formato comum (LibraryGame). Uma
 * plataforma por vez. Filtros e ordenações disponíveis vêm da plataforma (`library` no
 * módulo dela); o RA tem ainda filtro de console e esconder hacks/subsets.
 */
export default function GameList({ navigation, route }) {
    const { t: tr } = useLanguage();
    const { settings, updateSettings } = useSettings();
    const {
        platforms, active, setActive,
        games, loading, progress, syncing, refreshingRecent, error, turbo, toggleTurbo,
        reload, refreshRecent, refreshGame, togglePin, reloadGame, wantToPlayCount, reloadWantToPlay,
    } = useLibrary();
    // o que a biblioteca da plataforma ativa oferece (filtros, ordenações, turbo...)
    const libraryOptions = getPlatform(active).library;

    // ---------- hooks / state ----------
    const [filter, setFilter] = useState("all");
    const [sort, setSort] = useState("recentPlaytime");
    // console escolhido no filtro (só RA); null = todos
    const [consoleFilter, setConsoleFilter] = useState(null);

    // Ao trocar de plataforma: volta para os padrões o que ela não oferece
    useEffect(() => {
        setConsoleFilter(null);
        if (!libraryOptions.filters.includes(filter)) setFilter("all");
        if (!libraryOptions.sorts.includes(sort)) setSort("recentPlaytime");
        // eslint-disable-next-line react-hooks/exhaustive-deps -- só na troca de plataforma
    }, [active]);
    const [refreshing, setRefreshing] = useState(false);
    // painéis: filtros, ordenação e troca de plataforma
    const [sheetVisible, setSheetVisible] = useState(false);
    const [sortVisible, setSortVisible] = useState(false);
    const [platformVisible, setPlatformVisible] = useState(false);

    // "Quero jogar" volta para cá com a plataforma escolhida no topo dela
    const requestedPlatform = route.params?.platform;
    useEffect(() => {
        if (!requestedPlatform) return;
        setActive(requestedPlatform);
        navigation.setParams({ platform: undefined });
    }, [requestedPlatform, setActive, navigation]);

    // a aba "Meus jogos" também aparece em "Quero jogar"
    const { setCount: setLibraryCount } = useLibraryCount();
    const raCount = active === "ra" ? games.length : null;
    useEffect(() => {
        if (raCount !== null) setLibraryCount(raCount);
    }, [raCount, setLibraryCount]);

    // Prepara "Quero jogar" em segundo plano depois que a biblioteca do RA
    // carrega: a primeira entrada na aba também fica imediata
    const preloaded = useRef(false);
    const canPreload = active === "ra" && !loading && !syncing;
    useEffect(() => {
        if (!canPreload || preloaded.current) return;
        const timer = setTimeout(() => {
            preloaded.current = true;
            navigation.preload("RaWantToPlay");
        }, 1000);
        return () => clearTimeout(timer);
    }, [canPreload, navigation]);

    // jogo com os detalhes abertos (um por vez)
    const [expandedKey, setExpandedKey] = useState(null);
    const toggleDetails = useCallback((game) => setExpandedKey(k => (k === game.key ? null : game.key)), []);

    // Modo de exibição da lista: "compact" (sem imagem), "card" ou "grid"
    // (2 colunas). Fica salvo no aparelho; se a leitura falhar, usa "card".
    const [viewMode, setViewModeState] = useState("card");
    useEffect(() => {
        AsyncStorage.getItem(VIEW_MODE_KEY)
            .then(saved => { if (VIEW_MODES.includes(saved)) setViewModeState(saved); })
            .catch(() => { });
    }, []);
    const setViewMode = useCallback((mode) => {
        setViewModeState(mode);
        AsyncStorage.setItem(VIEW_MODE_KEY, mode).catch(() => { });
    }, []);
    const [showTopButton, setShowTopButton] = useState(false);
    const listRef = useRef(null);

    // search states
    const [searchQuery, setSearchQuery] = useState("");
    const [debouncedQuery, setDebouncedQuery] = useState("");

    // Último jogo aberto: ao voltar para a lista, ele é relido do banco para
    // refletir o que a GameScreen salvou (conquistas, detalhes, fixado).
    const lastOpenedRef = useRef(null);

    /**
     * Abre a GameScreen passando só a plataforma e o id (a tela lê o jogo do banco).
     */
    const openGame = useCallback((game) => {
        lastOpenedRef.current = game;
        navigation.navigate("GameScreen", { platform: game.platform, id: game.id });
    }, [navigation]);

    useEffect(() => {
        return navigation.addListener("focus", () => {
            reloadWantToPlay();
            const game = lastOpenedRef.current;
            if (!game) return;
            lastOpenedRef.current = null;
            reloadGame(game);
        });
    }, [navigation, reloadGame, reloadWantToPlay]);

    /**
     * Renderiza um card de jogo na lista virtualizada (FlashList).
     */
    const renderGameCard = useCallback(
        ({ item, index }) => {
            const card = (
                <GameCard
                    game={item}
                    navigation={navigation}
                    onOpen={openGame}
                    onLongPress={refreshGame}
                    onTogglePin={togglePin}
                    variant={viewMode}
                    expanded={item.key === expandedKey}
                    onToggleDetails={toggleDetails}
                />
            );
            if (viewMode !== "grid") return card;
            // grade de 2 colunas: meio espaço de cada lado entre as colunas
            return (
                <View style={{ flex: 1, paddingLeft: index % 2 ? 5 : 0, paddingRight: index % 2 ? 0 : 5 }}>
                    {card}
                </View>
            );
        },
        [navigation, openGame, refreshGame, togglePin, viewMode, expandedKey, toggleDetails]
    );

    const filterOptions = useMemo(() => [
        // ordem da grade do painel de filtros (prancheta 05), em pares
        { label: tr("filterAll"), value: "all" },
        { label: tr("filterBacklog"), value: "progress" },
        { label: tr("filterPlayed"), value: "played" },
        { label: tr("filterNeverPlayed"), value: "neverPlayed" },
        { label: tr("filterWithAchievements"), value: "withAchievements" },
        { label: tr("filterWithoutAchievements"), value: "withoutAchievements" },
        { label: tr("filterCompleted"), value: "completed" },
        { label: tr("filterNotCompleted"), value: "notCompleted" },
        { label: tr("filterPinned"), value: "pinned" },
    ].filter(o => libraryOptions.filters.includes(o.value)), [tr, libraryOptions]);

    const sortOptions = useMemo(() => [
        { label: tr("sortRecent"), value: "recentPlaytime" },
        { label: tr("sortPlaytime"), value: "totalPlaytime" },
        { label: tr("sortName"), value: "name" },
        { label: tr("sortProgress"), value: "progress" },
    ].filter(o => libraryOptions.sorts.includes(o.value)), [tr, libraryOptions]);

    // Consoles da biblioteca (RA), com quantos jogos cada um tem, por nome
    const consoleOptions = useMemo(() => {
        if (!libraryOptions.hasConsoleFilter) return null;
        const byId = new Map();
        for (const g of games) {
            if (!g.console) continue;
            const entry = byId.get(g.console.id) ?? { value: g.console.id, label: g.console.name, count: 0 };
            entry.count++;
            byId.set(g.console.id, entry);
        }
        return [...byId.values()].sort((a, b) => compareText(a.label, b.label));
    }, [games, libraryOptions]);

    /** Jogos do console escolhido (todos se `consoleId` for null). */
    const gamesOfConsole = useCallback(
        (consoleId) => consoleId == null ? games : games.filter(g => g.console?.id === consoleId),
        [games]
    );

    /** Quantos jogos se encaixam em cada opção de filtro (mesma regra da lista). */
    const countFilters = useCallback((consoleId) => {
        const base = gamesOfConsole(consoleId);
        return filterOptions.reduce((acc, opt) => {
            acc[opt.value] = base.filter(filterRule(opt.value)).length;
            return acc;
        }, {});
    }, [gamesOfConsole, filterOptions]);

    const filterCounts = useMemo(() => countFilters(consoleFilter), [countFilters, consoleFilter]);

    const filteredGames = useMemo(() => {
        const base = gamesOfConsole(consoleFilter);
        let result = filter === "all" ? base : base.filter(filterRule(filter));

        // apply search by name (debounced)
        if (debouncedQuery && debouncedQuery.trim().length > 0) {
            const q = debouncedQuery.trim().toLowerCase();
            result = result.filter(g => g.name.toLowerCase().includes(q));
        }

        // tempo de jogo desconhecido (null) vai para o fim nas ordenações por tempo
        const playtimeOf = g => g.sortKeys.playtime ?? -1;

        switch (sort) {
            case "recentPlaytime":
                result = [...result].sort((a, b) => {
                    const ar = a.sortKeys.recent || 0;
                    const br = b.sortKeys.recent || 0;
                    if (br !== ar) return br - ar;
                    return playtimeOf(b) - playtimeOf(a);
                });
                break;
            case "totalPlaytime":
                result = [...result].sort((a, b) => playtimeOf(b) - playtimeOf(a));
                break;
            case "name":
                result = [...result].sort((a, b) => compareText(a.title, b.title));
                break;
            case "progress":
                result = [...result].sort((a, b) => {
                    const aHas = a.total > 0 ? 1 : 0;
                    const bHas = b.total > 0 ? 1 : 0;
                    if (aHas !== bHas) return bHas - aHas;
                    return b.percent - a.percent;
                });
                break;
            default: break;
        }

        return result;
    }, [gamesOfConsole, consoleFilter, filter, sort, debouncedQuery]);

    // Na ordenação padrão, separa os recentes (vão num card com borda no
    // cabeçalho) do restante (vira a lista virtualizada).
    const recentBlock = useMemo(() => {
        if (sort !== "recentPlaytime") return null;
        const recent = filteredGames.filter(g => g.recent);
        const rest = filteredGames.filter(g => !g.recent);
        return { recent, rest };
    }, [filteredGames, sort]);

    // Separa os fixados (vão num card com borda no cabeçalho) do restante.
    const pinnedBlock = useMemo(() => {
        const pinned = filteredGames.filter(g => g.pinned);
        const rest = filteredGames.filter(g => !g.pinned);
        return { pinned, rest };
    }, [filteredGames]);

    /**
     * Dispara o reload completo da lista ao puxar para atualizar (pull-to-refresh).
     */
    const onRefresh = useCallback(async () => {
        setRefreshing(true);
        try {
            await reload();
        } finally {
            setRefreshing(false);
        }
    }, [reload]);

    // debounce search query
    useEffect(() => {
        // limpar a busca vale na hora
        const t = setTimeout(() => setDebouncedQuery(searchQuery), searchQuery ? 300 : 0);
        return () => clearTimeout(t);
    }, [searchQuery]);

    // ---------- UI ----------
    // Botão turbo dos cards de sincronização: liga/desliga mais jogos ao mesmo
    // tempo (só na Steam: o RA sincroniza em poucas chamadas)
    const turboButton = !libraryOptions.hasTurbo ? null : (
        <Pressable
            onPress={toggleTurbo}
            accessibilityRole="switch"
            accessibilityState={{ checked: turbo }}
            accessibilityLabel={tr("turboA11y")}
            hitSlop={{ top: 6, bottom: 6 }}
            style={({ pressed }) => [styles.turbo, turbo && styles.turboOn, { opacity: pressed ? 0.8 : 1 }]}
        >
            <Ionicons name={turbo ? "flash" : "flash-outline"} size={14} color={turbo ? COLORS.gold : COLORS.textSoft} />
            <AppText variant="muted" style={[styles.turboLabel, { color: turbo ? COLORS.gold : COLORS.textSoft }]}>
                {tr("turbo")}
            </AppText>
        </Pressable>
    );

    // Topo: a plataforma; com mais de uma conectada, tocar nela abre a troca
    const topBarTitle = {
        title: getPlatform(active).label,
        onTitlePress: platforms.length > 1 ? () => setPlatformVisible(true) : null,
    };
    const platformSheet = (
        <RadioSheet
            visible={platformVisible}
            onClose={() => setPlatformVisible(false)}
            title={tr("choosePlatform")}
            options={platforms.map(p => ({ value: p, label: getPlatform(p).label }))}
            selected={active}
            // fecha já: a troca pode cair na tela de primeira sincronização
            onSelect={(p) => { setPlatformVisible(false); setActive(p); }}
        />
    );

    // Primeira sincronização (banco ainda vazio): título, card de progresso e
    // linhas-esqueleto no lugar da lista (redesign, prancheta 13).
    if (loading && games.length === 0) {
        // progresso numérico só na Steam; no RA, só o indicador girando
        const pct = progress?.total ? (progress.current / progress.total) * 100 : 0;
        return (
            <View style={styles.screen}>
                <View style={[styles.header, { gap: 16 }]}>
                    <View style={{ gap: 2 }}>
                        <LibraryTopBar {...topBarTitle} />
                        <AppText variant="muted">{tr("firstSync")}</AppText>
                    </View>
                    <View style={styles.syncCard} accessibilityRole="progressbar" accessibilityLabel={tr("syncSearching")}>
                        <View style={styles.syncTop}>
                            <AppText variant="itemName" style={{ flex: 1 }}>{tr("syncSearching")}</AppText>
                            {progress?.total > 0 ? (
                                <AppText variant="muted" color={COLORS.accent} style={{ fontFamily: FONTS.bodySemibold }}>
                                    {tr("syncCount", { current: progress.current, total: progress.total })}
                                </AppText>
                            ) : (
                                <ActivityIndicator size="small" color={COLORS.accent} />
                            )}
                        </View>
                        {progress && <ProgressBar value={pct} height={6} />}
                        <View style={styles.syncTop}>
                            <AppText variant="muted" style={{ fontSize: 12, flex: 1 }}>{tr("syncHint")}</AppText>
                            {turboButton}
                        </View>
                    </View>
                    <View style={{ gap: 8 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                        {[0.6, 0.45, 0.7].map((w, i) => (
                            <View key={i} style={styles.skeletonRow}>
                                <View style={styles.skeletonCapsule} />
                                <View style={{ flex: 1, gap: 8 }}>
                                    <View style={[styles.skeletonLine, { width: `${w * 100}%` }]} />
                                    <View style={[styles.skeletonLine, { height: 6 }]} />
                                </View>
                            </View>
                        ))}
                    </View>
                </View>
                {platformSheet}
            </View>
        );
    }

    // ---------- blocos do topo da lista (redesign, prancheta 04) ----------
    // Seções do topo: fixados e jogados recentemente (só na ordenação padrão)
    const pinnedRows = pinnedBlock.pinned;
    const recentRows = recentBlock ? recentBlock.recent.filter(g => !g.pinned) : [];
    const listData = recentBlock ? recentBlock.rest.filter(g => !g.pinned) : pinnedBlock.rest;
    const hasTopBlocks = pinnedRows.length > 0 || recentRows.length > 0;

    const filterLabel = (value) => filterOptions.find(o => o.value === value)?.label ?? value;
    const sortLabel = sortOptions.find(o => o.value === sort)?.label ?? "";
    const completedCount = games.filter(isCompleted).length;

    // Filtros ligados, mostrados acima da lista com o X para tirar
    const activeFilters = [
        filter !== "all" && {
            key: "filter",
            label: `${filterLabel(filter)} ${filterCounts[filter] ?? 0}`,
            onClear: () => setFilter("all"),
        },
        consoleFilter != null && {
            key: "console",
            label: consoleOptions?.find(o => o.value === consoleFilter)?.label ?? tr("console"),
            onClear: () => setConsoleFilter(null),
        },
    ].filter(Boolean);

    const renderRow = (g) => {
        const card = (
            <GameCard
                key={g.key}
                game={g}
                navigation={navigation}
                onOpen={openGame}
                onLongPress={refreshGame}
                onTogglePin={togglePin}
                variant={viewMode}
                expanded={g.key === expandedKey}
                onToggleDetails={toggleDetails}
            />
        );
        // na grade, cada card ocupa meia largura (ver styles.sectionGrid)
        return viewMode === "grid" ? <View key={g.key} style={styles.gridCell}>{card}</View> : card;
    };
    // Seção do topo (fixados/recentes) no formato do modo atual
    const renderSection = (rows) => (
        <View style={viewMode === "grid" ? styles.sectionGrid : null}>{rows.map(renderRow)}</View>
    );

    return (
        <View style={styles.screen}>
            {/* Cabeçalho fixo: plataforma, atualizar recentes, filtros, abas, busca e ordenação */}
            <View style={styles.header}>
                <LibraryTopBar
                    {...topBarTitle}
                    refresh={{
                        onPress: () => refreshRecent(false),
                        busy: refreshingRecent,
                        // desativado durante a sincronização completa, que já
                        // atualiza tudo (inclusive os recentes)
                        disabled: syncing,
                        label: tr("refreshRecentGames"),
                    }}
                    onOpenFilters={() => setSheetVisible(true)}
                    filtersActive={activeFilters.length > 0}
                    tabs={active === "ra" ? [
                        { key: "library", label: tr("myGames"), count: games.length },
                        { key: "wantToPlay", label: tr("wantToPlay"), count: wantToPlayCount },
                    ] : null}
                    tab="library"
                    onTab={() => navigation.navigate("RaWantToPlay")}
                />
                <GameSearchField value={searchQuery} onChange={setSearchQuery} />
                <View>
                    <SortLine
                        label={sortLabel}
                        dir={sort === "name" ? "asc" : "desc"}
                        onPress={() => setSortVisible(true)}
                        accessibilityLabel={tr("sortButton", { sort: sortLabel })}
                    >
                        {/* no RA, o total já está na aba */}
                        <Text style={styles.summary}>
                            {active === "ra"
                                ? tr("completedCount", { n: completedCount })
                                : tr("librarySubtitle", { count: games.length, completed: completedCount })}
                        </Text>
                    </SortLine>
                    <ActiveFilters items={activeFilters} />
                </View>
            </View>

            <PullToRefresh refreshing={refreshing} onRefresh={onRefresh} enabled={!syncing}>
                <FlashList
                    key={`${active}-${filter}-${sort}-${consoleFilter}-${debouncedQuery}-${!!recentBlock}-${pinnedBlock.pinned.length}-${viewMode}`}
                    numColumns={viewMode === "grid" ? 2 : 1}
                    ref={listRef}
                    data={listData}
                    keyExtractor={(item) => item.key}
                    renderItem={renderGameCard}
                    maintainVisibleContentPosition={{ disabled: true }}
                    contentContainerStyle={styles.listContent}
                    keyboardShouldPersistTaps="handled"
                    onScroll={(e) => {
                        setShowTopButton(e.nativeEvent.contentOffset.y > SCROLL_TOP_OFFSET);
                    }}
                    ListHeaderComponent={
                        <View style={styles.blocks}>
                            {!refreshing && syncing && (
                                <View style={styles.syncCard} accessibilityRole="progressbar">
                                    <View style={styles.syncTop}>
                                        <ActivityIndicator size="small" color={COLORS.accent} />
                                        <AppText variant="muted" style={{ flex: 1 }}>
                                            {progress
                                                ? tr("loadingGames", { current: progress.current, total: progress.total })
                                                : tr("raSyncing")}
                                        </AppText>
                                        {turboButton}
                                    </View>
                                    {progress && (
                                        <ProgressBar value={progress.total ? (progress.current / progress.total) * 100 : 0} />
                                    )}
                                </View>
                            )}

                            {pinnedRows.length > 0 && (
                                <View style={styles.section}>
                                    <AppText variant="label" color={COLORS.gold}>{tr("pinnedSeparator")}</AppText>
                                    {renderSection(pinnedRows)}
                                </View>
                            )}

                            {recentRows.length > 0 && (
                                <View style={styles.section}>
                                    <AppText variant="label">{tr("recentGamesSeparator")}</AppText>
                                    {renderSection(recentRows)}
                                </View>
                            )}

                            {hasTopBlocks && listData.length > 0 && (
                                <AppText variant="label" style={viewMode === "grid" ? { marginBottom: 10 } : null}>{tr("allGamesSeparator")}</AppText>
                            )}
                        </View>
                    }
                    ListEmptyComponent={
                        games.length === 0 ? (
                            <View style={styles.empty}>
                                <View style={styles.emptyIcon}>
                                    <Ionicons name="game-controller-outline" size={30} color={COLORS.accent} />
                                </View>
                                <AppText variant="subtitle" style={{ textAlign: "center" }}>{tr("noGamesTitle")}</AppText>
                                <AppText variant="muted" style={{ textAlign: "center", fontSize: 14, lineHeight: 21 }}>
                                    {active === "ra"
                                        ? (error === "key" ? tr("raKeyRevoked") : error ? tr("raConnectionError") : tr("raEmptyLibrary"))
                                        : tr("noGamesMessage")}
                                </AppText>
                                <Button
                                    label={tr("profileRetry")}
                                    onPress={onRefresh}
                                    loading={refreshing}
                                    style={{ marginTop: 8, paddingHorizontal: 28 }}
                                />
                                {/* ajuda: privacidade do perfil (Steam) ou o site do RA */}
                                <Pressable
                                    onPress={() => openLink(active === "ra" ? RA_SITE_URL : STEAM_PRIVACY_URL)}
                                    accessibilityRole="link"
                                    style={styles.helpLink}
                                >
                                    <AppText variant="muted" color={COLORS.accent} style={{ fontFamily: FONTS.bodySemibold, fontSize: 14 }}>
                                        {active === "ra" ? tr("raOpenSite") : tr("publicProfileHelp")}
                                    </AppText>
                                </Pressable>
                            </View>
                        ) : null
                    }
                />
            </PullToRefresh>

            {/* Voltar ao topo: aparece depois de rolar, acima da tab bar */}
            <ScrollTopButton visible={showTopButton} listRef={listRef} />

            <RadioSheet
                visible={sortVisible}
                onClose={() => setSortVisible(false)}
                title={tr("sortTitle")}
                options={sortOptions}
                selected={sort}
                onSelect={setSort}
            />
            {platformSheet}

            <FilterSortSheet
                visible={sheetVisible}
                onClose={() => setSheetVisible(false)}
                filterOptions={filterOptions}
                counts={filterCounts}
                computeCounts={countFilters}
                filter={filter}
                consoleOptions={consoleOptions}
                consoleValue={consoleFilter}
                toggles={libraryOptions.hasConsoleFilter ? [
                    { key: "hideHacks", label: tr("hideHacks"), value: settings.hideHacks, onChange: v => updateSettings({ hideHacks: v }) },
                    { key: "hideSubsets", label: tr("hideSubsets"), value: settings.hideSubsets, onChange: v => updateSettings({ hideSubsets: v }) },
                ] : null}
                onApply={({ filter: f, console: c }) => {
                    setFilter(f);
                    setConsoleFilter(c ?? null);
                }}
                top={(
                    // Modo de exibição: vale na hora
                    <View style={styles.section}>
                        <AppText variant="label">{tr("viewModeLabel")}</AppText>
                        <View style={styles.viewToggle} accessibilityRole="radiogroup" accessibilityLabel={tr("viewModeLabel")}>
                            {VIEW_MODE_OPTIONS.map(opt => {
                                const on = viewMode === opt.value;
                                return (
                                    <Pressable
                                        key={opt.value}
                                        onPress={() => setViewMode(opt.value)}
                                        accessibilityRole="radio"
                                        accessibilityState={{ checked: on }}
                                        accessibilityLabel={tr(opt.label)}
                                        style={[styles.viewOption, on && styles.viewOptionOn]}
                                    >
                                        <Ionicons name={opt.icon} size={18} color={on ? COLORS.accent : COLORS.textMuted} />
                                        <Text style={[styles.viewLabel, on && { color: COLORS.text }]} numberOfLines={1}>{tr(opt.short)}</Text>
                                    </Pressable>
                                );
                            })}
                        </View>
                    </View>
                )}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    screen: { flex: 1, backgroundColor: COLORS.bg },
    header: { paddingHorizontal: 20, paddingTop: 12, gap: 8 },
    summary: { fontFamily: FONTS.body, fontSize: 13, color: COLORS.textMuted },
    viewToggle: { flexDirection: "row", gap: 4, padding: 4, borderRadius: 14, backgroundColor: COLORS.bg },
    viewOption: { flex: 1, minHeight: 44, borderRadius: 10, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
    viewOptionOn: { backgroundColor: COLORS.border },
    viewLabel: { flexShrink: 1, fontFamily: FONTS.bodySemibold, fontSize: 13, color: COLORS.textSoft },
    // seções do topo na grade: 2 colunas com 10 px entre elas
    sectionGrid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
    gridCell: { width: "48.6%" },
    // espaço no fim para a lista não ficar atrás da tab bar flutuante
    listContent: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 110 },
    blocks: { gap: 16, paddingBottom: 4 },
    section: { gap: 10 },
    syncCard: {
        padding: 14,
        borderRadius: 16,
        backgroundColor: COLORS.surface,
        borderWidth: 1,
        borderColor: COLORS.borderSubtle,
        gap: 10,
    },
    syncTop: { flexDirection: "row", alignItems: "center", gap: 10 },
    // botão turbo: pílula pequena, dourada quando ligada
    turbo: {
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        height: 32,
        paddingHorizontal: 10,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: COLORS.border,
    },
    turboOn: { borderColor: COLORS.gold, backgroundColor: "rgba(255, 179, 0, 0.12)" },
    turboLabel: { fontFamily: FONTS.bodySemibold, fontSize: 12 },
    helpLink: { minHeight: 44, justifyContent: "center", paddingHorizontal: 8 },
    skeletonRow: { flexDirection: "row", alignItems: "center", gap: 12, padding: 10, borderRadius: 16, backgroundColor: COLORS.surface },
    skeletonCapsule: { width: 92, height: 34, borderRadius: 8, backgroundColor: COLORS.surface2 },
    skeletonLine: { height: 10, borderRadius: 5, backgroundColor: COLORS.surface2 },
    empty: { alignItems: "center", paddingVertical: 80, paddingHorizontal: 12, gap: 10 },
    emptyIcon: {
        width: 64,
        height: 64,
        borderRadius: 32,
        backgroundColor: COLORS.accentSoft,
        alignItems: "center",
        justifyContent: "center",
        marginBottom: 6,
    },
});
