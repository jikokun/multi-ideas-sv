const test = require("node:test");
const assert = require("node:assert/strict");
const sharp = require("sharp");
const { randomBytes } = require("node:crypto");
const { createCatalogUpload } = require("./catalog_upload");

const slug = "menu-mr-taco-1234567890abcdef";
async function request({ token = "admin", name = slug, bytes, upload } = {}) {
    const handler = createCatalogUpload({
        verifyToken: async value => {
            if (value === "expired") throw new Error("expired");
            return { uid: "test", admin: value === "admin" };
        }, upload: upload || (async () => { throw new Error("unexpected upload"); })
    });
    const req = {
        get: header => header === "Authorization" ? (token ? "Bearer " + token : "") : "application/octet-stream",
        method: "POST", query: { slug: name }, rawBody: bytes
    };
    return handler(req, { set() {}, status(code) { return { json: body => ({ code, body }) }; } });
}

test("rechaza sesiones ajenas, rutas arbitrarias y archivos falsos", async () => {
    for (const [token, expected] of [["", 401], ["expired", 401], ["member", 403]]) {
        assert.equal((await request({ token })).code, expected);
    }
    assert.equal((await request({ name: "../otras" })).code, 400);
    assert.equal((await request({ bytes: Buffer.from("falso") })).code, 422);
});

test("sube originales de más de 5 MB y conserva una carpeta estable y archivos distintos", async () => {
    const bytes = await sharp(randomBytes(1600 * 1400 * 3), { raw: { width: 1600, height: 1400, channels: 3 } }).png().toBuffer();
    assert.ok(bytes.length > 5_000_000);
    const sent = [];
    const upload = async payload => {
        sent.push(payload);
        return { status: "success", targetFolder: payload.subfolderName, fileId: "file_1234567890" };
    };
    for (const name of [slug, slug, slug.replace("1234", "5678")]) {
        assert.deepEqual(await request({ bytes, upload, name }), { code: 200, body: { id: "file_1234567890" } });
    }
    const [first, second, other] = sent;
    assert.equal(first.folderName, "catalogos");
    assert.equal(first.inRoot, true);
    assert.equal(first.keepFiles, true);
    assert.equal(first.mimeType, "image/png");
    assert.deepEqual(Buffer.from(first.base64, "base64"), bytes);
    assert.notEqual(first.filename, second.filename);
    assert.equal(first.subfolderName, second.subfolderName);
    assert.notEqual(first.subfolderName, slug);
    assert.notEqual(first.subfolderName, other.subfolderName);
    assert.equal((await request({ bytes, upload: async () => ({ status: "error", message: "storage quota" }) })).code, 507);
});
