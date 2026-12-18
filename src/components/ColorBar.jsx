import { useMemo, useRef, useState } from "react";
import { PanResponder, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { COLORS } from "@/src/theme/colors";
import { hueColors, isLightScheme, themedStyles } from "@/src/theme/theme";

const STOPS = 36;
const TRACK = 28;
const THUMB = 36;

/**
 * Barra de cores: toque ou arraste na barra para escolher o tom (0–359, da
 * esquerda para a direita). As cores da barra já são as que o app vai usar
 * (hueColors). Enquanto arrasta, só o marcador muda (parado, mostra `color`,
 * a cor em uso); ao soltar, `onChange(tom)` aplica.
 * `onDragChange(true/false)`: para travar a rolagem da tela durante o arraste.
 * `hue` null: nenhum tom escolhido (ex.: cor neutra), sem marcador até tocar.
 */
export default function ColorBar({ hue, color: current, onChange, onDragChange, accessibilityLabel }) {
    const [width, setWidth] = useState(0);
    const [dragHue, setDragHue] = useState(null);
    const shown = dragHue ?? hue;
    // no fundo claro, a barra mostra os tons escuros que o app vai usar
    const light = isLightScheme();

    const stops = useMemo(() => Array.from({ length: STOPS + 1 }, (_, i) => {
        const h = (i * 359) / STOPS;
        return { offset: i / STOPS, color: hueColors(h, light).accent };
    }), [light]);

    // os callbacks e a largura mudam; o PanResponder é criado uma vez
    const latest = useRef({});
    latest.current = { onChange, onDragChange, width };

    const responder = useMemo(() => {
        // o marcador anda só na parte útil (meio marcador de folga nas pontas)
        const hueAt = (e) => {
            const usable = Math.max(1, latest.current.width - THUMB);
            const x = Math.min(Math.max(e.nativeEvent.locationX - THUMB / 2, 0), usable);
            return Math.round((x / usable) * 359);
        };
        let last = null;
        const end = (apply) => {
            latest.current.onDragChange?.(false);
            setDragHue(null);
            if (apply && last != null) latest.current.onChange?.(last);
            last = null;
        };
        return PanResponder.create({
            onStartShouldSetPanResponder: () => true,
            onMoveShouldSetPanResponder: () => true,
            onPanResponderTerminationRequest: () => false,
            // a rolagem nativa (ScrollView) não toma o gesto no meio do arraste
            onShouldBlockNativeResponder: () => true,
            onPanResponderGrant: (e) => {
                latest.current.onDragChange?.(true);
                last = hueAt(e);
                setDragHue(last);
            },
            onPanResponderMove: (e) => {
                last = hueAt(e);
                setDragHue(last);
            },
            onPanResponderRelease: () => end(true),
            onPanResponderTerminate: () => end(false),
        });
    }, []);

    const usable = Math.max(0, width - THUMB);
    const thumbLeft = ((shown ?? 0) / 359) * usable;
    // parado: a cor em uso (uma cor pronta pode ser diferente do tom da barra)
    const color = dragHue == null && current ? current : hueColors(shown, light).accent;

    return (
        <View
            style={styles.root}
            onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
            {...responder.panHandlers}
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={accessibilityLabel}
            accessibilityValue={shown == null ? undefined : { text: `${shown}°` }}
            accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
            onAccessibilityAction={(e) => {
                const step = e.nativeEvent.actionName === "increment" ? 15 : -15;
                onChange?.(((hue ?? 0) + step + 360) % 360);
            }}
        >
            {/* os filhos não recebem toque: as coordenadas vêm sempre desta View */}
            <View pointerEvents="none" style={styles.fill}>
                {width > 0 && (
                    <Svg width={width} height={TRACK} style={styles.track}>
                        <Defs>
                            <LinearGradient id="hues" x1="0" y1="0" x2="1" y2="0">
                                {stops.map(s => <Stop key={s.offset} offset={s.offset} stopColor={s.color} />)}
                            </LinearGradient>
                        </Defs>
                        <Rect x={0} y={0} width={width} height={TRACK} rx={TRACK / 2} fill="url(#hues)" />
                    </Svg>
                )}
                {width > 0 && shown != null && <View style={[styles.thumb, { left: thumbLeft, backgroundColor: color }]} />}
            </View>
        </View>
    );
}

const styles = themedStyles(() => ({
    // altura do marcador, com folga para o dedo
    root: { height: THUMB + 12, justifyContent: "center" },
    fill: { flex: 1, justifyContent: "center" },
    track: { position: "absolute", top: (THUMB + 12 - TRACK) / 2, left: 0 },
    thumb: {
        position: "absolute",
        top: 6,
        width: THUMB,
        height: THUMB,
        borderRadius: THUMB / 2,
        borderWidth: 4,
        borderColor: COLORS.text,
        elevation: 4,
    },
}));
