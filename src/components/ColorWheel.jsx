import { useMemo, useRef, useState } from "react";
import { PanResponder, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { COLORS } from "@/src/theme/colors";
import { hueColors, isLightScheme, themedStyles } from "@/src/theme/theme";

const SEGMENTS = 72;
const RING = 30;

/** Ponto do círculo de raio `r` no tom `hue` (0 no topo, sentido horário). */
function point(c, r, hue) {
    const a = (hue * Math.PI) / 180;
    return [c + r * Math.sin(a), c - r * Math.cos(a)];
}

/** Fatia do anel entre dois tons. */
function arc(c, outer, inner, from, to) {
    const [x1, y1] = point(c, outer, from);
    const [x2, y2] = point(c, outer, to);
    const [x3, y3] = point(c, inner, to);
    const [x4, y4] = point(c, inner, from);
    return `M${x1} ${y1}A${outer} ${outer} 0 0 1 ${x2} ${y2}L${x3} ${y3}A${inner} ${inner} 0 0 0 ${x4} ${y4}Z`;
}

/**
 * Roda de cores: toque ou arraste no anel para escolher o tom. As cores do
 * anel já são as que o app vai usar (hueColors). Enquanto arrasta, só o
 * centro e o marcador mudam (parados, mostram `color`, a cor em uso); ao soltar, `onChange(tom)` aplica.
 * `onDragChange(true/false)`: para travar a rolagem da tela durante o arraste.
 */
export default function ColorWheel({ hue, color: current, size = 200, onChange, onDragChange, accessibilityLabel }) {
    const [dragHue, setDragHue] = useState(null);
    const shown = dragHue ?? hue;
    const c = size / 2;
    // no fundo claro, o anel mostra os tons escuros que o app vai usar
    const light = isLightScheme();
    const inner = c - RING;

    // o anel só depende do tamanho: monta uma vez
    const slices = useMemo(() => Array.from({ length: SEGMENTS }, (_, i) => {
        const from = (i * 360) / SEGMENTS;
        // um pouco de sobra para não aparecer fresta entre as fatias
        return { d: arc(c, c, inner, from, from + 360 / SEGMENTS + 0.6), fill: hueColors(from + 180 / SEGMENTS, light).accent };
    }), [c, inner, light]);

    // os callbacks mudam a cada render; o PanResponder é criado uma vez
    const latest = useRef({});
    latest.current = { onChange, onDragChange };

    const responder = useMemo(() => {
        const hueAt = (e) => {
            const x = e.nativeEvent.locationX - c;
            const y = e.nativeEvent.locationY - c;
            return Math.round(((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360);
        };
        // só o anel (com folga para o dedo) responde; o centro não
        const onRing = (e) => {
            const dist = Math.hypot(e.nativeEvent.locationX - c, e.nativeEvent.locationY - c);
            return dist >= inner - 16 && dist <= c + 8;
        };
        let last = null;
        const end = (apply) => {
            latest.current.onDragChange?.(false);
            setDragHue(null);
            if (apply && last != null) latest.current.onChange?.(last);
            last = null;
        };
        return PanResponder.create({
            onStartShouldSetPanResponder: onRing,
            onMoveShouldSetPanResponder: () => false,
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
    }, [c, inner]);

    const [tx, ty] = point(c, c - RING / 2, shown);
    // parado: a cor em uso (uma cor pronta pode ser diferente do tom da roda)
    const color = dragHue == null && current ? current : hueColors(shown, light).accent;

    return (
        <View
            style={{ width: size, height: size }}
            {...responder.panHandlers}
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={accessibilityLabel}
            accessibilityValue={{ text: `${shown}°` }}
            accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
            onAccessibilityAction={(e) => {
                const step = e.nativeEvent.actionName === "increment" ? 15 : -15;
                onChange?.((hue + step + 360) % 360);
            }}
        >
            {/* os filhos não recebem toque: as coordenadas vêm sempre desta View */}
            <View pointerEvents="none" style={{ width: size, height: size }}>
                <Svg width={size} height={size}>
                    {slices.map((s, i) => <Path key={i} d={s.d} fill={s.fill} />)}
                </Svg>
                <View style={[styles.center, { left: RING + 14, top: RING + 14, width: size - 2 * (RING + 14), height: size - 2 * (RING + 14), borderRadius: c, backgroundColor: color }]} />
                <View style={[styles.thumb, { left: tx - 17, top: ty - 17, backgroundColor: color }]} />
            </View>
        </View>
    );
}

const styles = themedStyles(() => ({
    center: { position: "absolute", borderWidth: 4, borderColor: COLORS.surface2 },
    thumb: {
        position: "absolute",
        width: 34,
        height: 34,
        borderRadius: 17,
        borderWidth: 4,
        borderColor: COLORS.text,
        elevation: 4,
    },
}));
