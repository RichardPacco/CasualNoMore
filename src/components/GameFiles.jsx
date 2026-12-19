import { Platform, Text, View } from "react-native";
import { DetailSection, LinkRow } from "@/src/components/DetailRows";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { COLORS, FONTS } from "@/src/theme/colors";
import { themedStyles, withAlpha } from "@/src/theme/theme";
import { openLink } from "@/src/utils/openLink";

/**
 * Seção "Arquivos compatíveis" da aba Detalhes do RA: as ROMs que o set
 * aceita (GetGameHashes), com o nome do arquivo, as etiquetas (redump,
 * nointro...), o MD5 e, quando há, o link do patch (tradução, hack).
 * Sem arquivos (ou busca que falhou) não aparece. `files`: de toHashes.
 */
export default function GameFiles({ files }) {
    const { t: tr } = useLanguage();
    if (!Array.isArray(files) || files.length === 0) return null;

    return (
        <DetailSection title={tr("gameFiles")}>
            {files.map((file, index) => (
                <View key={`${file.md5}-${index}`} style={styles.file}>
                    <View
                        style={styles.texts}
                        accessible
                        accessibilityLabel={[file.name, file.labels.join(", "), `MD5 ${file.md5}`].filter(Boolean).join(", ")}
                    >
                        {!!file.name && <Text style={styles.name}>{file.name}</Text>}
                        {file.labels.length > 0 && (
                            <View style={styles.labels}>
                                {file.labels.map(label => (
                                    <Text key={label} style={styles.label}>{label}</Text>
                                ))}
                            </View>
                        )}
                        {!!file.md5 && <Text style={styles.md5}>MD5 {file.md5}</Text>}
                    </View>
                    {file.patchUrl && (
                        <LinkRow icon="construct-outline" label={tr("gameFilePatch")} onPress={() => openLink(file.patchUrl)} />
                    )}
                </View>
            ))}
        </DetailSection>
    );
}

const styles = themedStyles(() => ({
    file: { paddingVertical: 12, gap: 6, borderBottomWidth: 1, borderBottomColor: COLORS.borderSubtle },
    texts: { gap: 6 },
    name: { fontFamily: FONTS.bodySemibold, fontSize: 14, color: COLORS.text },
    labels: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    label: {
        fontFamily: FONTS.bodySemibold, fontSize: 11, color: COLORS.accent,
        backgroundColor: withAlpha(COLORS.accent, 0.12),
        paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, overflow: "hidden",
    },
    md5: { fontFamily: Platform.select({ android: "monospace", default: "Courier" }), fontSize: 12, color: COLORS.textMuted },
}));
