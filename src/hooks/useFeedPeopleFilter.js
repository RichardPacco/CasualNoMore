import { useCallback, useEffect, useMemo, useState } from "react";
import { getRaFeedHidden, saveRaFeedHidden } from "@/src/database/raDb";

const sameSet = (a, b) => a.size === b.size && [...a].every(id => b.has(id));

/**
 * Filtro de pessoas do mural do RA: quem aparece na tela. Só esconde da
 * tela; quem está escondido continua sendo buscado e salvo. Salvo no banco
 * por conta (quem a conta deixa de seguir sai dele em saveRaFriends).
 * As escolhas no painel ficam num rascunho e valem ao fechar.
 *
 * Recebe a conta (`ulid`), quem ela segue (`following`, [{ ulid, user }]),
 * friendsReady (a lista é desta conta) e `tr`. Devolve:
 * - hidden: Set dos escondidos (null enquanto lê do banco);
 * - people: [{ value, label }] (a conta primeiro, depois por nome);
 * - label: "Todas", o nome (só uma), "2 de 4" ou "Ninguém"; filtered;
 * - sheet: { visible, selected (Set de quem aparece no rascunho), toggle,
 *   showAll, hideAll, open, close };
 * - clear(): mostra todas, sem abrir o painel.
 */
export default function useFeedPeopleFilter({ ulid, following, friendsReady, tr }) {
    const [hidden, setHidden] = useState(null);
    const [draft, setDraft] = useState(() => new Set());
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        setHidden(null);
        if (!ulid) return undefined;
        let cancelled = false;
        getRaFeedHidden(ulid).then(set => {
            if (cancelled) return;
            setHidden(set);
            setDraft(new Set(set));
        });
        return () => { cancelled = true; };
    }, [ulid]);

    const people = useMemo(() => [
        ...(ulid ? [{ value: ulid, label: tr("feedYou") }] : []),
        ...following
            .map(f => ({ value: f.ulid, label: f.user }))
            .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base" })),
    ], [following, ulid, tr]);

    // O banco tira do filtro quem a conta deixou de seguir (saveRaFriends); a
    // memória acompanha quando a lista desta conta muda, para quem voltar a
    // ser seguido sem sair da tela aparecer (só tira, nunca põe)
    const knownKey = friendsReady ? people.map(p => p.value).sort().join(",") : null;
    useEffect(() => {
        if (knownKey === null) return;
        const known = new Set(knownKey.split(","));
        const prune = (set) => {
            if (!set || [...set].every(id => known.has(id))) return set;
            return new Set([...set].filter(id => known.has(id)));
        };
        setHidden(prune);
        setDraft(prune);
    }, [knownKey]);

    const save = useCallback((next) => {
        // com a lista desta conta já lida, guarda só quem existe nela; antes
        // disso guarda como está (limpar com a lista carregando perderia gente)
        const known = new Set(people.map(p => p.value));
        const kept = friendsReady ? new Set([...next].filter(id => known.has(id))) : new Set(next);
        setHidden(kept);
        setDraft(new Set(kept));
        if (ulid) saveRaFeedHidden(ulid, [...kept]);
    }, [people, friendsReady, ulid]);

    const open = useCallback(() => {
        setDraft(new Set(hidden ?? []));
        setVisible(true);
    }, [hidden]);

    const close = useCallback(() => {
        setVisible(false);
        if (hidden && !sameSet(draft, hidden)) save(draft);
    }, [draft, hidden, save]);

    const toggle = useCallback((id) => setDraft(prev => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
    }), []);

    const shown = people.filter(p => !hidden?.has(p.value));
    const filtered = !!hidden && shown.length < people.length;
    const label = !filtered ? tr("feedPeopleAll")
        : shown.length === 0 ? tr("feedPeopleNobody")
            : shown.length === 1 ? shown[0].label
                : tr("feedPeopleCount", { n: shown.length, total: people.length });

    return {
        hidden,
        people,
        label,
        filtered,
        clear: () => save(new Set()),
        sheet: {
            visible,
            selected: new Set(people.filter(p => !draft.has(p.value)).map(p => p.value)),
            allShown: people.every(p => !draft.has(p.value)),
            allHidden: people.every(p => draft.has(p.value)),
            toggle,
            showAll: () => setDraft(new Set()),
            hideAll: () => setDraft(new Set(people.map(p => p.value))),
            open,
            close,
        },
    };
}
