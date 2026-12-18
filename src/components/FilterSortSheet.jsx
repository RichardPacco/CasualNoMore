import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, useState } from "react";
import { Animated, BackHandler, ScrollView, StyleSheet, Text, View } from "react-native";
import Pressable from "@/src/components/ui/Pressable";
import RangeSlider from "@/src/components/RangeSlider";
import { OptionRow, ToggleRow } from "@/src/components/SheetRows";
import { AppText, Button } from "@/src/components/ui";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { COLORS, FONTS } from "@/src/theme/colors";
import { themedStyles, withAlpha } from "@/src/theme/theme";
import { openOverlay } from "@/src/utils/overlayBar";

const HIDDEN_OFFSET = 700; // deslocamento do painel fechado (fora da tela)

/**
 * Painel inferior de filtros. As escolhas ficam num rascunho e só valem ao
 * tocar em "Ver N jogos"; "Limpar" volta para os padrões.
 *
 * Props: visible, onClose, filterOptions [{label,value}], counts {value: n},
 * filter, onApply({ filter, console }), defaultFilter, filterTitle (título da
 * seção de filtro).
 * Opcionais (biblioteca do RA):
 * - consoleOptions [{label,value,count}] + consoleValue: filtro de console,
 *   também no rascunho (null = todos);
 * - computeCounts(consoleId): contagens dos filtros para o console do
 *   rascunho (senão usa `counts`);
 * - range { title, count, value [baixo, alto], labelOf(índice), label([baixo, alto]) }:
 *   faixa num controle deslizante (ex.: tempo de mastery), também no rascunho;
 *   com ela, `computeTotal(consoleId, faixa)` dá o número de "Ver N jogos";
 * - toggles [{key,label,value,onChange}]: preferências que valem na hora
 *   (ex.: esconder hacks), fora do rascunho;
 * - top e extra: conteúdo da tela no
 *   começo e no fim do painel.
 */
export default function FilterSortSheet({
    visible,
    onClose,
    filterOptions,
    filterTitle,
    counts = {},
    filter,
    onApply,
    defaultFilter = "all",
    consoleOptions = null,
    consoleValue = null,
    computeCounts = null,
    toggles = null,
    range = null,
    computeTotal = null,
    top = null,
    extra = null,
}) {
    const { t } = useLanguage();
    const anim = useRef(new Animated.Value(HIDDEN_OFFSET)).current;
    const closingRef = useRef(false);

    const [draftFilter, setDraftFilter] = useState(filter);
    const [draftConsole, setDraftConsole] = useState(consoleValue);
    const [draftRange, setDraftRange] = useState(range?.value ?? null);
    // arrastar o controle deslizante não pode rolar o painel
    const [scrollEnabled, setScrollEnabled] = useState(true);

    // Esconde a tab bar enquanto o painel está aberto
    useEffect(() => {
        if (visible) return openOverlay();
    }, [visible]);

    // Ao abrir: rascunho = valores atuais, e anima a entrada
    useEffect(() => {
        if (!visible) return;
        setDraftFilter(filter);
        setDraftConsole(consoleValue);
        setDraftRange(range?.value ?? null);
        closingRef.current = false;
        anim.setValue(HIDDEN_OFFSET);
        Animated.timing(anim, { toValue: 0, duration: 250, useNativeDriver: true }).start();
        // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao abrir
    }, [visible]);

    /** Fecha com animação de saída e chama onClose ao terminar. */
    const close = () => {
        if (closingRef.current) return;
        closingRef.current = true;
        Animated.timing(anim, { toValue: HIDDEN_OFFSET, duration: 200, useNativeDriver: true }).start(() => {
            closingRef.current = false;
            onClose();
        });
    };

    // Botão voltar do Android fecha o painel em vez de sair da tela
    useEffect(() => {
        if (!visible) return;
        const sub = BackHandler.addEventListener("hardwareBackPress", () => {
            close();
            return true;
        });
        return () => sub.remove();
        // eslint-disable-next-line react-hooks/exhaustive-deps -- close usa refs
    }, [visible]);

    if (!visible) return null;

    const apply = () => {
        onApply({ filter: draftFilter, console: draftConsole, range: draftRange });
        close();
    };

    const reset = () => {
        setDraftFilter(defaultFilter);
        setDraftConsole(null);
        if (range) setDraftRange([0, range.count - 1]);
    };

    // contagens do console do rascunho, quando a tela sabe calculá-las
    const draftCounts = computeCounts ? computeCounts(draftConsole) : counts;
    const resultCount = range && computeTotal
        ? computeTotal(draftConsole, draftRange)
        : draftCounts[draftFilter] ?? 0;

    return (
        <>
            <Pressable style={styles.backdrop} onPress={close} accessibilityLabel={t("close")} />
            {/* a janela termina acima da barra do sistema (edgeToEdgeEnabled: false):
                somar insets.bottom deixava um vão vazio no fim do painel */}
            <Animated.View
                accessibilityViewIsModal
                style={[styles.sheet, { paddingBottom: 16, transform: [{ translateY: anim }] }]}
            >
                <View style={styles.handle} />

                <View style={styles.header}>
                    <AppText variant="subtitle" style={{ fontSize: 22 }}>{t("filtersTitle")}</AppText>
                    <Pressable
                        onPress={close}
                        accessibilityRole="button"
                        accessibilityLabel={t("close")}
                        style={styles.closeButton}
                    >
                        <Ionicons name="close" size={20} color={COLORS.textSoft} />
                    </Pressable>
                </View>

                <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 22 }} showsVerticalScrollIndicator={false} scrollEnabled={scrollEnabled}>
                    {top}

                    {range && draftRange && (
                        <View style={styles.section}>
                            <View style={styles.rangeHead}>
                                <AppText variant="label">{range.title}</AppText>
                                <Text style={styles.rangeValue}>{range.label(draftRange)}</Text>
                            </View>
                            <RangeSlider
                                count={range.count}
                                value={draftRange}
                                onChange={setDraftRange}
                                onDragChange={dragging => setScrollEnabled(!dragging)}
                                labelOf={range.labelOf}
                                thumbLabels={[`${range.title}, ${t("rangeMin")}`, `${range.title}, ${t("rangeMax")}`]}
                            />
                        </View>
                    )}

                    {filterOptions?.length > 0 && (
                        <View style={styles.section} accessibilityRole="radiogroup">
                            <AppText variant="label">{filterTitle ?? t("filterShowLabel")}</AppText>
                            <View>
                                {filterOptions.map(opt => (
                                    <OptionRow
                                        key={opt.value}
                                        label={opt.label}
                                        count={draftCounts[opt.value] ?? 0}
                                        on={draftFilter === opt.value}
                                        onPress={() => setDraftFilter(opt.value)}
                                    />
                                ))}
                            </View>
                        </View>
                    )}

                    {consoleOptions?.length > 0 && (
                        <View style={styles.section} accessibilityRole="radiogroup">
                            <AppText variant="label">{t("console")}</AppText>
                            <View>
                                {[{ value: null, label: t("allConsoles") }, ...consoleOptions].map(opt => (
                                    <OptionRow
                                        key={opt.value ?? "all"}
                                        compact
                                        label={opt.label}
                                        count={opt.count}
                                        on={draftConsole === opt.value}
                                        onPress={() => setDraftConsole(opt.value)}
                                    />
                                ))}
                            </View>
                        </View>
                    )}

                    {toggles?.length > 0 && (
                        <View>
                            {toggles.map(tg => <ToggleRow key={tg.key} label={tg.label} value={tg.value} onChange={tg.onChange} />)}
                        </View>
                    )}

                    {extra}
                </ScrollView>

                {/* Limpar em texto, como as ações das listas; o botão cheio só para aplicar */}
                <View style={styles.footer}>
                    <Pressable
                        onPress={reset}
                        accessibilityRole="button"
                        style={({ pressed }) => [styles.clear, { opacity: pressed ? 0.7 : 1 }]}
                    >
                        <Text style={styles.clearText}>{t("clear")}</Text>
                    </Pressable>
                    <Button label={t("filterApplyCount", { count: resultCount })} onPress={apply} style={{ flex: 1 }} />
                </View>
            </Animated.View>
        </>
    );
}

const styles = themedStyles(() => ({
    backdrop: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: withAlpha(COLORS.bg, 0.75),
        zIndex: 100,
    },
    sheet: {
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        maxHeight: "88%",
        backgroundColor: COLORS.surface,
        borderTopLeftRadius: 28,
        borderTopRightRadius: 28,
        borderTopWidth: 1,
        borderColor: COLORS.border,
        paddingHorizontal: 20,
        paddingTop: 10,
        gap: 14,
        zIndex: 101,
        elevation: 12,
    },
    handle: { alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: COLORS.border },
    header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    closeButton: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: COLORS.surface2,
        alignItems: "center",
        justifyContent: "center",
    },
    section: { gap: 2 },
    rangeHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
    rangeValue: { fontFamily: FONTS.bodySemibold, fontSize: 15, color: COLORS.accent },
    footer: { flexDirection: "row", alignItems: "center", gap: 16, paddingTop: 4 },
    clear: { minHeight: 48, paddingHorizontal: 8, justifyContent: "center" },
    clearText: { fontFamily: FONTS.bodySemibold, fontSize: 15, color: COLORS.accent },
}));
