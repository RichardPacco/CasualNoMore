import { COLORS } from "@/src/theme/colors";

// Faixas de raridade pelo % global de desbloqueio (mesmas do app atual):
// > 50% comum, > 25% incomum, > 10% rara, > 5% épica, > 1% lendária, senão perolada.
// A cor é a chave em COLORS, lida na hora: muda com o esquema de cores.
const TIERS = [
    { id: "common", min: 50, key: "rarityCommon" },
    { id: "uncommon", min: 25, key: "rarityUncommon" },
    { id: "rare", min: 10, key: "rarityRare" },
    { id: "epic", min: 5, key: "rarityEpic" },
    { id: "legendary", min: 1, key: "rarityLegendary" },
    { id: "pearlescent", min: -Infinity, key: "rarityPearlescent" },
];

/** Faixa de raridade ({ id, color }) de uma conquista pelo % global. */
export function rarityTier(percent) {
    const p = Number(percent) || 0;
    const tier = TIERS.find(t => p > t.min);
    return { id: tier.id, color: COLORS[tier.key] };
}

/** Só a cor da raridade de uma conquista pelo % global. */
export function rarityColor(percent) {
    return rarityTier(percent).color;
}
