import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Image } from "react-native";
import { COLORS } from "@/src/theme/colors";

// Logo do RetroAchievements (static.retroachievements.org/assets/images/ra-icon.webp), 500 x 275
const RA_LOGO = require("../../assets/images/platforms/ra.webp");
const RA_RATIO = 500 / 275;
// o "RA" é mais largo que alto: nesta altura ocupa o mesmo espaço do círculo da Steam
const RA_HEIGHT = 0.6;

/**
 * Logo de uma plataforma, no mesmo padrão para todas: uma cor só (`color`,
 * padrão a do texto) e o mesmo tamanho visual (`size`). Steam pelo ícone do
 * MaterialCommunityIcons; RetroAchievements pela imagem oficial, pintada na cor.
 */
export default function PlatformLogo({ platform, size = 20, color = COLORS.text }) {
    if (platform === "steam") return <MaterialCommunityIcons name="steam" size={size} color={color} />;
    return (
        <Image
            source={RA_LOGO}
            resizeMode="contain"
            style={{ height: size * RA_HEIGHT, width: size * RA_HEIGHT * RA_RATIO, tintColor: color }}
        />
    );
}
