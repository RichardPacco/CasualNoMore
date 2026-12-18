const collator = new Intl.Collator();

/**
 * Compara textos em ordem alfabética, como `a.localeCompare(b)`, mas com um
 * comparador só: no celular, localeCompare cria um a cada chamada e deixa
 * lenta a ordenação de centenas de jogos.
 */
export const compareText = collator.compare;
