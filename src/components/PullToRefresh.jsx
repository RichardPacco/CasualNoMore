import { useLanguage } from "@/src/i18n/LanguageContext";
import { COLORS, FONTS } from "@/src/theme/colors";
import { themedStyles } from "@/src/theme/theme";
import { cloneElement, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
    Easing, cancelAnimation, interpolate, runOnJS, useAnimatedStyle, useSharedValue,
    withRepeat, withSpring, withTiming,
} from "react-native-reanimated";

const MAX_PULL = 130;
const TRIGGER_PULL = 60;
// quanto a lista fica abaixada atualizando: só o espaço da barra e do "Atualizando..."
const HOLD_PULL = 40;

/**
 * Wrapper de pull-to-refresh com gesto customizado: arrasta a lista para baixo,
 * revelando no topo uma barra fina na cor de destaque que enche conforme o
 * puxão (cheia = solte para atualizar). Atualizando, um trecho corre de um
 * lado ao outro da barra, com "Atualizando..." embaixo.
 * Props: refreshing, onRefresh, children, style, enabled.
 */
export default function PullToRefresh({ refreshing, onRefresh, children, style, enabled = true }) {
    const { t } = useLanguage();
    const translateY = useSharedValue(0);
    const pulling = useSharedValue(false);
    const refreshShared = useSharedValue(refreshing);
    const [atTop, setAtTop] = useState(true);

    useEffect(() => {
        refreshShared.value = refreshing;
        if (!refreshing) {
            translateY.value = withSpring(0);
            pulling.value = false;
        }
    }, [refreshing, refreshShared, translateY, pulling]);

    /**
     * Gesto de pan que controla o arrasto da lista e dispara onRefresh ao soltar acima do limite.
     */
    const pan = Gesture.Pan()
        .enabled(enabled && atTop && !refreshing)
        .activeOffsetY([-100000, 10])
        .failOffsetX([-10, 10])
        .maxPointers(1)
        .onStart(() => {
            pulling.value = true;
        })
        .onUpdate((e) => {
            if (refreshShared.value) return;
            translateY.value = Math.max(0, Math.min(e.translationY * 0.5, MAX_PULL));
        })
        .onEnd(() => {
            if (translateY.value >= TRIGGER_PULL && !refreshShared.value) {
                refreshShared.value = true;
                translateY.value = HOLD_PULL;
                runOnJS(onRefresh)();
            } else {
                translateY.value = withSpring(0);
                pulling.value = false;
            }
        })
        .onFinalize(() => {
            if (!refreshShared.value) pulling.value = false;
        });

    const listStyle = useAnimatedStyle(() => ({
        transform: [{ translateY: translateY.value }],
    }));

    const spinnerStyle = useAnimatedStyle(() => ({
        opacity: pulling.value || refreshShared.value ? 1 : 0,
    }));

    return (
        <GestureDetector gesture={pan}>
            <View style={[{ flex: 1 }, style]}>
                <Animated.View
                    pointerEvents="none"
                    style={[
                        spinnerStyle,
                        {
                            position: "absolute",
                            top: 0,
                            left: 0,
                            right: 0,
                            alignItems: "center",
                            zIndex: 10,
                        },
                    ]}
                >
                    <PullBar translateY={translateY} refreshing={refreshing} />
                    {refreshing && <Text style={styles.label}>{t("pullToRefreshUpdating")}</Text>}
                </Animated.View>
                <Animated.View style={[{ flex: 1 }, listStyle]}>
                    {cloneElement(children, {
                        scrollEventThrottle: 16,
                        onScroll: (e) => {
                            setAtTop(e.nativeEvent.contentOffset.y <= 0);
                            if (children.props.onScroll) children.props.onScroll(e);
                        },
                    })}
                </Animated.View>
            </View>
        </GestureDetector>
    );
}

/** Barra do topo: enche com o puxão; atualizando, um trecho corre por ela. */
function PullBar({ translateY, refreshing }) {
    const [width, setWidth] = useState(0);
    const run = useSharedValue(0);

    useEffect(() => {
        if (refreshing) run.value = withRepeat(withTiming(1, { duration: 1000, easing: Easing.inOut(Easing.quad) }), -1);
        else {
            cancelAnimation(run);
            run.value = 0;
        }
    }, [refreshing, run]);

    const fill = useAnimatedStyle(() => ({
        opacity: refreshing ? 0 : 1,
        transform: [{ scaleX: Math.min(translateY.value / TRIGGER_PULL, 1) }],
    }));
    const segment = useAnimatedStyle(() => ({
        opacity: refreshing ? 1 : 0,
        transform: [{ translateX: interpolate(run.value, [0, 1], [-width * SEGMENT, width]) }],
    }));

    return (
        <View style={styles.track} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
            <Animated.View style={[styles.fill, fill]} />
            <Animated.View style={[styles.segment, segment]} />
        </View>
    );
}

// tamanho do trecho que corre, em fração da barra
const SEGMENT = 0.35;
const absoluteFill = { position: "absolute", top: 0, bottom: 0, left: 0, right: 0 };

const styles = themedStyles(() => ({
    track: { alignSelf: "stretch", marginHorizontal: 20, height: 3, borderRadius: 2, backgroundColor: COLORS.border, overflow: "hidden" },
    fill: { ...absoluteFill, backgroundColor: COLORS.accent, transformOrigin: "left" },
    segment: { position: "absolute", top: 0, bottom: 0, width: `${SEGMENT * 100}%`, borderRadius: 2, backgroundColor: COLORS.accent },
    label: { marginTop: 8, fontFamily: FONTS.bodySemibold, fontSize: 13, color: COLORS.accent },
}));
