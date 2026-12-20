/**
 * Roda `worker(item)` para cada item com no máximo `limit()` ao mesmo tempo.
 * Fila contínua: assim que um termina o próximo começa (sem esperar o mais
 * lento de um lote). `limit` é lido a cada vaga, então mudar a velocidade no
 * meio vale na hora. Itens adicionados ao array durante a execução também
 * entram. Erros do worker devem ser tratados nele: aqui só vão para o log.
 *
 * Resolve quando todos terminam, ou na hora em que `isCancelled()` fica true
 * (o que estava em andamento termina sozinho e quem chamou ignora).
 */
export function runPool(items, worker, { limit, isCancelled = () => false }) {
    return new Promise(resolve => {
        let next = 0;
        let active = 0;
        const pump = () => {
            if (isCancelled()) return resolve();
            const max = Math.max(1, limit());
            while (next < items.length && active < max) {
                const item = items[next++];
                active++;
                Promise.resolve()
                    .then(() => worker(item))
                    .catch(err => console.warn("[pool] tarefa falhou", err?.message))
                    .finally(() => {
                        active--;
                        pump();
                    });
            }
            if (active === 0 && next >= items.length) resolve();
        };
        pump();
    });
}
