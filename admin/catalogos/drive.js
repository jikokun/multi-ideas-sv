import { auth, GoogleAuthProvider, reauthenticateWithPopup } from "/firebase-config.js";

const types = ["image/jpeg", "image/png", "image/webp"];

export async function connectDrive() {
    const provider = new GoogleAuthProvider();
    provider.addScope("https://www.googleapis.com/auth/drive.file");
    const result = await reauthenticateWithPopup(auth.currentUser, provider);
    const token = GoogleAuthProvider.credentialFromResult(result)?.accessToken;
    if (!token) throw new Error("No se pudo conectar a Drive.");

    async function request(path, options = {}) {
        const response = await fetch("https://www.googleapis.com/" + path, {
            ...options,
            headers: { Authorization: "Bearer " + token, ...options.headers }
        });
        if (!response.ok) {
            if (response.status === 401) throw new Error("Volvé a conectar Drive para continuar.");
            throw new Error("Drive rechazó la operación. Revisá el acceso, la API de Drive y el espacio disponible.");
        }
        return response.json();
    }

    function post(path, body) {
        return request("drive/v3/files" + path, {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
        });
    }

    // Busca solo carpetas creadas por esta aplicación. La carpeta permanece privada.
    async function folderFor(slug) {
        const q = "trashed=false and mimeType='application/vnd.google-apps.folder' and " +
            "appProperties has { key='catalogo' and value='" + slug + "' }";
        const { files } = await request("drive/v3/files?q=" + encodeURIComponent(q) + "&fields=files(id)");
        if (files.length) return files[0].id;
        const folder = await post("", {
            name: "Catálogo · " + slug, mimeType: "application/vnd.google-apps.folder",
            appProperties: { catalogo: slug }
        });
        return folder.id;
    }

    async function upload(file, folder) {
        if (!types.includes(file.type) || file.size > 5_000_000) {
            throw new Error("Usá imágenes JPG, PNG o WebP de hasta 5 MB.");
        }
        const bitmap = await createImageBitmap(file).catch(() => null);
        if (!bitmap) throw new Error("No se pudo leer la imagen.");
        bitmap.close();
        const boundary = "catalogo-" + crypto.randomUUID();
        const metadata = JSON.stringify({ name: file.name, parents: [folder] });
        const body = new Blob([
            "--" + boundary + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" + metadata,
            "\r\n--" + boundary + "\r\nContent-Type: " + file.type + "\r\n\r\n", file,
            "\r\n--" + boundary + "--\r\n"
        ], { type: "multipart/related; boundary=" + boundary });
        const { id } = await request("upload/drive/v3/files?uploadType=multipart&fields=id", { method: "POST", body });
        try {
            await post("/" + id + "/permissions", { type: "anyone", role: "reader", allowFileDiscovery: false });
        } catch {
            throw new Error("Se guardó en Drive, pero no se pudo compartir. Revisá los permisos y pegá el enlace.");
        }
        return id;
    }
    return { folderFor, upload };
}
