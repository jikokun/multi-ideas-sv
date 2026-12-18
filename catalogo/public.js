import { slugPattern, validPages } from "./model.js";
import { showReader } from "./reader.js";

const root = document.querySelector("#viewer");
const slug = new URL(location.href).searchParams.get("id");
let closeReader;

function unavailable(message = "Este catálogo no está disponible.") {
    closeReader?.();
    closeReader = null;
    document.title = "Catálogo digital · Multi Ideas SV";
    const note = document.createElement("p");
    note.className = "reader-message";
    note.setAttribute("role", "status");
    note.textContent = message;
    root.replaceChildren(note);
}

async function open() {
    if (!slugPattern.test(slug)) return unavailable();
    const [{ rtdb, subscribeWhilePageOpen }, { ref, onValue }] = await Promise.all([
        import("/firebase-config.js"),
        import("https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js")
    ]);
    const record = ref(rtdb, "catalogos/" + slug);
    subscribeWhilePageOpen(() => onValue(record, snapshot => {
        const catalog = snapshot.val();
        if (!catalog?.published || catalog.enabled === false || !validPages(catalog.pages)) return unavailable();
        closeReader?.();
        document.title = catalog.title + " · Catálogo digital";
        closeReader = showReader(root, catalog);
    }, () => unavailable()));
}

open().catch(() => unavailable("No pudimos abrir el catálogo. Revisá tu conexión y recargá la página."));
