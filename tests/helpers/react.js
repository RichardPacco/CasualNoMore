/**
 * Roda componentes React sem tela (que devolvem null) com o react-dom real,
 * num DOM mínimo: basta para testar hooks com montar, atualizar e desmontar.
 */
process.env.NODE_ENV = "production"; // sem os avisos de act()

global.window = global;
global.document = {
    nodeType: 9,
    addEventListener() { },
    removeEventListener() { },
    documentElement: {},
    createElement: () => ({ setAttribute() { }, style: {} }),
    activeElement: null,
};
global.HTMLIFrameElement = class { };

const React = require("react");
const { createRoot } = require("react-dom/client");

const container = () => ({
    nodeType: 1, tagName: "DIV", nodeName: "DIV",
    namespaceURI: "http://www.w3.org/1999/xhtml",
    ownerDocument: document,
    addEventListener() { }, removeEventListener() { }, appendChild() { }, removeChild() { },
    getRootNode: () => document, contains: () => false,
    textContent: "", firstChild: null, lastChild: null,
});

/** Monta o componente; devolve { update(props), unmount() }. */
function mount(Component, props) {
    const root = createRoot(container());
    root.render(React.createElement(Component, props));
    return {
        update: (next) => root.render(React.createElement(Component, next)),
        unmount: () => root.unmount(),
    };
}

module.exports = { mount };
