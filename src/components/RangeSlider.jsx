import { useMemo, useRef, useState } from "react";
import { PanResponder, View } from "react-native";
import { COLORS } from "@/src/theme/colors";
import { themedStyles } from "@/src/theme/theme";

const THUMB = 28;

/**
 * Controle deslizante de faixa com duas alças, que param em pontos fixos
 * (`count` pontos, índices 0..count-1). `value` = [baixo, alto], sempre com
 * baixo < alto. Tocar ou arrastar move a alça mais próxima do dedo.
 * `onDragChange(true/false)`: para travar a rolagem da tela no arraste.
 * `labelOf(índice)`: texto de cada ponto, para o leitor de tela;
 * `thumbLabels` [baixo, alto]: nome de cada alça (ex.: "mínimo", "máximo").
 */
export default function RangeSlider({ count, value, onChange, onDragChange, labelOf, thumbLabels }) {
    const [width, setWidth] = useState(0);
    const trackRef = useRef(null);
    const originX = useRef(0);

    // os callbacks e o valor mudam a cada render; o PanResponder é criado uma vez
    const latest = useRef({});
    latest.current = { value, onChange, onDragChange, width };

    const responder = useMemo(() => {
        let active = null; // 0 = alça de baixo, 1 = de cima
        const indexAt = (pageX) => {
            const { width: w } = latest.current;
            const usable = Math.max(1, w - THUMB);
            const ratio = Math.min(1, Math.max(0, (pageX - originX.current - THUMB / 2) / usable));
            return Math.round(ratio * (count - 1));
        };
        const move = (pageX) => {
            const { value: [lo, hi], onChange: change } = latest.current;
            const i = indexAt(pageX);
            const next = active === 0 ? [Math.min(i, hi - 1), hi] : [lo, Math.max(i, lo + 1)];
            if (next[0] !== lo || next[1] !== hi) change(next);
        };
        const end = () => {
            active = null;
            latest.current.onDragChange?.(false);
        };
        return PanResponder.create({
            onStartShouldSetPanResponder: () => true,
            onMoveShouldSetPanResponder: () => true,
            onPanResponderTerminationRequest: () => false,
            // a rolagem nativa (ScrollView) não toma o gesto no meio do arraste
            onShouldBlockNativeResponder: () => true,
            onPanResponderGrant: (e) => {
                latest.current.onDragChange?.(true);
                const { value: [lo, hi] } = latest.current;
                const i = indexAt(e.nativeEvent.pageX);
                // a alça mais perto do dedo (no empate, a de baixo)
                active = Math.abs(i - lo) <= Math.abs(i - hi) ? 0 : 1;
                move(e.nativeEvent.pageX);
            },
            onPanResponderMove: (e) => move(e.nativeEvent.pageX),
            onPanResponderRelease: end,
            onPanResponderTerminate: end,
        });
    }, [count]);

    const usable = Math.max(0, width - THUMB);
    const xOf = (i) => (count > 1 ? (i / (count - 1)) * usable : 0);
    const [lo, hi] = value;

    /** Alça acessível: o leitor de tela ajusta com aumentar/diminuir. */
    const thumb = (which) => {
        const i = value[which];
        return (
            <View
                key={which}
                accessible
                accessibilityRole="adjustable"
                accessibilityLabel={thumbLabels?.[which]}
                accessibilityValue={{ text: labelOf?.(i) ?? String(i) }}
                accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
                onAccessibilityAction={(e) => {
                    const step = e.nativeEvent.actionName === "increment" ? 1 : -1;
                    const next = [...value];
                    next[which] = which === 0
                        ? Math.min(hi - 1, Math.max(0, lo + step))
                        : Math.max(lo + 1, Math.min(count - 1, hi + step));
                    onChange(next);
                }}
                style={[styles.thumb, { left: xOf(i) }]}
            />
        );
    };

    return (
        <View
            ref={trackRef}
            style={styles.area}
            onLayout={(e) => {
                setWidth(e.nativeEvent.layout.width);
                // posição na tela, para converter o toque (pageX) em índice
                trackRef.current?.measureInWindow((x) => { originX.current = x; });
            }}
            {...responder.panHandlers}
        >
            <View style={styles.track} />
            <View style={[styles.fill, { left: xOf(lo) + THUMB / 2, width: xOf(hi) - xOf(lo) }]} />
            {/* pontos de parada, discretos */}
            {width > 0 && Array.from({ length: count }, (_, i) => (
                <View key={i} style={[styles.tick, { left: xOf(i) + THUMB / 2 - 2 }, i >= lo && i <= hi && styles.tickOn]} />
            ))}
            {thumb(0)}
            {thumb(1)}
        </View>
    );
}

const styles = themedStyles(() => ({
    area: { height: 44, justifyContent: "center" },
    track: { position: "absolute", left: THUMB / 2, right: THUMB / 2, height: 4, borderRadius: 2, backgroundColor: COLORS.border },
    fill: { position: "absolute", height: 4, borderRadius: 2, backgroundColor: COLORS.accent },
    tick: { position: "absolute", width: 4, height: 4, borderRadius: 2, backgroundColor: COLORS.textMuted, opacity: 0.5 },
    tickOn: { backgroundColor: COLORS.onAccent, opacity: 0.6 },
    thumb: {
        position: "absolute",
        width: THUMB,
        height: THUMB,
        borderRadius: THUMB / 2,
        backgroundColor: COLORS.accent,
        borderWidth: 4,
        borderColor: COLORS.text,
        elevation: 3,
    },
}));
