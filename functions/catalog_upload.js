const { createHash, randomUUID } = require("node:crypto");
const sharp = require("sharp");

const formats = new Set(["jpeg", "png", "webp"]);
const slugPattern = /^([a-z0-9-]{1,48})-[a-f0-9]{16}$/;

// El nombre de la carpeta no debe revelar el enlace completo del catálogo.
function folderName(slug) {
    const prefix = slugPattern.exec(slug)[1];
    return prefix + "-" + createHash("sha256").update(slug).digest("hex").slice(0, 16);
}

async function sendToDrive(payload) {
    const endpoint = process.env.CATALOG_DRIVE_ENDPOINT;
    if (!endpoint || !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(endpoint)) {
        throw new Error("drive_config");
    }
    // El token de Firebase nunca se envía al gestor de Drive.
    const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(135000)
    });
    if (!response.ok) throw new Error("drive_http_" + response.status);
    return response.json();
}

function createCatalogUpload({ verifyToken, upload = sendToDrive }) {
    return async (req, res) => {
        res.set("Cache-Control", "no-store");
        if (req.method !== "POST") return res.status(405).json({ error: "Método no permitido." });
        const token = /^Bearer (\S+)$/.exec(req.get("Authorization") || "")?.[1];
        let user;
        try {
            if (token) user = await verifyToken(token);
        } catch {
            return res.status(401).json({ error: "La sesión del panel venció. Volvé a entrar." });
        }
        if (!user?.uid || user.admin !== true) {
            return res.status(user ? 403 : 401).json({ error: "Se requiere una sesión de administrador." });
        }
        const { slug } = req.query;
        if (typeof slug !== "string" || !slugPattern.test(slug)) {
            return res.status(400).json({ error: "Identificador de catálogo no válido." });
        }
        const bytes = req.rawBody;
        let format;
        try {
            if (req.get("Content-Type") !== "application/octet-stream" || !Buffer.isBuffer(bytes) || !bytes.length) {
                throw new Error("body");
            }
            ({ format } = await sharp(bytes).metadata());
            if (!formats.has(format)) throw new Error("format");
        } catch {
            return res.status(422).json({ error: "No se pudo leer la imagen. Usá JPG, PNG o WebP." });
        }

        const folder = folderName(slug);
        try {
            const result = await upload({
                folderName: "catalogos",
                subfolderName: folder,
                inRoot: true,
                keepFiles: true,
                filename: randomUUID() + "." + format,
                mimeType: "image/" + format,
                base64: bytes.toString("base64")
            });
            if (result?.status !== "success") {
                if (/quota|storage|espacio|cuota/i.test(result?.message)) {
                    return res.status(507).json({ error: "Drive informó que se agotó el espacio o la cuota de uso." });
                }
                throw new Error("drive_rejected");
            }
            if (result.targetFolder !== folder || !/^[\w-]{10,128}$/.test(result.fileId)) {
                throw new Error("drive_response");
            }
            return res.status(200).json({ id: result.fileId });
        } catch (error) {
            console.error("catalog_upload", /^drive_\w+$/.test(error.message) ? error.message : error.name);
            return res.status(502).json({ error: "Drive no confirmó la subida. Revisá la carpeta del catálogo antes de reintentar." });
        }
    };
}

module.exports = { createCatalogUpload };
