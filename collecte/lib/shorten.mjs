/**
 * Coupe un texte entre deux mots.
 * @param {string} text
 * @param {number} maxLength
 */
export function shorten(text, maxLength) {
    if (text.length <= maxLength) {
        return text;
    }
    const cut = text.slice(0, maxLength - 1);
    const lastSpace = cut.lastIndexOf(" ");
    return `${lastSpace > 0 ? cut.slice(0, lastSpace) : cut}…`;
}
