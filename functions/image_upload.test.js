const assert = require("node:assert/strict");
const test = require("node:test");
const sharp = require("sharp");
const { avatarPath, createImageUploadHandler } = require("./image_upload");

function setup() {
    const writes = new Map();
    const bucket = {
        name: "demo-sensun.firebasestorage.app",
        file(path) {
            return {
                async getMetadata() {
                    if (!writes.has(path)) throw Object.assign(new Error(), { code: 404 });
                    return [{ ...writes.get(path).options.metadata, generation: "1" }];
                },
                async save(bytes, options) {
                    writes.set(path, { bytes, options });
                }
            };
        }
    };
    const google = { uid: "userA", firebase: { sign_in_provider: "google.com" } };
    const users = {
        client: google,
        moderator: { ...google, uid: "userB", admin: true },
        anonymous: { uid: "guest", firebase: { sign_in_provider: "anonymous" } }
    };
    const handler = createImageUploadHandler({
        verifyToken: async token => {
            if (!users[token]) throw new Error("Invalid token");
            return users[token];
        },
        getBucket: () => bucket
    });
    return { writes, handler };
}

async function invoke(handler, { token, body, kind = "avatar", origin, method = "POST" }) {
    const headers = {
        Authorization: token ? "Bearer " + token : undefined,
        "Content-Type": "application/octet-stream",
        Origin: origin
    };
    const response = {
        headers: {},
        set(name, value) { this.headers[name] = value; return this; },
        status(code) { this.code = code; return this; },
        json(data) { this.data = data; return this; },
        end() { return this; }
    };
    await handler({ method, query: { kind }, get: name => headers[name], rawBody: body }, response);
    return response;
}

test("image uploads require authenticated owners or administrators", async () => {
    const { handler, writes } = setup();
    assert.equal((await invoke(handler, {})).code, 401);
    assert.equal((await invoke(handler, { token: "expired" })).code, 401);
    assert.equal((await invoke(handler, { token: "anonymous" })).code, 403);
    assert.equal((await invoke(handler, { token: "client", kind: "public" })).code, 403);
    assert.equal((await invoke(handler, { token: "client", origin: "https://example.invalid" })).code, 403);
    assert.equal((await invoke(handler, { method: "OPTIONS", origin: "https://multiideassv.com" })).code, 204);
    assert.equal((await invoke(handler, { token: "client", body: Buffer.alloc(5 * 1024 * 1024 + 1) })).code, 413);
    assert.equal((await invoke(handler, { token: "client", body: Buffer.from("invalid image") })).code, 422);
    assert.equal(writes.size, 0);
});

test("avatars are normalized, stripped of metadata and replaced only at the owner's path", async () => {
    const { handler, writes } = setup();
    const body = await sharp({
        create: { width: 640, height: 480, channels: 3, background: "orange" }
    }).jpeg().withMetadata({ orientation: 1 }).toBuffer();
    const first = await invoke(handler, { token: "client", body });
    const second = await invoke(handler, { token: "client", body });
    assert.equal(first.code, 200);
    assert.equal(second.code, 200);
    assert.equal(writes.size, 1);
    const path = avatarPath("userA");
    const { bytes, options } = writes.get(path);
    const image = await sharp(bytes).metadata();
    assert.equal(image.format, "webp");
    assert.equal(image.width, 512);
    assert.equal(image.exif, undefined);
    assert.equal(options.preconditionOpts.ifGenerationMatch, "1");
    const url = new URL(second.data.url);
    assert.match(url.pathname, /avatars/);
    assert.equal(url.searchParams.get("token"), new URL(first.data.url).searchParams.get("token"));
    assert.equal(decodeURIComponent(url.pathname.split("/").at(-1)), path);

    const publicResponse = await invoke(handler, { token: "moderator", body, kind: "public" });
    assert.equal(publicResponse.code, 200);
    assert.match(decodeURIComponent(new URL(publicResponse.data.url).pathname), /sensunshop\/images\/public\//);
    assert.equal(writes.size, 2);
});
