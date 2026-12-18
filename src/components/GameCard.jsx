import { Ionicons } from "@expo/vector-icons";
import { memo } from "react";
import { Image, Text, View } from "react-native";
import AwardMedal from "@/src/components/AwardMedal";
import Pressable from "@/src/components/ui/Pressable";
import { ProgressBar } from "@/src/components/ui";
import useHoldFill from "@/src/components/ui/useHoldFill";
import { useSettings } from "@/src/context/SettingsContext";
import { useImageCdnFallback } from "@/src/hooks/useImageCdnFallback";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { getPlatform } from "@/src/platforms";
import { consoleIcon as raConsoleIcon } from "@/src/platforms/ra/consoleIcons";
import { COLORS, FONTS } from "@/src/theme/colors";
import { themedStyles, withAlpha } from "@/src/theme/theme";

const placeholderImage = require("../../assets/images/placeholder_gamelist.jpg");

/**
 * Um jogo na biblioteca, em um dos três formatos (`variant`):
 * - "card" (padrão): linha com imagem, nome, tempo total (Steam) ou console
 *   (RA) e, à direita, o progresso (medalha no lugar do % quando completo);
 * - "compact": a mesma linha sem imagem, para ver mais jogos por tela;
 * - "grid": card quadrado para a grade de duas colunas, com a capa larga em
 *   cima (medalha sobre a imagem) e nome, barra e contagem embaixo.
 * Toque abre o jogo; toque longo atualiza. Fixar fica na tela do jogo; aqui
 * o fixado só aparece (alfinete ao lado do nome, borda dourada na grade). As barras de progresso aparecem em
 * todos os jogos ou em nenhum (preferência progressBars).
 * Props: game (LibraryGame, o formato comum de jogo de qualquer plataforma),
 * navigation, onOpen (opcional; senão navega com plataforma e id),
 * onLongPress, variant.
 */
function GameCardComponent({ game, navigation, onOpen, onLongPress, variant = "card" }) {
    const { t: tr } = useLanguage();
    const { settings: { progressBars } } = useSettings();
    const isGrid = variant === "grid";

    // Imagem: na grade a capa larga, nos cards a cápsula. Cada plataforma
    // manda a lista de URLs a tentar em ordem; todas falharam -> placeholder.
    const { candidates, shape } = isGrid ? game.gridImage : game.image;
    // ícones quadrados (RA) no lugar da cápsula/capa larga (Steam)
    const square = shape === "square";
    const { stage, onError } = useImageCdnFallback(
        `${game.key}|${variant}|${candidates[0] ?? ""}`,
        candidates.length
    );
    const imageSource = stage >= candidates.length ? placeholderImage : { uri: candidates[stage] };

    const { unlocked, total, percent } = game;
    const hasAchievements = total > 0;
    const complete = hasAchievements && unlocked === total;
    const subtitle = getPlatform(game.platform)?.subtitle(game, tr) ?? "";
    // RA: ícone do console ao lado do nome dele
    const consoleIcon = game.platform === "ra" ? raConsoleIcon(game.console?.id) : null;
    const subtitleLine = (
        <View style={styles.metaRow}>
            {consoleIcon && (
                <Image source={consoleIcon} style={styles.consoleIcon} resizeMode="contain" accessibilityIgnoresInvertColors />
            )}
            <Text style={[styles.meta, { flexShrink: 1 }]} numberOfLines={1}>
                {[...game.tags, subtitle].filter(Boolean).join(" · ")}
            </Text>
        </View>
    );
    const countText = hasAchievements
        ? tr("achievementsCount", { unlocked, total, percent: percent.toFixed(1) })
        : null;

    const open = () => onOpen ? onOpen(game) : navigation.navigate("GameScreen", { platform: game.platform, id: game.id });

    const medal = game.award ? <AwardMedal award={game.award} size={22} /> : null;

    // segurar atualiza o jogo: o card enche na cor de destaque até disparar.
    // Na linha a camada passa um pouco das bordas, com cantos arredondados
    const hold = useHoldFill(onLongPress ? () => onLongPress(game) : null, {
        frame: isGrid ? null : styles.holdFrame,
    });

    const pressableProps = {
        onPress: open,
        ...hold.handlers,
        accessibilityRole: "button",
        accessibilityLabel: game.name,
        accessibilityHint: tr("gameRefreshHint"),
    };

    // ---------- grade: card quadrado ----------
    if (isGrid) {
        return (
            <Pressable
                {...pressableProps}
                style={({ pressed }) => [styles.tile, game.pinned && styles.pinned, { opacity: pressed ? 0.85 : 1 }]}
            >
                {hold.fill}
                <View>
                    <Image source={imageSource} onError={onError} style={[styles.cover, square && styles.coverSquare]} resizeMode="cover" />
                    {medal && <View style={styles.medalOverlay}>{medal}</View>}
                </View>
                <View style={styles.tileBody}>
                    <Text style={styles.tileName} numberOfLines={2}>{game.title}</Text>
                    {subtitleLine}
                    {hasAchievements && (
                        <>
                            {progressBars && <ProgressBar value={percent} height={6} shine style={{ marginTop: 4 }} />}
                            <Text style={styles.count} numberOfLines={1}>{`${unlocked}/${total} · ${Math.round(percent)}%`}</Text>
                        </>
                    )}
                </View>
            </Pressable>
        );
    }

    // ---------- linha (com ou sem imagem) ----------
    const compact = variant === "compact";
    // Completo: a medalha fica no lugar do %. Senão (zerado, ou um set
    // masterizado que ganhou conquistas novas), ao lado do nome, com o %
    const medalAsProgress = complete && !!medal && game.award !== "beaten";

    return (
        <Pressable
            {...pressableProps}
            accessibilityLabel={[
                game.name, subtitle, countText, game.pinned && tr("filterPinned"),
            ].filter(Boolean).join(", ")}
            style={({ pressed }) => [styles.item, compact && styles.itemCompact, { opacity: pressed ? 0.75 : 1 }]}
        >
            {hold.fill}
            {!compact && (
                <Image source={imageSource} onError={onError} style={square ? styles.squareImage : styles.capsule} resizeMode="cover" />
            )}
            <View style={styles.body}>
                <View style={styles.titleRow}>
                    {game.pinned && <Ionicons name="pin" size={14} color={COLORS.gold} />}
                    {/* a cápsula larga da Steam deixa menos espaço: nome em até 2 linhas */}
                    <Text style={styles.name} numberOfLines={!compact && !square ? 2 : 1}>{game.title}</Text>
                    {medal && !medalAsProgress && medal}
                </View>
                {!compact && subtitleLine}
                {/* jogo completo: barra dourada com um reflexo passando */}
                {progressBars && hasAchievements && <ProgressBar value={percent} height={3} shine style={{ marginTop: 3 }} />}
            </View>
            {hasAchievements && (
                <View style={[styles.progress, compact && styles.progressCompact]}>
                    {medalAsProgress ? medal : (
                        // para baixo: 99,9% não vira "100%"
                        <Text style={[styles.percent, complete && { color: COLORS.gold }]}>{Math.floor(percent)}%</Text>
                    )}
                    <Text style={styles.count}>{`${unlocked}/${total}`}</Text>
                </View>
            )}
        </Pressable>
    );
}

const styles = themedStyles(() => ({
    // --- linha ---
    item: { minHeight: 70, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 12, borderBottomWidth: 1, borderBottomColor: COLORS.borderSubtle },
    itemCompact: { minHeight: 54 },
    // camada do segurar na linha: passa das bordas, com cantos arredondados
    holdFrame: { left: -10, right: -10, top: 2, bottom: 2, borderRadius: 14 },
    // cápsula na proporção exata da imagem da Steam (capsule_231x87, ~2,66:1),
    // para aparecer inteira, sem cortar as laterais
    capsule: { width: 104, aspectRatio: 231 / 87, borderRadius: 8, backgroundColor: COLORS.surface2 },
    // ícone quadrado (RA)
    squareImage: { width: 48, height: 48, borderRadius: 10, backgroundColor: COLORS.surface2 },
    body: { flex: 1, minWidth: 0, gap: 3 },
    titleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    name: { flexShrink: 1, fontFamily: FONTS.bodySemibold, fontSize: 15, lineHeight: 20, color: COLORS.text },
    meta: { fontFamily: FONTS.body, fontSize: 13, color: COLORS.textMuted },
    // RA: ícone do console + nome do console
    metaRow: { flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0 },
    consoleIcon: { width: 18, height: 18 },
    count: { fontFamily: FONTS.body, fontSize: 12, color: COLORS.textMuted },
    // largura mínima fixa: "32/32" e "108/108" ocupam o mesmo espaço, e as barras
    // de progresso terminam todas no mesmo ponto
    progress: { minWidth: 64, alignItems: "flex-end", gap: 2 },
    progressCompact: { minWidth: 104, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 8 },
    percent: { fontFamily: FONTS.bodySemibold, fontSize: 15, color: COLORS.accent },

    // --- grade ---
    tile: {
        flex: 1,
        marginBottom: 10,
        borderRadius: 16,
        backgroundColor: COLORS.surface,
        borderWidth: 1,
        borderColor: "transparent",
        overflow: "hidden",
    },
    pinned: { borderColor: withAlpha(COLORS.gold, 0.35) },
    // capa larga da Steam (header 460x215) inteira, sem corte
    cover: { width: "100%", aspectRatio: 460 / 215, backgroundColor: COLORS.surface2 },
    coverSquare: { aspectRatio: 1 },
    medalOverlay: {
        position: "absolute",
        left: 6,
        top: 6,
        width: 30,
        height: 30,
        borderRadius: 15,
        backgroundColor: withAlpha(COLORS.bg, 0.7),
        alignItems: "center",
        justifyContent: "center",
    },
    tileBody: { padding: 10, gap: 3, flex: 1 },
    tileName: { fontFamily: FONTS.bodySemibold, fontSize: 14, lineHeight: 18, color: COLORS.text, minHeight: 36 },
}));

/**
 * Exporta o GameCard com memo para evitar re-renderizações quando as props não mudam.
 */
export default memo(GameCardComponent, (prevProps, nextProps) => {
    return prevProps.game === nextProps.game
        && prevProps.navigation === nextProps.navigation
        && prevProps.onOpen === nextProps.onOpen
        && prevProps.onLongPress === nextProps.onLongPress
        && prevProps.variant === nextProps.variant;
});
