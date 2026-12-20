import Ionicons from "@expo/vector-icons/Ionicons";
import * as NavigationBar from "expo-navigation-bar";
import { Tabs, useRouter } from "expo-router";
import { useContext, useEffect, useSyncExternalStore } from "react";
import { StatusBar, Text, View } from "react-native";
import HltbBridge from "@/src/components/HltbBridge";
import Pressable from "@/src/components/ui/Pressable";
import '../globals.css';
import { AuthContext } from "@/src/context/AuthContext";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { COLORS, FONTS } from "@/src/theme/colors";
import { isLightScheme, themedStyles } from "@/src/theme/theme";
import { onThrottled } from "@/src/utils/downloadSpeed";
import { getOverlayOpen, subscribeOverlay } from "@/src/utils/overlayBar";
import { showToast } from "@/src/utils/toast";

// Ícones de cada aba: [ativo, inativo]
const TAB_ICONS = {
    GameStack: ["game-controller", "game-controller-outline"],
    FriendsStack: ["people", "people-outline"],
    ProfileStack: ["person-circle", "person-circle-outline"],
    SettingsStack: ["settings", "settings-outline"],
};

/**
 * Tab bar flutuante do redesign (prancheta 04): pílula sobre o conteúdo; a aba
 * ativa mostra ícone + nome num fundo azul suave, as outras só o ícone.
 * Some quando um overlay pede (ex.: menu de contexto aberto).
 */
function FloatingTabBar({ state, descriptors, navigation, hidden }) {
    if (hidden) return null;

    return (
        <View style={styles.bar} accessibilityRole="tablist">
            {state.routes.map((route, index) => {
                const focused = state.index === index;
                const { options } = descriptors[route.key];
                const label = options.title ?? route.name;
                const [activeIcon, idleIcon] = TAB_ICONS[route.name] ?? ["ellipse", "ellipse-outline"];

                const onPress = () => {
                    const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
                    if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
                };
                const onLongPress = () => navigation.emit({ type: "tabLongPress", target: route.key });

                return (
                    <Pressable
                        key={route.key}
                        onPress={onPress}
                        onLongPress={onLongPress}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: focused }}
                        accessibilityLabel={label}
                        style={({ pressed }) => [
                            styles.tab,
                            focused && styles.tabActive,
                            { opacity: pressed ? 0.75 : 1 },
                        ]}
                    >
                        <Ionicons
                            name={focused ? activeIcon : idleIcon}
                            size={focused ? 20 : 22}
                            color={focused ? COLORS.accent : COLORS.textMuted}
                        />
                        {focused && <Text style={styles.tabLabel}>{label}</Text>}
                    </Pressable>
                );
            })}
        </View>
    );
}

/**
 * Layout de abas: GameStack, FriendsStack, ProfileStack e SettingsStack, tema
 * escuro e tab bar flutuante. Sem nenhuma plataforma conectada (saiu), volta
 * para o login.
 */
export default function TabsLayout() {
    const { t } = useLanguage();
    const overlayOpen = useSyncExternalStore(subscribeOverlay, getOverlayOpen);

    const router = useRouter();
    const { accounts, loading } = useContext(AuthContext);
    // não depende da API key em memória
    const hasAccount = !!accounts.steam || !!accounts.ra;
    useEffect(() => {
        if (!loading && !hasAccount) router.replace("/(auth)/login");
    }, [loading, hasAccount, router]);

    // ícones da barra do sistema: escuros no fundo claro (a troca de esquema
    // remonta esta tela, então basta ao montar)
    useEffect(() => {
        Promise.resolve(NavigationBar.setButtonStyleAsync(isLightScheme() ? "dark" : "light")).catch(() => { });
    }, []);

    // a Steam respondeu 429: a velocidade de download voltou para o normal
    useEffect(() => onThrottled(() => showToast(t("speedThrottled"), "warning")), [t]);

    return (
        <View style={{ flex: 1, backgroundColor: COLORS.bg }}>
            <StatusBar barStyle={isLightScheme() ? "dark-content" : "light-content"} backgroundColor={COLORS.bg} />
            <Tabs
                tabBar={(props) => <FloatingTabBar {...props} hidden={overlayOpen} />}
                screenOptions={{
                    headerShown: false,
                    animation: "shift",
                    sceneStyle: { backgroundColor: COLORS.bg },
                }}
            >
                <Tabs.Screen name="GameStack" options={{ title: t("tabGames") }} />
                <Tabs.Screen name="FriendsStack" options={{ title: t("tabFriends") }} />
                <Tabs.Screen name="ProfileStack" options={{ title: t("tabProfile") }} />
                <Tabs.Screen name="SettingsStack" options={{ title: t("tabSettings") }} />
            </Tabs>
            {/* navegador escondido da busca do HowLongToBeat (só aparece com buscas) */}
            <HltbBridge />
        </View>
    );
}

const styles = themedStyles(() => ({
    bar: {
        position: "absolute",
        left: 20,
        right: 20,
        bottom: 20,
        height: 64,
        borderRadius: 32,
        backgroundColor: COLORS.tabBar,
        borderWidth: 1,
        borderColor: COLORS.border,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-around",
        paddingHorizontal: 8,
        elevation: 10,
        shadowColor: "#000",
        shadowOpacity: 0.3,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 4 },
    },
    tab: {
        minWidth: 44,
        height: 44,
        borderRadius: 22,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        paddingHorizontal: 12,
    },
    tabActive: { backgroundColor: COLORS.accentSoft, paddingHorizontal: 16 },
    tabLabel: { fontFamily: FONTS.bodySemibold, fontSize: 13, color: COLORS.accent },
}));
