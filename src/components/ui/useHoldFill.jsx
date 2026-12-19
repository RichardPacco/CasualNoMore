import { useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { COLORS } from "@/src/theme/colors";
import { withAlpha } from "@/src/theme/theme";

// espera antes de começar a encher (ms): um toque normal dura menos que
// isso, então só quem está segurando vê o fundo encher
const START_MS = 250;
// tempo do toque longo (ms): o fundo enche entre START_MS e este
const HOLD_MS = 500;

/**
 * Efeito de segurar: enquanto o dedo fica no card, um fundo na cor de
 * destaque enche da esquerda para a direita no tempo do toque longo; ao
 * disparar, um clarão rápido. Soltar antes esvazia.
 *
 * Uso: `const hold = useHoldFill(onLongPress, { delay, frame })`, espalhar
 * `hold.handlers` no Pressable e pôr `hold.fill` como primeiro filho (fica
 * por baixo do conteúdo). `frame`: posição e cantos da camada (padrão: o
 * card inteiro, cantos retos). Sem `onLongPress`, não faz nada.
 */
export default function useHoldFill(onLongPress, { delay = HOLD_MS, frame } = {}) {
    const hold = useRef(new Animated.Value(0)).current;
    const flash = useRef(new Animated.Value(0)).current;
    // o enchimento em andamento: soltar durante a espera tem que cancelar
    const filling = useRef(null);

    if (!onLongPress) return { handlers: {}, fill: null };

    const handlers = {
        delayLongPress: delay,
        onPressIn: () => {
            flash.setValue(0);
            // só começa a encher depois de um instante: toque rápido e início
            // de rolagem não piscam o card; ainda enche cheio no disparo
            filling.current = Animated.sequence([
                Animated.delay(START_MS),
                Animated.timing(hold, { toValue: 1, duration: delay - START_MS, easing: Easing.linear, useNativeDriver: true }),
            ]);
            filling.current.start();
        },
        onPressOut: () => {
            filling.current?.stop();
            Animated.timing(hold, { toValue: 0, duration: 150, useNativeDriver: true }).start();
        },
        onLongPress: (e) => {
            Animated.sequence([
                Animated.timing(flash, { toValue: 1, duration: 120, useNativeDriver: true }),
                Animated.timing(flash, { toValue: 0, duration: 380, useNativeDriver: true }),
            ]).start();
            onLongPress(e);
        },
    };

    const fill = (
        <View pointerEvents="none" style={[styles.frame, frame]}>
            <Animated.View style={[StyleSheet.absoluteFill, {
                backgroundColor: COLORS.accentSoft,
                transformOrigin: "left",
                transform: [{ scaleX: hold }],
            }]} />
            <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(COLORS.accent, 0.25), opacity: flash }]} />
        </View>
    );

    return { handlers, fill };
}

const styles = StyleSheet.create({
    frame: { ...StyleSheet.absoluteFillObject, overflow: "hidden" },
});
