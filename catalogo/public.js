import { slugPattern, validPages } from "./model.js";
import { showReader } from "./reader.js";

const root = document.querySelector("#viewer");
const slug = new URL(location.href).searchParams.get("id");

async function open() {
    if (!slugPattern.test(slug)) return false;
    const [{ rtdb }, { ref, get }] = await Promise.all([
        import("/firebase-config.js"),
        import("https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js")
    ]);
    const catalog = (await get(ref(rtdb, "catalogos/" + slug))).val();
    if (!catalog?.published || !validPages(catalog.pages)) return false;
    document.title = catalog.title + " · Catálogo digital";
    showReader(root, catalog);
    return true;
}

try {
    if (!await open()) root.firstElementChild.textContent = "Este catálogo no está disponible.";
} catch (error) {
    root.firstElementChild.textContent = /permission/i.test(error.message)
        ? "Este catálogo no está disponible."
        : "No pudimos abrir el catálogo. Revisá tu conexión y recargá la página.";
}
