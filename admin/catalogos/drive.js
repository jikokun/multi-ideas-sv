import { auth } from "/firebase-config.js";

const endpoint = "https://us-central1-sensunshopweb.cloudfunctions.net/uploadCatalogPage";
const types = ["image/jpeg", "image/png", "image/webp"];

// Dejar margen para la petición HTTP de Functions. Las imágenes más grandes
// se adaptan localmente sin modificar el original del dispositivo.
const transportBytes = 28_000_000;
async function prepare(file, optimize) {
    if (!types.includes(file.type)) throw new Error("Usá una imagen JPG, PNG o WebP.");
    if (!optimize) return file;
    const image = await createImageBitmap(file).catch(() => null);
    if (!image) throw new Error("El navegador no pudo abrir esta imagen. Podés pegar su enlace de Drive.");
    try {
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, 3600 / Math.max(image.width, image.height));
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/webp", 0.94));
        if (!blob) throw new Error("No se pudo preparar la imagen para el visor.");
        return blob;
    } finally {
        image.close();
    }
}

export async function uploadPage(file, slug, user) {
    if (!user || user !== auth.currentUser) throw new Error("La sesión del panel cambió.");
    let optimized = file.size > transportBytes;
    async function send() {
        const body = await prepare(file, optimized);
        if (user !== auth.currentUser) throw new Error("La sesión del panel cambió.");
        const token = await user.getIdToken();
        return fetch(endpoint + "?slug=" + encodeURIComponent(slug), {
            method: "POST",
            headers: { Authorization: "Bearer " + token, "Content-Type": "application/octet-stream" },
            body
        }).catch(() => { throw new Error("No se pudo conectar al servicio de subida. Revisá tu conexión."); });
    }
    let response = await send();
    if (response.status === 413 && !optimized) {
        optimized = true;
        response = await send();
    }
    const result = await response.json().catch(() => null);
    if (!response.ok || !/^[\w-]{10,128}$/.test(result?.id)) {
        throw new Error(result?.error || "El servicio de subida no respondió correctamente. Intentá de nuevo.");
    }
    return { id: result.id, optimized };
}
