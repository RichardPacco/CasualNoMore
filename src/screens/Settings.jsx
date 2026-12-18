import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useCallback, useContext, useState } from "react";
import { ScrollView, Switch, Text, View } from "react-native";
import AboutModal from "@/src/components/AboutModal";
import AppUpdateRow from "@/src/components/AppUpdateRow";
import ColorBar from "@/src/components/ColorBar";
import LanguageSelector from "@/src/components/LanguageSelector";
import ScreenTitle from "@/src/components/ScreenTitle";
import { AppText } from "@/src/components/ui";
import Pressable from "@/src/components/ui/Pressable";
import { AuthContext } from "@/src/context/AuthContext";
import { useSettings } from "@/src/context/SettingsContext";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { COLORS, FONTS } from "@/src/theme/colors";
import { ACCENTS, accentColors, BACKGROUNDS, DEFAULT_SCHEME, hueOf, isLightScheme, themedStyles, useAppScheme } from "@/src/theme/theme";

/**
 * Configurações do app, por seção: aparência (cor de destaque e fundo, as
 * opções vêm de theme.js), geral (idioma, tela ligada, links),
 * biblioteca (barras de progresso), contas e aplicativo (atualização, sobre).
 * Em contas: conectar a plataforma que falta (abre o login no modo
 * "adicionar"), desconectar uma delas (com as duas conectadas) e "Sair", que
 * desconecta todas (as abas então voltam para o login). As keys continuam
 * salvas para o próximo login.
 */
export default function Settings() {
    const router = useRouter();
    const { accounts, disconnect } = useContext(AuthContext);
    const { settings, updateSettings } = useSettings();
    const { t: tr } = useLanguage();
    const [aboutVisible, setAboutVisible] = useState(false);
    const { scheme, setScheme } = useAppScheme();
    // a troca remonta as telas; depois, volta para cá
    const pickScheme = (part) => setScheme(part, { returnTo: "/(tabs)/SettingsStack" });
    // cor pronta: o marcador da barra fica no tom dela
    const barHue = scheme.accent === "white" ? null : typeof scheme.accent === "number" ? scheme.accent : hueOf(ACCENTS[scheme.accent].accent);
    // nome da cor: a branca vira "Preto" no fundo claro (lá ela é escura)
    const preset = ACCENTS[scheme.accent];
    const accentName = !preset ? tr("accentCustom")
        : tr(isLightScheme() && preset.lightLabel ? preset.lightLabel : preset.label);
    const isDefaultScheme = scheme.accent === DEFAULT_SCHEME.accent && scheme.background === DEFAULT_SCHEME.background;
    // arrastar na barra não pode rolar a tela
    const [scrollEnabled, setScrollEnabled] = useState(true);

    const platforms = [["steam", tr("platformSteam")], ["ra", tr("platformRa")]];
    const bothConnected = !!accounts.steam && !!accounts.ra;

    /** Sai de todas as plataformas. */
    const logout = useCallback(async () => {
        await disconnect("steam");
        await disconnect("ra");
    }, [disconnect]);

    const toggle = (key) => (
        <ToggleRow label={tr(key)} value={!!settings[key]} onChange={v => updateSettings({ [key]: v })} />
    );

    return (
        <View style={styles.screen}>
            {/* Título fixo, fora da rolagem, como o topo da biblioteca */}
            <ScreenTitle>{tr("tabSettings")}</ScreenTitle>
            <ScrollView contentContainerStyle={styles.content} scrollEnabled={scrollEnabled}>

                <Section title={tr("settingsAppearance")}>
                    <View style={styles.block}>
                        <View style={styles.blockHead}>
                            <Text style={styles.label}>{tr("accentColor")}</Text>
                            <Text style={styles.value}>{accentName}</Text>
                        </View>
                        <View style={styles.colorRow}>
                            <View style={styles.colorBar}>
                                <ColorBar
                                    hue={barHue}
                                    color={COLORS.accent}
                                    onChange={hue => pickScheme({ accent: hue })}
                                    onDragChange={dragging => setScrollEnabled(!dragging)}
                                    accessibilityLabel={tr("accentColor")}
                                />
                            </View>
                            {/* cor neutra: branco (preto no fundo claro), fora da barra de tons */}
                            <Pressable
                                onPress={() => pickScheme({ accent: "white" })}
                                accessibilityRole="button"
                                accessibilityLabel={tr(isLightScheme() ? ACCENTS.white.lightLabel : ACCENTS.white.label)}
                                accessibilityState={{ selected: scheme.accent === "white" }}
                                style={({ pressed }) => [
                                    styles.whiteSwatch,
                                    scheme.accent === "white" && styles.whiteSwatchOn,
                                    { opacity: pressed ? 0.8 : 1 },
                                ]}
                            >
                                <View style={[styles.whiteDot, { backgroundColor: isLightScheme() ? ACCENTS.white.light.accent : ACCENTS.white.accent }]} />
                            </Pressable>
                        </View>
                        <Text style={styles.hint}>{tr("colorBarHint")}</Text>
                    </View>
                    <View style={styles.block}>
                        <Text style={styles.label}>{tr("backgroundColor")}</Text>
                        <View style={styles.tiles} accessibilityRole="radiogroup" accessibilityLabel={tr("backgroundColor")}>
                            {Object.entries(BACKGROUNDS).map(([id, bg]) => {
                                const on = scheme.background === id;
                                return (
                                    <Pressable
                                        key={id}
                                        onPress={() => pickScheme({ background: id })}
                                        accessibilityRole="radio"
                                        accessibilityState={{ checked: on }}
                                        accessibilityLabel={tr(bg.label)}
                                        style={styles.tileButton}
                                    >
                                        {/* miniatura: o fundo, um cartão e a cor de destaque atual */}
                                        <View style={[styles.tile, { backgroundColor: bg.bg, borderColor: on ? COLORS.text : bg.border }]}>
                                            <View style={[styles.tileCard, { backgroundColor: bg.surface2 }]}>
                                                {/* a cor de destaque como ela fica neste fundo (no claro ela escurece) */}
                                                <View style={[styles.tileDot, { backgroundColor: accentColors(scheme.accent, !!bg.light).accent }]} />
                                            </View>
                                        </View>
                                        <Text style={[styles.tileLabel, on && { color: COLORS.text }]} numberOfLines={1}>{tr(bg.label)}</Text>
                                    </Pressable>
                                );
                            })}
                        </View>
                    </View>
                    {/* só aparece quando algo mudou */}
                    {!isDefaultScheme && (
                        <Pressable
                            onPress={() => pickScheme({ ...DEFAULT_SCHEME })}
                            accessibilityRole="button"
                            style={({ pressed }) => [styles.restore, { opacity: pressed ? 0.7 : 1 }]}
                        >
                            <Ionicons name="refresh" size={16} color={COLORS.accent} />
                            <Text style={styles.restoreText}>{tr("restoreDefaultColors")}</Text>
                        </Pressable>
                    )}
                </Section>

                <Section title={tr("settingsGeneral")}>
                    <View style={styles.row}>
                        <Text style={styles.label}>{tr("languageLabel")}</Text>
                        <LanguageSelector inset />
                    </View>
                    {/* vale para o app inteiro (expo-keep-awake) */}
                    {toggle("keepAwake")}
                    {/* navegador interno ou o do celular (Steam: sempre no app dela) */}
                    {toggle("inAppBrowser")}
                </Section>

                <Section title={tr("settingsLibrary")}>
                    {toggle("progressBars")}
                </Section>

                <Section title={tr("settingsAccounts")}>
                    {platforms.filter(([id]) => !accounts[id]).map(([id, name]) => (
                        <ActionRow
                            key={`connect-${id}`}
                            icon="add-circle-outline"
                            color={COLORS.accent}
                            label={tr("connectPlatform", { platform: name })}
                            onPress={() => router.push({ pathname: "/(auth)/login", params: { platform: id, mode: "add" } })}
                        />
                    ))}
                    {bothConnected && platforms.map(([id, name]) => (
                        <ActionRow
                            key={`disconnect-${id}`}
                            icon="remove-circle-outline"
                            color={COLORS.textSoft}
                            label={tr("disconnectPlatform", { platform: name })}
                            onPress={() => disconnect(id)}
                        />
                    ))}
                    <ActionRow icon="log-out-outline" color={COLORS.danger} label={tr("logout")} onPress={logout} />
                </Section>

                <Section title={tr("settingsApp")}>
                    {/* Atualização pelas releases do GitHub (Android) */}
                    <AppUpdateRow style={[styles.row, { gap: 10 }]} labelStyle={styles.label} />
                    <Pressable
                        onPress={() => setAboutVisible(true)}
                        accessibilityRole="button"
                        style={({ pressed }) => [styles.row, { opacity: pressed ? 0.8 : 1 }]}
                    >
                        <Text style={styles.label}>{tr("aboutApp")}</Text>
                        <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
                    </Pressable>
                </Section>
            </ScrollView>

            <AboutModal visible={aboutVisible} onClose={() => setAboutVisible(false)} />
        </View>
    );
}

/** Grupo de opções com título: linhas com divisória, como as listas (sem cartão). */
function Section({ title, children }) {
    const rows = [children].flat(2).filter(Boolean);
    return (
        <View style={styles.section}>
            <AppText variant="label">{title}</AppText>
            <View>
                {rows.map((row, i) => (
                    <View key={row.key ?? i} style={styles.divided}>{row}</View>
                ))}
            </View>
        </View>
    );
}

/** Opção de ligar/desligar. */
function ToggleRow({ label, value, onChange }) {
    return (
        <View style={styles.row}>
            <Text style={styles.label}>{label}</Text>
            <Switch
                value={value}
                onValueChange={onChange}
                accessibilityLabel={label}
                trackColor={{ false: COLORS.border, true: COLORS.accent }}
                thumbColor={COLORS.switchThumb}
            />
        </View>
    );
}

/** Ação com ícone (conectar, desconectar, sair). */
function ActionRow({ icon, color, label, onPress }) {
    return (
        <Pressable
            onPress={onPress}
            accessibilityRole="button"
            style={({ pressed }) => [styles.row, styles.action, { opacity: pressed ? 0.8 : 1 }]}
        >
            <Ionicons name={icon} size={18} color={color} />
            <Text style={[styles.label, { color }]}>{label}</Text>
        </Pressable>
    );
}

const styles = themedStyles(() => ({
    screen: { flex: 1, backgroundColor: COLORS.bg },
    // espaço no fim para o conteúdo não ficar atrás da tab bar flutuante
    content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 110, gap: 24 },
    section: { gap: 4 },
    divided: { borderBottomWidth: 1, borderBottomColor: COLORS.borderSubtle },
    row: {
        minHeight: 56,
        paddingVertical: 8,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 10,
    },
    action: { justifyContent: "flex-start" },
    block: { paddingVertical: 14, gap: 12 },
    blockHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
    value: { fontFamily: FONTS.bodyMedium, fontSize: 14, color: COLORS.textMuted },
    colorRow: { flexDirection: "row", alignItems: "center", gap: 14, paddingTop: 4 },
    colorBar: { flex: 1 },
    // bolinha da cor neutra; o anel marca quando ela está escolhida
    whiteSwatch: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "transparent" },
    whiteSwatchOn: { borderColor: COLORS.text },
    whiteDot: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: COLORS.border },
    restore: { alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, paddingHorizontal: 12 },
    restoreText: { fontFamily: FONTS.bodySemibold, fontSize: 14, color: COLORS.accent },
    hint: { fontFamily: FONTS.body, fontSize: 12, color: COLORS.textMuted, textAlign: "center" },
    tileLabel: { fontFamily: FONTS.bodyMedium, fontSize: 12, color: COLORS.textMuted },
    // 4 por linha, dividindo a largura toda
    tiles: { flexDirection: "row", flexWrap: "wrap", columnGap: 10, rowGap: 14 },
    tileButton: { flexGrow: 1, flexBasis: "22%", alignItems: "center", gap: 6 },
    tile: { width: "100%", height: 52, borderRadius: 12, borderWidth: 2, padding: 6, justifyContent: "flex-end" },
    tileCard: { height: 14, borderRadius: 4, justifyContent: "center", paddingHorizontal: 4 },
    tileDot: { width: 6, height: 6, borderRadius: 3 },
    label: { flexShrink: 1, fontFamily: FONTS.bodySemibold, fontSize: 15, color: COLORS.text },
}));
