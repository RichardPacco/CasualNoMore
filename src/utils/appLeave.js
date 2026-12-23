/**
 * Quando o app vai para o segundo plano, a atualização automática
 * (useAutoUpdate) só instala numa saída "de verdade": instalar fecha o app, e o
 * Android não abre de novo sozinho. Não conta como saída de verdade:
 * - quando o próprio app manda o usuário para fora (link no navegador do
 *   celular, app da Steam): markExternalLeave() antes de abrir, vale para a
 *   próxima ida ao segundo plano e é esquecido quando o app volta;
 * - enquanto alguma tela segura a instalação (holdAutoInstall), como o login,
 *   onde o usuário costuma sair para copiar a chave e voltar.
 */

let externalLeave = false;
let holds = 0;

/** O app vai abrir algo fora dele: a próxima ida ao segundo plano não instala. */
export function markExternalLeave() {
    externalLeave = true;
}

/** O app voltou para a tela: esquece a saída marcada. */
export function clearExternalLeave() {
    externalLeave = false;
}

/** Pode instalar agora que o app foi para o segundo plano? (consome a marca) */
export function isRealLeave() {
    const marked = externalLeave;
    externalLeave = false;
    return !marked && holds === 0;
}

/** Segura a instalação automática enquanto a tela estiver aberta; retorna a função que solta. */
export function holdAutoInstall() {
    holds++;
    let released = false;
    return () => {
        if (released) return;
        released = true;
        holds--;
    };
}
