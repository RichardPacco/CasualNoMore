// Quantos painéis estão abertos: com algum, a tab bar flutuante se esconde.
// É uma contagem porque as telas montadas ao mesmo tempo têm cada uma os seus.
let openCount = 0;
const listeners = new Set();

/** Avisa que um painel abriu. Retorna a função para avisar que ele fechou. */
export function openOverlay() {
    let open = true;
    openCount++;
    listeners.forEach((cb) => cb());
    return () => {
        if (!open) return;
        open = false;
        openCount--;
        listeners.forEach((cb) => cb());
    };
}

/** Retorna se há algum painel aberto. */
export function getOverlayOpen() {
    return openCount > 0;
}

/** Inscreve um callback nas mudanças do overlay e retorna a função de remoção. */
export function subscribeOverlay(cb) {
    listeners.add(cb);
    return () => listeners.delete(cb);
}
