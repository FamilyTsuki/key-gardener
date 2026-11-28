import { el } from "../utils/DOMBuilder.js";

/**
 * Base class for all application views.
 */
export default class AbstractView {
    /**
     * Initializes the view with routing parameters.
     * @param {any} params - The params.
     */
    constructor(params) {
        this.params = params;
    }

    /**
     * Replaces decorative glyphs (like U+2766 floral heart) with plain ASCII equivalents for browser metadata and filenames.
     * @param {string} name
     * @returns {string}
     */
    static normalizeGameName(name) {
        return name ? String(name).replace(/\u2766/g, "e").replace(/[\u2700-\u27BF]/g, "").replace(/\s{2,}/g, " ").trim() : "";
    }

    /**
     * Sets the document title.
     * @param {any} title - The title.
     */
    setTitle(title) {
        const gameName = AbstractView.normalizeGameName(window.GAME_NAME);
        if (gameName) {
            document.title = `${title} - ${gameName}`;
        } else {
            document.title = title;
        }
    }

    /**
     * Sets the meta description for SEO.
     * @param {any} description - The description.
     */
    setMetaDescription(description) {
        let meta = document.querySelector('meta[name="description"]');
        if (!meta) {
            meta = document.createElement('meta');
            meta.name = "description";
            document.head.appendChild(meta);
        }
        meta.content = description;
    }

    /**
     * Renders the view's HTML content.
     * @returns {Promise<Element>} A promise resolving to the view's DOM element.
     */
    async render() {
        return el("div", {}, "Empty View");
    }

    /**
     * Retrieves an array of CSS file paths required by this view.
     * @returns {Array<string>} An array of CSS paths.
     */
    getCss() {
        return [];
    }

    /**
     * Optional initialization method called after the view is rendered and inserted into the DOM.
     * @returns {Promise<void>}
     */
    async init() {}

    /**
     * Cleans up any resources or event listeners before the view is destroyed.
     */
    destroy() {
    }
}
