import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, StyleSheet, View } from "react-native";
import { COLORS } from "@/src/theme/colors";

const SHINE_WIDTH = 60;
const GOLD_LIGHT = "#FFD866";

/**
 * Barra de progresso fina. `value` em % (0–100). Em 100% fica dourada
 * (jogo completo); senão usa a cor de destaque. `height` padrão 4.
 * `shine`: em 100%, degradê dourado com um reflexo de luz passando de tempos
 * em tempos (jogo completo na biblioteca). Some com "reduzir movimento".
 */
export default function ProgressBar({ value = 0, height = 4, color, shine = false, style }) {
    const pct = Math.max(0, Math.min(100, Number(value) || 0));
    const fill = color ?? (pct >= 100 ? COLORS.gold : COLORS.accent);
    const shiny = shine && pct >= 100 && !color;

    return (
        <View
            accessibilityRole="progressbar"
            accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}
            style={[{ height, borderRadius: height / 2, backgroundColor: COLORS.border, overflow: "hidden" }, style]}
        >
            {shiny ? <ShineFill /> : (
                <View style={{ width: `${pct}%`, height, borderRadius: height / 2, backgroundColor: fill }} />
            )}
        </View>
    );
}

/** Preenchimento dourado com o reflexo que atravessa a barra. */
function ShineFill() {
    const [width, setWidth] = useState(0);
    const [reduceMotion, setReduceMotion] = useState(false);
    const x = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        let alive = true;
        AccessibilityInfo.isReduceMotionEnabled?.().then(on => { if (alive) setReduceMotion(!!on); }).catch(() => { });
        return () => { alive = false; };
    }, []);

    useEffect(() => {
        if (!width || reduceMotion) return;
        x.setValue(0);
        // atravessa em 1,4 s e espera 1,6 s até a próxima passada
        const loop = Animated.loop(Animated.sequence([
            Animated.timing(x, { toValue: 1, duration: 1400, useNativeDriver: true }),
            Animated.delay(1600),
            Animated.timing(x, { toValue: 0, duration: 0, useNativeDriver: true }),
        ]));
        loop.start();
        return () => loop.stop();
    }, [x, width, reduceMotion]);

    return (
        <View style={StyleSheet.absoluteFill} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
            <LinearGradient
                colors={[COLORS.gold, GOLD_LIGHT, COLORS.gold]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={StyleSheet.absoluteFill}
            />
            {width > 0 && !reduceMotion && (
                <Animated.View
                    pointerEvents="none"
                    style={[styles.shine, {
                        transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [-SHINE_WIDTH, width] }) }],
                    }]}
                >
                    <LinearGradient
                        colors={["rgba(255,255,255,0)", "rgba(255,255,255,0.85)", "rgba(255,255,255,0)"]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={StyleSheet.absoluteFill}
                    />
                </Animated.View>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    shine: { position: "absolute", top: 0, bottom: 0, left: 0, width: SHINE_WIDTH },
});
