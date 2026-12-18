import Storage from "expo-sqlite/kv-store";
import { StyleSheet } from "react-native";
import { useSyncExternalStore } from "react";
import { COLORS } from "./colors";

/**
 * Esquemas de cores: uma cor de destaque + um fundo, escolhidos nas
 * Configurações. Para adicionar uma opção, basta uma entrada aqui (e o nome
 * em translations.js, na chave de `label`): a tela de Configurações monta as
 * opções a partir destas listas.
 *
 * Como funciona: `COLORS` (colors.js) é um objeto só, lido pelo app inteiro.
 * Trocar o esquema muda os valores dele no lugar e refaz todos os estilos
 * criados com `themedStyles`; a raiz do app então redesenha as telas
 * (app/_layout.jsx). A escolha fica no kv-store do SQLite, lido de forma
 * síncrona ao carregar este arquivo: o app já abre na cor certa.
 */

/**
 * Cores de destaque prontas. `strong`: tom mais forte, para fundos de botões e
 * medalhas. Além delas, a barra de cores escolhe qualquer tom: aí o esquema
 * guarda o número do tom (0–359) e as cores saem de `hueColors`.
 */
export const ACCENTS = {
    blue: { label: "accentBlue", accent: "#4FB3FF", strong: "#1A9FFF" },
    purple: { label: "accentPurple", accent: "#A78BFA", strong: "#8B5CF6" },
    pink: { label: "accentPink", accent: "#F472B6", strong: "#EC4899" },
    mint: { label: "accentMint", accent: "#2DD4BF", strong: "#14B8A6" },
    // neutro: branco no fundo escuro; no claro (onde branco some) vira quase preto.
    // `light`: as cores prontas para o fundo claro, no lugar do tom escurecido;
    // `lightLabel`: o nome dela lá
    white: {
        label: "accentWhite", accent: "#F1F5F9", strong: "#CBD5E1",
        light: { accent: "#1E293B", strong: "#0F172A" }, lightLabel: "accentBlack",
    },
};

/**
 * Fundos: as superfícies do app, da mais funda (bg) à mais alta (surface2).
 * Um fundo claro tem `light: true` e `colors`: as outras cores que ele troca
 * (texto, dourado, raridades...); o que não estiver ali fica como no tema
 * escuro (colors.js). No claro, a cor de destaque escurece (ver palette).
 * A ordem aqui é a das miniaturas nas Configurações: Preto e Claro primeiro.
 */
export const BACKGROUNDS = {
    black: {
        label: "backgroundBlack",
        bg: "#000000", surface: "#0D1015", surface2: "#151920",
        tabBar: "#0D1015", border: "#222833", borderSubtle: "#161A21",
    },
    light: {
        label: "backgroundLight",
        bg: "#F4F6FA", surface: "#FFFFFF", surface2: "#EAEEF4",
        tabBar: "#FFFFFF", border: "#D3DAE4", borderSubtle: "#E3E8EF",
        light: true,
        colors: {
            text: "#0F172A", textSoft: "#334155", textMuted: "#5B6778",
            onAccent: "#FFFFFF", switchThumb: "#FFFFFF",
            // tons mais escuros: os do escuro somem no branco
            gold: "#C27A00", warning: "#C27A00", success: "#15803D", danger: "#DC2626", error: "#DC2626",
            rarityCommon: "#64748B", rarityUncommon: "#15803D", rarityRare: "#2563EB",
            rarityEpic: "#9333EA", rarityLegendary: "#C27A00", rarityPearlescent: "#0E7490",
        },
    },
    night: {
        label: "backgroundNight",
        bg: "#0A0E15", surface: "#121823", surface2: "#1A2230",
        tabBar: "#161D29", border: "#253042", borderSubtle: "#1F2836",
    },
    graphite: {
        label: "backgroundGraphite",
        bg: "#111111", surface: "#1A1A1A", surface2: "#232323",
        tabBar: "#1C1C1C", border: "#333333", borderSubtle: "#2A2A2A",
    },
    navy: {
        label: "backgroundNavy",
        bg: "#08122A", surface: "#0F1C3A", surface2: "#16264A",
        tabBar: "#122043", border: "#22345C", borderSubtle: "#1A2B50",
    },
    plum: {
        label: "backgroundPlum",
        bg: "#120C1A", surface: "#1B1426", surface2: "#251C33",
        tabBar: "#1F172C", border: "#362A48", borderSubtle: "#2C223B",
    },
    forest: {
        label: "backgroundForest",
        bg: "#0A1411", surface: "#111E1A", surface2: "#182924",
        tabBar: "#14231E", border: "#243A33", borderSubtle: "#1D302A",
    },
    espresso: {
        label: "backgroundEspresso",
        bg: "#14100D", surface: "#1E1814", surface2: "#28201B",
        tabBar: "#221B16", border: "#3A2F27", borderSubtle: "#30271F",
    },
};

/** As chaves de superfície que todo fundo define. */
export const SURFACE_KEYS = ["bg", "surface", "surface2", "tabBar", "border", "borderSubtle"];

export const DEFAULT_SCHEME = { accent: "white", background: "black" };
const STORAGE_KEY = "@color_scheme";

/** "#RRGGBB" com transparência: "rgba(r, g, b, a)". */
export function withAlpha(hex, alpha) {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function hslToHex(h, s, l) {
    const k = (n) => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
    return "#" + [0, 8, 4].map(n => Math.round(f(n) * 255).toString(16).padStart(2, "0")).join("").toUpperCase();
}

/**
 * Cores de destaque de um tom da barra (0–359): claras o bastante para o fundo
 * escuro ou, com `light`, escuras o bastante para o claro.
 */
export function hueColors(hue, light = false) {
    return light
        ? { accent: hslToHex(hue, 0.75, 0.42), strong: hslToHex(hue, 0.8, 0.36) }
        : { accent: hslToHex(hue, 0.9, 0.66), strong: hslToHex(hue, 0.8, 0.5) };
}

/** Saturação (0–1) de uma cor "#RRGGBB". */
function saturationOf(hex) {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
    return max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
}

/** O tom (0–359) de uma cor "#RRGGBB", para pôr o marcador da barra no lugar. */
export function hueOf(hex) {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
    if (!d) return 0;
    const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return Math.round((h * 60 + 360) % 360);
}

/**
 * Cores de destaque do esquema: de uma cor pronta ou de um tom da barra. No
 * fundo claro, a cor pronta vira o mesmo tom, mais escuro.
 */
export function accentColors(accent, light = false) {
    if (typeof accent === "number") return hueColors(accent, light);
    const preset = ACCENTS[accent];
    if (!light) return preset;
    if (preset.light) return preset.light;
    const hue = hueOf(preset.accent);
    const sat = Math.min(0.8, saturationOf(preset.accent));
    return { accent: hslToHex(hue, sat, 0.42), strong: hslToHex(hue, sat, 0.36) };
}

function validAccent(accent) {
    if (typeof accent === "number" && Number.isFinite(accent)) return ((Math.round(accent) % 360) + 360) % 360;
    return ACCENTS[accent] ? accent : DEFAULT_SCHEME.accent;
}

/** Esquema válido: o que não existir nas listas volta para o padrão. */
export function normalizeScheme(scheme) {
    return {
        accent: validAccent(scheme?.accent),
        background: BACKGROUNDS[scheme?.background] ? scheme.background : DEFAULT_SCHEME.background,
    };
}

// Os valores do tema escuro (colors.js), guardados antes de qualquer troca:
// a base que cada fundo altera
const BASE = { ...COLORS };

/** O fundo do esquema é claro? */
export const isLight = (scheme) => !!BACKGROUNDS[normalizeScheme(scheme).background].light;

/** As cores que o esquema muda em COLORS. */
export function palette(scheme) {
    const { accent, background } = normalizeScheme(scheme);
    const bg = BACKGROUNDS[background];
    const { accent: color, strong } = accentColors(accent, !!bg.light);
    const surfaces = Object.fromEntries(SURFACE_KEYS.map(k => [k, bg[k]]));
    return {
        ...BASE,
        ...surfaces,
        ...bg.colors,
        accent: color,
        accentStrong: strong,
        accentSoft: withAlpha(color, bg.light ? 0.12 : 0.14),
    };
}

function readSaved() {
    try {
        return normalizeScheme(JSON.parse(Storage.getItemSync(STORAGE_KEY) || "null"));
    } catch {
        return DEFAULT_SCHEME;
    }
}

let current = readSaved();
let version = 0;
const rebuilders = [];
const listeners = new Set();
Object.assign(COLORS, palette(current));

/**
 * No lugar de `StyleSheet.create({...})`: `themedStyles(() => ({...}))`. A
 * função é chamada agora e de novo a cada troca de esquema, e o mesmo objeto
 * de estilos é atualizado (quem o importou vê os valores novos).
 */
export function themedStyles(build) {
    const styles = {};
    const fill = () => Object.assign(styles, StyleSheet.create(build()));
    fill();
    rebuilders.push(fill);
    return styles;
}

/** Esquema atual: { accent, background }; accent = chave de ACCENTS ou tom da barra (número). */
export const getScheme = () => current;

/** O esquema atual tem fundo claro? (barra de status, barra de cores) */
export const isLightScheme = () => isLight(current);

// Para onde voltar quando o app redesenhar depois de uma troca (ver app/index.jsx)
let returnTo = null;

/** Rota guardada pela última troca (e a esquece). */
export function consumeReturnTo() {
    const route = returnTo;
    returnTo = null;
    return route;
}

/**
 * Troca o esquema (e salva). As telas são remontadas em seguida;
 * `options.returnTo` = rota para onde voltar depois (ex.: Configurações).
 */
export function setScheme(next, options = {}) {
    const scheme = normalizeScheme({ ...current, ...next });
    if (scheme.accent === current.accent && scheme.background === current.background) return;
    current = scheme;
    returnTo = options.returnTo ?? null;
    Object.assign(COLORS, palette(scheme));
    rebuilders.forEach(fill => fill());
    try {
        Storage.setItemSync(STORAGE_KEY, JSON.stringify(scheme));
    } catch (err) {
        console.warn("[theme] não salvou o esquema", err?.message);
    }
    version++;
    listeners.forEach(l => l());
}

const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };

/** Esquema atual e quantas trocas já houve (muda a cada troca, para redesenhar). */
export function useAppScheme() {
    const v = useSyncExternalStore(subscribe, () => version);
    return { scheme: current, version: v, setScheme };
}
