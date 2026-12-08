const { randomUUID } = require("node:crypto");
const sharp = require("sharp");

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_FORMATS = new Set(["jpeg", "png", "webp"]);
const ALLOWED_ORIGINS = new Set([
    "https://multiideassv.com",
    "https://www.multiideassv.com",
    "https://sensunshopweb.web.app",
    "https://sensunshopweb.firebaseapp.com"
]);

function avatarPath(uid) {
    return 'sensunshop/images/avatars/' + Buffer.from(uid, "utf8").toString("base64url") + '.webp';
}

async function normalizeImage(bytes, avatar) {
    const image = sharp(bytes, { limitInputPixels: 25_000_000 });
    const metadata = await image.metadata();
    if (!ALLOWED_FORMATS.has(metadata.format) || (metadata.pages || 1) > 1) {
        throw new Error("Formato de imagen no permitido.");
    }
    const size = avatar ? 512 : 1600;
    return image.rotate().resize(size, size, { fit: "inside", withoutEnlargement: true })
        .webp({ quality: 82 }).toBuffer();
}

async function storeImage(bucket, uid, avatar, data) {
    const path = avatar ? avatarPath(uid) : 'sensunshop/images/public/' + randomUUID() + '.webp';
    const file = bucket.file(path);

    for (let attempt = 0; attempt < 3; attempt++) {
        let generation = 0;
        let token = randomUUID();
        if (avatar) {
            try {
                const [metadata] = await file.getMetadata();
                generation = metadata.generation;
                token = metadata.metadata?.firebaseStorageDownloadTokens || token;
            } catch (error) {
                if (Number(error.code) !== 404) throw error;
            }
        }

        try {
            await file.save(data, {
                resumable: false,
                preconditionOpts: { ifGenerationMatch: generation },
                metadata: {
                    contentType: "image/webp",
                    cacheControl: avatar ? "private, no-store" : "public, max-age=86400",
                    metadata: { firebaseStorageDownloadTokens: token }
                }
            });
            return 'https://firebasestorage.googleapis.com/v0/b/' + bucket.name + '/o/' +
                encodeURIComponent(path) + '?alt=media&token=' + encodeURIComponent(token) +
                (avatar ? '#' + randomUUID() : '');
        } catch (error) {
            if (!avatar || Number(error.code) !== 412 || attempt === 2) throw error;
        }
    }
}

function createImageUploadHandler({ verifyToken, getBucket }) {
    return async (req, res) => {
        res.set("Cache-Control", "no-store");
        res.set("Vary", "Origin");
        const origin = req.get("Origin");
        if (origin && !ALLOWED_ORIGINS.has(origin)) {
            return res.status(403).json({ error: "Origen no autorizado." });
        }
        if (origin) {
            res.set("Access-Control-Allow-Origin", origin);
            res.set("Access-Control-Allow-Methods", "POST");
            res.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
        }
        if (req.method === "OPTIONS") return res.status(204).end();
        if (req.method !== "POST") return res.status(405).json({ error: "Método no permitido." });

        const bearer = /^Bearer ([^\s]+)$/.exec(req.get("Authorization") || "");
        if (!bearer) return res.status(401).json({ error: "Inicia sesión para subir una imagen." });
        let user;
        try {
            user = await verifyToken(bearer[1]);
        } catch (_) {
            return res.status(401).json({ error: "Sesión vencida o inválida." });
        }

        const kind = req.query.kind;
        if (kind !== "avatar" && kind !== "public") {
            return res.status(400).json({ error: "Tipo de imagen inválido." });
        }
        const avatar = kind === "avatar";
        const provider = user?.firebase?.sign_in_provider;
        const authorized = avatar ? provider === "google.com" : user?.admin === true;
        if (!user?.uid || !authorized) {
            return res.status(403).json({ error: "Tu cuenta no tiene permiso para subir esta imagen." });
        }
        const bytes = req.rawBody;
        if (req.get("Content-Type") !== "application/octet-stream" || !Buffer.isBuffer(bytes) || !bytes.length) {
            return res.status(400).json({ error: "Selecciona una imagen válida." });
        }
        if (bytes.length > MAX_BYTES) return res.status(413).json({ error: "La imagen supera el límite de 5 MB." });

        let image;
        try {
            image = await normalizeImage(bytes, avatar);
        } catch (_) {
            return res.status(422).json({ error: "Selecciona una imagen JPEG, PNG o WebP válida." });
        }

        try {
            const url = await storeImage(getBucket(), user.uid, avatar, image);
            return res.status(200).json({ url });
        } catch (error) {
            console.error("Sensun Shop image storage failed", { code: error.code || "storage_error" });
            return res.status(500).json({ error: "El servicio de imágenes no está disponible." });
        }
    };
}

module.exports = { avatarPath, createImageUploadHandler };
