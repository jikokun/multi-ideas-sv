import { auth, rtdb, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from "/firebase-config.js";
import { get, ref, set, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js";
import { createSlug, driveId, loadImage, MAX_PAGES, validPages } from "/catalogo/model.js?v=3";
import { showReader } from "/catalogo/reader.js?v=3";
import { uploadPage } from "./drive.js?v=2";

const $ = id => document.getElementById(id);
const main = document.querySelector("main");
const originPage = document.referrer && new URL(document.referrer);
if (originPage.origin === location.origin && /^\/admin(?:\.html|\/|\/index\.html)?$/.test(originPage.pathname)) {
    $("back").href = originPage.pathname;
    $("back").hidden = false;
}
let library = {}, current = null, pages = [], pendingSlug, dirty = false, busy = false;
let selected = [], session = 0, noticeTimer;

function notify(text = "", error = false) {
    clearTimeout(noticeTimer);
    $("message").textContent = text;
    $("message").classList.toggle("error", error);
    if (text && !busy) noticeTimer = setTimeout(() => notify(), error ? 10000 : 5000);
}

function lock(value) {
    busy = value;
    $("editor").disabled = $("newBook").disabled = $("logout").disabled = value;
    $("list").inert = value;
}

function changed() {
    dirty = true;
    $("state").textContent = "Cambios sin guardar";
}

function discard() {
    return !busy && (!dirty || confirm("¿Descartar los cambios sin guardar?"));
}

window.addEventListener("beforeunload", event => {
    if (dirty || busy) { event.preventDefault(); event.returnValue = true; }
});

$("login").onclick = async () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    try {
        await signInWithPopup(auth, provider);
    } catch {
        $("authMessage").textContent = "No se pudo iniciar sesión. Permití las ventanas emergentes e intentá de nuevo.";
    }
};
$("logout").onclick = () => { if (discard()) signOut(auth); };

onAuthStateChanged(auth, async user => {
    const generation = ++session;
    if ($("proof").open) $("proof").close();
    main.hidden = true;
    $("access").hidden = false;
    $("account").textContent = user?.email || "";
    $("logout").hidden = !user;
    $("login").hidden = !!user;
    library = {};
    lock(false);
    edit(null);
    if (!user) {
        $("authMessage").textContent = "Entrá con tu cuenta de administrador para crear y publicar folletos.";
        return;
    }
    $("authMessage").textContent = "Verificando acceso…";
    try {
        const { claims } = await user.getIdTokenResult(true);
        if (generation !== session) return;
        if (claims.admin !== true) {
            $("authMessage").textContent = "Esta cuenta no tiene permiso de administración. Salí para cambiar de cuenta.";
            return;
        }
        const snapshot = await get(ref(rtdb, "catalogos"));
        if (generation !== session) return;
        library = snapshot.val() || {};
        renderList();
        $("access").hidden = true;
        main.hidden = false;
    } catch {
        if (generation === session) $("authMessage").textContent =
            "No se pudieron cargar los catálogos. Revisá la conexión y las reglas de Firebase y recargá la página.";
    }
});

function bookStatus(book) {
    if (!book) return "Sin guardar";
    if (book.enabled === false) return "Deshabilitado";
    return book.published ? "Publicado" : "Borrador";
}

function renderList() {
    const list = $("list");
    list.replaceChildren();
    const filter = $("search").value.trim().toLowerCase();
    const entries = Object.entries(library).filter(([, book]) => book.title.toLowerCase().includes(filter));
    for (const [slug, book] of entries.sort((a, b) => b[1].updatedAt - a[1].updatedAt)) {
        const button = document.createElement("button");
        const label = document.createElement("strong");
        const status = document.createElement("small");
        label.textContent = book.title;
        status.textContent = bookStatus(book) + " · " + (book.pages?.length || 0) + " pág.";
        status.classList.toggle("live", book.published && book.enabled !== false);
        status.classList.toggle("paused", book.enabled === false);
        button.append(label, status);
        button.setAttribute("aria-current", slug === current);
        button.onclick = () => { if (discard()) edit(slug); };
        list.append(button);
    }
    if (!entries.length) list.textContent = filter ? "Sin coincidencias." : "Aquí aparecerán tus catálogos.";
}

function edit(slug) {
    current = slug;
    pendingSlug = null;
    const book = library[slug];
    pages = [...(book?.pages || [])];
    $("name").value = book?.title || "";
    $("urls").value = "";
    resetFiles();
    $("heading").textContent = book?.title || "Nuevo catálogo";
    $("save").textContent = book?.published ? "Guardar cambios" : "Guardar borrador";
    $("publish").textContent = book?.published ? "Retirar publicación" : "Publicar";
    $("publish").classList.toggle("primary", !book?.published);
    $("sharing").hidden = !book;
    $("hint").hidden = !!book;
    $("link").value = $("visit").href = book ? "https://multiideassv.com/catalogo/?id=" + slug : "";
    dirty = false;
    notify();
    renderAccess();
    renderList();
    renderPages();
}

function renderAccess() {
    const book = library[current];
    const paused = book?.enabled === false;
    $("state").textContent = dirty ? "Cambios sin guardar" : bookStatus(book);
    $("state").classList.toggle("paused", paused);
    $("toggleAccess").hidden = !book?.published && !paused;
    $("toggleAccess").textContent = paused ? "Habilitar enlace" : "Deshabilitar enlace";
    $("toggleAccess").classList.toggle("resume", paused);
    $("visit").hidden = !book?.published || paused;
    $("linkNote").textContent = paused
        ? "Enlace deshabilitado. Se conservan las páginas y la dirección."
        : book?.published ? "El enlace está activo. Podés suspenderlo sin borrar las páginas."
            : "Enlace reservado. Solo funcionará cuando publiques el catálogo.";
}

// Solo cambia el acceso a la versión guardada. Los cambios locales siguen en el editor.
$("toggleAccess").onclick = async () => {
    const book = library[current];
    if (!book || busy) return;
    const enabled = book.enabled === false;
    if (!enabled && !confirm("¿Deshabilitar el enlace de «" + book.title + "»? Podrás reactivarlo con la misma dirección.")) return;
    const generation = session;
    lock(true);
    try {
        const record = { ...book, enabled, revision: book.revision + 1, updatedAt: serverTimestamp() };
        await set(ref(rtdb, "catalogos/" + current), record);
        if (generation !== session) return;
        library[current] = { ...record, updatedAt: Date.now() };
        renderAccess();
        renderList();
        notify(enabled ? (book.published ? "Enlace habilitado." : "Habilitado. Falta publicar el borrador.") : "Enlace deshabilitado.");
    } catch {
        if (generation === session) notify("No se pudo cambiar el acceso. Revisá la conexión y la versión del catálogo.", true);
    } finally {
        if (generation === session) lock(false);
    }
};

function renderPages() {
    $("count").textContent = pages.length + " / " + MAX_PAGES;
    $("preview").disabled = !pages.length;
    $("empty").hidden = !!pages.length;
    $("orderNote").hidden = !pages.length;
    $("grid").replaceChildren();
    pages.forEach((id, i) => {
        const card = $("card").content.firstElementChild.cloneNode(true);
        const img = card.querySelector("img");
        const note = card.querySelector("span");
        const retry = card.querySelector(".retry");
        img.onload = () => { note.hidden = true; };
        function refresh() {
            retry.hidden = true;
            img.hidden = false;
            note.textContent = "Cargando…";
            note.className = "";
            loadImage(img, id, 380, () => {
                img.hidden = true;
                note.textContent = "Revisá el acceso en Drive";
                note.className = "error";
                retry.hidden = false;
            });
        }
        refresh();
        retry.onclick = refresh;
        card.querySelector("b").textContent = i ? i + 1 : "Portada";
        for (const button of card.querySelectorAll(".row button")) {
            const move = Number(button.dataset.move || 0);
            const target = i + move;
            button.disabled = target < 0 || target >= pages.length;
            button.title = (move ? "Mover " : "Quitar ") + "página " + (i + 1) +
                (move ? (move < 0 ? " hacia atrás" : " hacia adelante") : "");
            button.setAttribute("aria-label", button.title);
            button.onclick = () => {
                if (move) [pages[i], pages[target]] = [pages[target], pages[i]];
                else pages.splice(i, 1);
                changed();
                renderPages();
            };
        }
        $("grid").append(card);
    });
}

function addLinks() {
    const lines = $("urls").value.trim().split(/\s+/).filter(Boolean);
    if (!lines.length) return notify("Pegá al menos un enlace de Drive.", true);
    const ids = lines.map(driveId);
    if (ids.includes(null)) return notify("El enlace " + (ids.indexOf(null) + 1) + " no es un archivo de Google Drive.", true);
    if (pages.length + ids.length > MAX_PAGES) return notify("El máximo es de 100 páginas.", true);
    pages.push(...ids);
    $("urls").value = "";
    changed();
    renderPages();
    notify();
}

function resetFiles() {
    selected = [];
    $("files").value = "";
    $("uploadLabel").textContent = "Subir a mi Drive";
    $("cancelFiles").hidden = true;
    $("progress").textContent = "";
}

$("files").onchange = () => {
    selected = [...$("files").files].sort((a, b) => a.name.localeCompare(b.name, "es", { numeric: true }));
    if (!selected.length) return resetFiles();
    $("uploadLabel").textContent = "Confirmar subida (" + selected.length + ")";
    $("cancelFiles").hidden = false;
};
$("cancelFiles").onclick = resetFiles;

$("upload").onclick = async () => {
    const title = $("name").value.trim();
    if (!title) return notify("Escribí el nombre antes de subir las imágenes.", true);
    if (!selected.length) return $("files").click();
    if (pages.length + selected.length > MAX_PAGES) return notify("El máximo es de 100 páginas.", true);
    const generation = session;
    lock(true);
    let result = "Imágenes agregadas. Guardá los cambios del catálogo.";
    let failed = false;
    try {
        const user = auth.currentUser;
        pendingSlug ||= current || createSlug(title);
        const total = selected.length;
        let optimizedCount = 0;
        for (let i = 0; i < total; i++) {
            if (generation !== session) return;
            $("progress").textContent = "Subiendo " + (i + 1) + " de " + total + " · " + selected[0].name;
            const { id, optimized } = await uploadPage(selected[0], pendingSlug, user);
            if (generation !== session) return;
            if (optimized) optimizedCount++;
            pages.push(id);
            selected.shift();
            changed();
        }
        if (optimizedCount) result += " Imágenes optimizadas: " + optimizedCount + ".";
    } catch (error) {
        failed = true;
        result = error.code?.startsWith("auth/") ? "No se pudo validar tu sesión. Revisá la conexión." : error.message;
    } finally {
        if (generation === session) {
            if (!selected.length) resetFiles();
            else {
                $("uploadLabel").textContent = "Reintentar (" + selected.length + ")";
                $("progress").textContent = "Pendiente · " + selected[0].name + ". " + result;
            }
            lock(false);
            renderPages();
            notify(result, failed);
        }
    }
};

async function save(published) {
    const title = $("name").value.trim();
    if (!title) return notify("Escribí el nombre del catálogo.", true);
    if ($("urls").value.trim() || selected.length) return notify("Agregá o quitá las imágenes pendientes antes de guardar.", true);
    if (published && !validPages(pages)) return notify("Agregá al menos una imagen para publicar.", true);
    if (published && [...$("grid").querySelectorAll("img")].some(img => !img.naturalWidth)) {
        return notify("Esperá a que carguen todas las páginas y revisá los permisos de Drive.", true);
    }
    const previous = library[current];
    if (previous?.published && !published && !confirm("¿Guardar como borrador y desactivar el enlace público?")) return;
    const slug = current || pendingSlug || createSlug(title);
    const record = { title, published, enabled: previous?.enabled !== false,
        revision: (previous?.revision || 0) + 1, updatedAt: serverTimestamp() };
    if (pages.length) record.pages = [...pages];
    const generation = session;
    lock(true);
    notify("Guardando…");
    try {
        await set(ref(rtdb, "catalogos/" + slug), record);
        if (generation !== session) return;
        library[slug] = { ...record, updatedAt: Date.now() };
        $("search").value = "";
        edit(slug);
        notify(!record.enabled ? "Guardado. El enlace sigue deshabilitado."
            : published ? "Catálogo publicado. Ya podés compartir el enlace." : "Borrador guardado.");
    } catch {
        if (generation === session) {
            lock(false);
            notify("No se guardó. Revisá tus permisos o si otra sesión modificó el catálogo. Tus cambios siguen aquí.", true);
        }
    } finally {
        if (generation === session) lock(false);
    }
}

$("search").oninput = renderList;
$("newBook").onclick = () => { if (discard()) { edit(null); $("name").focus(); } };
$("name").oninput = $("urls").oninput = changed;
$("append").onclick = addLinks;
$("save").onclick = () => save(!!library[current]?.published);
$("publish").onclick = () => save(!library[current]?.published);
$("copy").onclick = async () => {
    try {
        await navigator.clipboard.writeText($("link").value);
        notify("Enlace copiado.");
    } catch { $("link").select(); notify("Copiá el enlace seleccionado."); }
};
$("preview").onclick = () => {
    const dialog = $("proof");
    dialog.showModal();
    dialog.onclose = showReader(dialog.querySelector(".reader"),
        { title: $("name").value.trim() || "Vista previa", pages }, () => dialog.close());
};
