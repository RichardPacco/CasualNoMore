import { DetailSection, InfoRow } from "@/src/components/DetailRows";
import { useLanguage } from "@/src/i18n/LanguageContext";
import { formatHours } from "@/src/utils/gameStatsFormat";

/**
 * As linhas de tempo do registro (só as que têm valor); vazio = sem tempos.
 */
function timeLines(row) {
    if (row?.status !== "ok") return [];
    return [
        ["hltbMain", row.mainSeconds],
        ["hltbExtra", row.extraSeconds],
        ["hltbCompletionist", row.completionistSeconds],
    ].filter(([, seconds]) => seconds > 0);
}

/** Há tempos para mostrar? Sem eles, a aba mostra o link para o site. */
export const hasHltbTimes = (row) => timeLines(row).length > 0;

/**
 * Seção "Tempo para zerar" da aba Detalhes com os tempos do HowLongToBeat.
 * Sem tempos (buscando, site sem o jogo ou busca falhou) não aparece; no
 * lugar, a seção de links mostra "Ver no HowLongToBeat". `row`: de useHltb.
 */
export default function HltbTimes({ row }) {
    const { t: tr, language } = useLanguage();
    const lines = timeLines(row);
    if (lines.length === 0) return null;
    return (
        <DetailSection title={tr("hltbTitle")}>
            {lines.map(([key, seconds]) => (
                <InfoRow key={key} label={tr(key)} value={formatHours(seconds, language)} />
            ))}
        </DetailSection>
    );
}
