import { useCallback, useEffect, useRef } from "react";

/**
 * Para buscas que gravam no banco: descartar a resposta que chega depois de a
 * conta (`key`) mudar ou a tela sair. Chame a função devolvida antes da busca;
 * ela dá um `isStale()` para conferir depois de cada espera.
 */
export default function useStaleGuard(key) {
    const gen = useRef(0);
    useEffect(() => () => {
        gen.current++;
    }, [key]);
    return useCallback(() => {
        const started = gen.current;
        return () => gen.current !== started;
    }, []);
}
