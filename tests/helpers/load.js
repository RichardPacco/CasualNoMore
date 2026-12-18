/**
 * Carrega um módulo do app nos testes (Node puro, sem React Native).
 * O arquivo real é transformado em memória pelo Babel do projeto; os imports
 * vêm de `stubs` ({ "caminho do import": módulo falso }); o tema tem um
 * falso padrão. Um import sem stub dá erro, para o teste não usar um módulo falso sem querer.
 */
const fs = require("node:fs");
const path = require("node:path");
const babel = require("@babel/core");

const ROOT = path.join(__dirname, "..", "..");

function load(file, stubs = {}) {
    const filename = path.join(ROOT, file);
    const { code } = babel.transformSync(fs.readFileSync(filename, "utf8"), {
        filename,
        babelrc: false,
        configFile: false,
        presets: [[require.resolve("@babel/preset-react"), { runtime: "automatic" }]],
        plugins: [require.resolve("@babel/plugin-transform-modules-commonjs")],
    });
    const mod = { exports: {} };
    const requireStub = (name) => {
        if (name in stubs) return stubs[name];
        // tema: nas telas testadas os estilos só precisam existir
        if (name === "@/src/theme/theme") return { themedStyles: (build) => build(), withAlpha: () => "rgba(0, 0, 0, 0)", isLightScheme: () => false };
        if (name === "react" || name === "react/jsx-runtime") return require(name);
        throw new Error(`${file}: import sem stub no teste: ${name}`);
    };
    new Function("module", "exports", "require", code)(mod, mod.exports, requireStub);
    return mod.exports;
}

module.exports = { load, ROOT };
