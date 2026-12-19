/**
 * Aviso de "um jogo mudou no banco" (ex.: fixado na tela do jogo). A tela do
 * jogo pode ser aberta por outra aba (lista de um amigo), e a biblioteca não
 * fica sabendo pelo foco; com o aviso ela relê só aquele jogo.
 * `game`: { platform, id }.
 */
const listeners = new Set();

export function emitGameChanged(game) {
    listeners.forEach(fn => {
        try {
            fn(game);
        } catch (err) {
            console.warn("[gameEvents] ouvinte falhou", err?.message);
        }
    });
}

/** Ouve os avisos. Retorna a função que para de ouvir. */
export function onGameChanged(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
}
