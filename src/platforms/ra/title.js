/**
 * Separa as marcações que o RA põe no começo do título ("~Hack~",
 * "~Homebrew~", "~Demo~"...): { title: nome limpo, tags: ["Hack"] }.
 */
export function splitRaTitle(raw = "") {
    const tags = [];
    let title = raw.trim();
    for (let m; (m = title.match(/^~([^~]+)~\s*/)); title = title.slice(m[0].length)) tags.push(m[1].trim());
    return title ? { title, tags } : { title: raw, tags: [] };
}

/** Nome curto do console, sem o nome em outra região ("SNES/Super Famicom" -> "SNES"). */
export const shortConsole = (name = "") => name.split("/")[0].trim();
