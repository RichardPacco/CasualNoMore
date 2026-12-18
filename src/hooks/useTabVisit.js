import { useNavigationState } from "@react-navigation/native";
import { useState } from "react";

/**
 * Número da visita atual a uma aba que continua montada: muda a cada entrada
 * e é null enquanto outra aba está selecionada (ou a tela só foi preparada).
 * Abrir uma tela por cima (ex.: o jogo) e voltar é a mesma visita.
 */
export default function useTabVisit(routeName) {
    const selected = useNavigationState(state => state.routes[state.index]?.name === routeName);
    const [last, setLast] = useState({ selected: false, visit: 0 });
    if (last.selected !== selected) {
        setLast({ selected, visit: last.visit + (selected ? 1 : 0) });
    }
    return selected && last.selected ? last.visit : null;
}
