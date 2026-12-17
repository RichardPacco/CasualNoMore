import { createContext, useContext, useMemo, useState } from "react";

const LibraryCountContext = createContext({ count: 0, setCount: () => { } });

/** Quantos jogos a biblioteca tem, para a aba "Meus jogos" mostrada em "Quero jogar". */
export function LibraryCountProvider({ children }) {
    const [count, setCount] = useState(0);
    const value = useMemo(() => ({ count, setCount }), [count]);
    return <LibraryCountContext.Provider value={value}>{children}</LibraryCountContext.Provider>;
}

export const useLibraryCount = () => useContext(LibraryCountContext);
