import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef } from "react";
import { Animated, BackHandler, Dimensions, ScrollView, StyleSheet, View } from "react-native";
import Pressable from "@/src/components/ui/Pressable";
import { OptionRow } from "@/src/components/SheetRows";
import UnderlineTabs from "@/src/components/UnderlineTabs";
import { AppText } from "@/src/components/ui";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { COLORS } from "@/src/theme/colors";
import { themedStyles, withAlpha } from "@/src/theme/theme";
import { openOverlay } from "@/src/utils/overlayBar";

const HIDDEN_OFFSET = Dimensions.get("window").height; // deslocamento do painel fechado (fora da tela)

/**
 * Painel inferior de escolha única: título, botão fechar e uma opção por
 * linha (com divisória; a escolhida na cor de destaque, com check) e
 * contagem opcional. Escolher uma
 * opção aplica e fecha. O botão voltar do Android fecha o painel. A lista
 * rola quando não cabe na tela.
 * Props: visible, onClose, title, options [{label,value}], selected, onSelect, counts.
 *
 * Segunda escolha opcional (ex.: a direção de uma ordenação): `secondary` =
 * { title, options [{label,value,icon}], selected, onSelect }, mostrada como
 * abas sublinhadas embaixo da lista. Com ela, escolher aplica na
 * hora e o painel fica aberto (fecha no X, fora dele ou no voltar);
 * `optionsTitle` dá um título para a lista de cima.
 *
 * Várias escolhas: `multiple` (selected é um Set; tocar marca/desmarca e o
 * painel fica aberto). `extra`: algo acima da lista (ex.: "marcar todas").
 */
export default function RadioSheet({ visible, onClose, title, options, selected, onSelect, counts, optionsTitle, secondary, multiple = false, extra = null }) {
    const { t } = useLanguage();
    const anim = useRef(new Animated.Value(HIDDEN_OFFSET)).current;
    const closingRef = useRef(false);
    // sempre o onClose mais recente: o voltar do Android e a animação de saída
    // guardam o `close` de quando começaram, e o onClose de então pode estar
    // velho (ex.: escolhas feitas com o painel aberto)
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;

    // Esconde a tab bar enquanto o painel está aberto
    useEffect(() => {
        if (visible) return openOverlay();
    }, [visible]);

    useEffect(() => {
        if (visible) {
            closingRef.current = false;
            anim.setValue(HIDDEN_OFFSET);
            Animated.timing(anim, { toValue: 0, duration: 250, useNativeDriver: true }).start();
        }
    }, [visible, anim]);

    /** Fecha o painel com animação de saída e chama onClose ao terminar. */
    const close = () => {
        if (closingRef.current) return;
        closingRef.current = true;
        Animated.timing(anim, { toValue: HIDDEN_OFFSET, duration: 200, useNativeDriver: true }).start(({ finished }) => {
            closingRef.current = false;
            // interrompida = o painel já saiu da tela (a escolha trocou de tela)
            if (finished) onCloseRef.current();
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

    return (
        <>
            <Pressable style={styles.backdrop} onPress={close} accessibilityLabel={t("close")} />
            {/* a janela termina acima da barra do sistema (edgeToEdgeEnabled: false):
                somar insets.bottom deixava um vão vazio no fim do painel */}
            <Animated.View
                accessibilityViewIsModal
                style={[styles.sheet, { paddingBottom: 12, transform: [{ translateY: anim }] }]}
            >
                <View style={styles.handle} />
                <View style={styles.header}>
                    <AppText variant="subtitle" style={{ fontSize: 22 }}>{title}</AppText>
                    <Pressable
                        onPress={close}
                        accessibilityRole="button"
                        accessibilityLabel={t("close")}
                        style={styles.closeButton}
                    >
                        <Ionicons name="close" size={20} color={COLORS.textSoft} />
                    </Pressable>
                </View>

                {optionsTitle ? <AppText variant="label">{optionsTitle}</AppText> : null}
                {extra}
                <ScrollView style={styles.options} accessibilityRole={multiple ? undefined : "radiogroup"}>
                    {options.map((opt) => (
                        <OptionRow
                            key={opt.value}
                            label={opt.label}
                            count={counts ? counts[opt.value] : null}
                            on={multiple ? selected.has(opt.value) : selected === opt.value}
                            compact={options.length > 8}
                            role={multiple ? "checkbox" : "radio"}
                            onPress={() => {
                                onSelect(opt.value);
                                // com a segunda escolha (ou várias), o painel fica aberto
                                if (!secondary && !multiple) close();
                            }}
                        />
                    ))}
                </ScrollView>

                {secondary && (
                    <View style={{ gap: 4 }}>
                        <AppText variant="label">{secondary.title}</AppText>
                        <UnderlineTabs
                            stretch
                            tabs={secondary.options.map(o => ({ key: o.value, label: o.label, icon: o.icon }))}
                            value={secondary.selected}
                            onChange={secondary.onSelect}
                        />
                    </View>
                )}
            </Animated.View>
        </>
    );
}

const styles = themedStyles(() => ({
    backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: withAlpha(COLORS.bg, 0.75), zIndex: 100 },
    options: { flexGrow: 0, flexShrink: 1 },
    sheet: {
        maxHeight: "92%",
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: COLORS.surface,
        borderTopLeftRadius: 28,
        borderTopRightRadius: 28,
        borderTopWidth: 1,
        borderColor: COLORS.border,
        paddingHorizontal: 20,
        paddingTop: 10,
        gap: 12,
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
}));
