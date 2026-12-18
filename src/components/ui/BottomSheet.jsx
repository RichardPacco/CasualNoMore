import { Ionicons } from "@expo/vector-icons";
import { useImperativeHandle, useLayoutEffect, useRef } from "react";
import { Animated, Modal, Pressable, StyleSheet, View } from "react-native";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { COLORS } from "@/src/theme/colors";
import { themedStyles } from "@/src/theme/theme";
import AppText from "./AppText";

const HIDDEN_OFFSET = 700; // deslocamento do painel fechado (fora da tela)

/**
 * Painel inferior base do redesign, num Modal: cobre a tela inteira (inclusive
 * capas e a tab bar), fundo escurecido, entrada e saída deslizando, alça,
 * título opcional com botão fechar. O botão voltar do Android fecha.
 *
 * Props: visible, onClose, title (opcional), children, maxHeight ("88%").
 * `ref.close()` fecha com animação (útil depois de uma ação dentro do painel).
 */
export default function BottomSheet({ ref, visible, onClose, title, maxHeight = "88%", children }) {
    const { t } = useLanguage();
    const anim = useRef(new Animated.Value(HIDDEN_OFFSET)).current;
    const backdrop = useRef(new Animated.Value(0)).current;
    const closingRef = useRef(false);

    // Ao abrir: painel fora da tela e fundo transparente, até a janela aparecer.
    // useLayoutEffect: roda antes de qualquer onShow, que não pode ser desfeito
    useLayoutEffect(() => {
        if (!visible) return;
        closingRef.current = false;
        anim.setValue(HIDDEN_OFFSET);
        backdrop.setValue(0);
    }, [visible, anim, backdrop]);

    /**
     * Entrada: só quando a janela do Modal já está na tela (onShow). Começar
     * antes fazia a animação correr com a janela ainda invisível: o painel
     * aparecia no meio do caminho e dava um salto (piscava).
     */
    const enter = () => {
        Animated.parallel([
            Animated.timing(anim, { toValue: 0, duration: 250, useNativeDriver: true }),
            Animated.timing(backdrop, { toValue: 1, duration: 200, useNativeDriver: true }),
        ]).start();
    };

    /** Fecha com animação de saída e chama onClose ao terminar. */
    const close = () => {
        if (closingRef.current) return;
        closingRef.current = true;
        Animated.parallel([
            Animated.timing(anim, { toValue: HIDDEN_OFFSET, duration: 200, useNativeDriver: true }),
            Animated.timing(backdrop, { toValue: 0, duration: 200, useNativeDriver: true }),
        ]).start(() => {
            closingRef.current = false;
            onClose();
        });
    };

    useImperativeHandle(ref, () => ({ close }));

    return (
        <Modal
            transparent
            visible={visible}
            animationType="none"
            statusBarTranslucent
            onShow={enter}
            onRequestClose={close}
        >
            <Animated.View style={[styles.backdrop, { opacity: backdrop }]}>
                <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel={t("close")} />
            </Animated.View>
            {/* a janela termina acima da barra do sistema (edgeToEdgeEnabled: false),
                e dentro do Modal os insets vêm zerados: só a margem fixa */}
            <Animated.View
                accessibilityViewIsModal
                style={[
                    styles.sheet,
                    { maxHeight, paddingBottom: 16, transform: [{ translateY: anim }] },
                ]}
            >
                <View style={styles.handle} />
                {title ? (
                    <View style={styles.header}>
                        <AppText variant="subtitle" style={{ flex: 1, fontSize: 22 }} numberOfLines={1}>{title}</AppText>
                        <Pressable
                            onPress={close}
                            accessibilityRole="button"
                            accessibilityLabel={t("close")}
                            style={styles.closeButton}
                        >
                            <Ionicons name="close" size={20} color={COLORS.textSoft} />
                        </Pressable>
                    </View>
                ) : null}
                {children}
            </Animated.View>
        </Modal>
    );
}

const styles = themedStyles(() => ({
    backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(3, 6, 10, 0.72)" },
    sheet: {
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
        gap: 18,
        elevation: 12,
    },
    handle: { alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: COLORS.border },
    header: { flexDirection: "row", alignItems: "center", gap: 12 },
    closeButton: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: COLORS.surface2,
        alignItems: "center",
        justifyContent: "center",
    },
}));
