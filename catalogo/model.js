export const MAX_PAGES = 100;
export const slugPattern = /^[a-z0-9-]{1,48}-[a-f0-9]{16}$/;
const idPattern = /^[a-zA-Z0-9_-]{10,128}$/;

export function createSlug(title) {
    const name = title.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 48).replace(/^-|-$/g, "");
    const suffix = Array.from(crypto.getRandomValues(new Uint8Array(8)),
        byte => byte.toString(16).padStart(2, "0")).join("");
    return (name || "negocio") + "-" + suffix;
}

export function driveId(value) {
    let url;
    try { url = new URL(value); } catch { return null; }
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    let id;
    if (url.hostname === "drive.google.com" || url.hostname === "docs.google.com") {
        id = url.pathname.match(/^\/file\/(?:u\/\d+\/)?d\/([\w-]+)(?:\/(?:view|preview|edit)?)?$/)?.[1];
        if (/^\/(open|uc|thumbnail)$/.test(url.pathname)) id = url.searchParams.get("id");
    } else if (url.hostname === "lh3.googleusercontent.com") {
        id = url.pathname.match(/^\/d\/([\w-]+)(?:=[\w-]+)?$/)?.[1];
    }
    return id && idPattern.test(id) ? id : null;
}

export function imageUrl(id, size = 2000) {
    if (!idPattern.test(id)) throw new Error("Imagen de Drive no válida.");
    return "https://lh3.googleusercontent.com/d/" + id + "=s" + size + (size < 2000 ? "-rj" : "");
}

// Usar los mismos tamaños al girar o ajustar la ventana evita descargas casi idénticas.
export function readingSize(width, pixelRatio, zoom) {
    if (zoom) return 2000;
    const height = width * 11 / 8.5 * Math.min(pixelRatio, 2);
    return [800, 1024, 1280, 1600].find(size => size >= height) || 1600;
}

export function swipeStep(dx, dy, duration, width) {
    const distance = Math.abs(dx);
    if (distance < 1.25 * Math.abs(dy)) return 0;
    const threshold = Math.min(64, Math.max(32, width * 0.1));
    if (distance < threshold && !(distance >= 22 && duration < 220)) return 0;
    return dx < 0 ? 1 : -1;
}

// Drive puede tardar en generar una de las dos vistas al compartir un archivo.
export function loadImage(img, id, size, failed) {
    img.referrerPolicy = "no-referrer";
    img.onerror = () => {
        img.onerror = failed;
        img.src = "https://drive.google.com/thumbnail?id=" + id + "&sz=w" + size;
    };
    img.src = imageUrl(id, size);
}

export function validPages(pages) {
    return Array.isArray(pages) && pages.length > 0 && pages.length <= MAX_PAGES &&
        Array.from(pages).every(id => typeof id === "string" && idPattern.test(id));
}

// Índice base cero. La portada queda sola y las páginas interiores se agrupan por pares.
export function spread(index, count, wide) {
    const start = wide && index > 0 ? index - (index - 1) % 2 : index;
    return wide && start > 0 && start + 1 < count ? [start, start + 1] : [start];
}
