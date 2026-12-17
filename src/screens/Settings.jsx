import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Fragment, useCallback, useContext, useState } from "react";
import { ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import AboutModal from "@/src/components/AboutModal";
import AppUpdateRow from "@/src/components/AppUpdateRow";
import LanguageSelector from "@/src/components/LanguageSelector";
import { AppText } from "@/src/components/ui";
import Pressable from "@/src/components/ui/Pressable";
import { AuthContext } from "@/src/context/AuthContext";
import { useSettings } from "@/src/context/SettingsContext";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { COLORS, FONTS } from "@/src/theme/colors";

/**
 * Configurações do app, por seção: geral (idioma, tela ligada, links),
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
            <ScrollView contentContainerStyle={styles.content}>
                <AppText variant="title">{tr("tabSettings")}</AppText>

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

/** Grupo de opções com título, com uma linha fina entre elas. */
function Section({ title, children }) {
    const rows = [children].flat(2).filter(Boolean);
    return (
        <View style={styles.section}>
            <AppText variant="label">{title}</AppText>
            <View style={styles.card}>
                {rows.map((row, i) => (
                    <Fragment key={row.key ?? i}>
                        {i > 0 && <View style={styles.divider} />}
                        {row}
                    </Fragment>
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
                thumbColor={COLORS.text}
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

const styles = StyleSheet.create({
    screen: { flex: 1, backgroundColor: COLORS.bg },
    // espaço no fim para o conteúdo não ficar atrás da tab bar flutuante
    content: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 110, gap: 20 },
    section: { gap: 10 },
    card: { borderRadius: 20, backgroundColor: COLORS.surface, overflow: "hidden" },
    divider: { height: 1, backgroundColor: COLORS.borderSubtle },
    row: {
        minHeight: 56,
        paddingHorizontal: 16,
        paddingVertical: 8,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 10,
    },
    action: { justifyContent: "flex-start" },
    label: { flexShrink: 1, fontFamily: FONTS.bodySemibold, fontSize: 15, color: COLORS.text },
});
