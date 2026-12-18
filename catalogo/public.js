import { slugPattern, validPages } from "./model.js?v=3";
import { showReader } from "./reader.js?v=3";

const root = document.querySelector("#viewer");
const slug = new URL(location.href).searchParams.get("id");
let closeReader, revision, unsubscribe;

function unavailable(message = "Este catálogo no está disponible.") {
    closeReader?.();
    closeReader = null;
    revision = null;
    document.title = "Catálogo digital · Multi Ideas SV";
    const note = document.createElement("p");
    note.className = "reader-message";
    note.setAttribute("role", "status");
    note.textContent = message;
    root.replaceChildren(note);
}

function display(catalog) {
    if (!catalog?.published || catalog.enabled === false || !validPages(catalog.pages)) return unavailable();
    if (closeReader && revision === catalog.revision) return;
    closeReader?.();
    revision = catalog.revision;
    document.title = catalog.title + " · Catálogo digital";
    closeReader = showReader(root, catalog);
}

// El flujo REST entrega el catálogo en el primer evento y avisa si se revoca el acceso.
// Si la red no admite streaming, mantener el listener del SDK como alternativa.
function open() {
    if (!slugPattern.test(slug)) return unavailable();
    let stream, timer, stop, disposed = false, usingSdk = false;
    function disconnect() {
        clearTimeout(timer);
        stream?.close();
    }
    unsubscribe = () => {
        disposed = true;
        disconnect();
        stop?.();
    };
    async function fallback() {
        if (disposed || usingSdk) return;
        usingSdk = true;
        disconnect();
        try {
            const [{ rtdb }, { ref, onValue }] = await Promise.all([
                import("/firebase-config.js"),
                import("https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js")
            ]);
            if (!disposed) stop = onValue(ref(rtdb, "catalogos/" + slug),
                snapshot => display(snapshot.val()), () => unavailable());
        } catch {
            if (!disposed) unavailable("Revisá tu conexión y recargá la página.");
        }
    }
    if (!window.EventSource) return fallback();
    stream = new EventSource("https://sensunshopweb-default-rtdb.firebaseio.com/catalogos/" + slug + ".json");
    timer = setTimeout(fallback, 3500);
    stream.addEventListener("put", event => {
        clearTimeout(timer);
        const { path, data } = JSON.parse(event.data);
        if (path === "/") display(data);
        else fallback();
    });
    stream.addEventListener("patch", fallback);
    stream.addEventListener("cancel", () => { unsubscribe(); unavailable(); });
    stream.onerror = fallback;
}

window.addEventListener("pagehide", () => unsubscribe?.());
window.addEventListener("pageshow", event => { if (event.persisted) open(); });
open();
