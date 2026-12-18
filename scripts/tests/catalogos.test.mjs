import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createSlug, driveId, imageUrl, readingSize, spread, swipeStep, validPages } from "../../catalogo/model.js";

const id = "1A2b3c4D5_e-fgHIJ";
const readRules = async name => JSON.parse(await readFile(new URL("../../" + name, import.meta.url), "utf8"));
const prod = await readRules("database.production.rules.json");

test("cada negocio recibe una dirección distinta y apta para Firebase", () => {
    const pattern = /^artesanias-ana-[a-f0-9]{16}$/;
    const slug = createSlug("  Artesanías / Ana! ");
    assert.match(slug, pattern);
    assert.notEqual(slug, createSlug("Artesanías Ana"));
    assert.match(createSlug("..."), /^negocio-/);
    assert.ok(createSlug("a".repeat(90)).length <= 65);
});

test("solo se aceptan archivos en Drive y se guardan los identificadores", () => {
    for (const link of ["https://drive.google.com/file/d/" + id + "/view?usp=sharing",
        "https://drive.google.com/open?id=" + id, "https://drive.google.com/uc?export=view&id=" + id,
        imageUrl(id), "https://lh3.googleusercontent.com/d/" + id]) assert.equal(driveId(link), id);
    for (const link of ["https://drive.google.com/drive/folders/" + id, "javascript:alert(1)",
        "https://drive.google.com.example.com/open?id=" + id, "https://drive.google.com/open?id=123",
        "https://drive.google.com/open?id=../secret.txt"]) assert.equal(driveId(link), null);
    assert.ok(validPages([id]));
    for (const pages of [[], [null], ["https://example.com"], Array(101).fill(id)]) assert.equal(validPages(pages), false);
});

test("el visor limita la resolución al leer y reserva el detalle original para el zoom", () => {
    assert.equal(readingSize(370, 3, false), 1024);
    assert.equal(readingSize(600, 2, false), 1600);
    assert.equal(readingSize(1200, 3, false), 1600);
    assert.equal(readingSize(370, 3, true), 2000);
    assert.equal(driveId(imageUrl(id, 1024)), id);
    assert.match(imageUrl(id, 1024), /=s1024-rj$/);
    assert.match(imageUrl(id, 2000), /=s2000$/);
});

test("los gestos horizontales avanzan o retroceden sin confundir toques ni desplazamiento vertical", () => {
    assert.equal(swipeStep(-90, 4, 360, 390), 1);
    assert.equal(swipeStep(65, -20, 480, 390), -1);
    assert.equal(swipeStep(-25, 3, 110, 390), 1);
    assert.equal(swipeStep(-25, 3, 440, 390), 0);
    assert.equal(swipeStep(3, 1, 100, 390), 0);
    assert.equal(swipeStep(-55, 120, 160, 390), 0);
    assert.equal(swipeStep(70, 66, 180, 390), 0);
});

test("la portada, los pares y la última página quedan accesibles en ambas orientaciones", () => {
    for (let count = 1; count <= 100; count++) {
        for (const wide of [true, false]) {
            let i = 0;
            while (i < count) {
                const visible = spread(i, count, wide);
                assert.equal(visible[0], i);
                if (!i || !wide || i === count - 1) assert.deepEqual(visible, [i]);
                else assert.deepEqual(visible, [i, i + 1]);
                for (const page of visible) assert.deepEqual(spread(page, count, wide), visible);
                i = visible.at(-1) + 1;
            }
            assert.equal(i, count);
        }
    }
});

test("ambos conjuntos de reglas protegen los mismos catálogos", async () => {
    assert.deepEqual(prod.rules.catalogos, (await readRules("database.rules.json")).rules.catalogos);
});

const host = process.env.FIREBASE_DATABASE_EMULATOR_HOST;
test("emulador RTDB: borradores privados, lectura individual y protección de versiones", { skip: !host }, async () => {
    assert.match(host, /^(localhost|127\.0\.0\.1):\d+$/);
    const ns = "demo-catalogos-test";
    const base = "http://" + host;
    const rules = await fetch(base + "/.settings/rules.json?ns=" + ns, {
        method: "PUT", headers: { Authorization: "Bearer owner" }, body: JSON.stringify(prod)
    });
    assert.ok(rules.ok, await rules.text());
    const path = "/catalogos/" + createSlug("prueba");
    const time = Math.floor(Date.now() / 1000);
    function request(admin, data, location = path) {
        const url = new URL(base + location + ".json?ns=" + ns);
        if (admin !== null) {
            const claims = { sub: "test", user_id: "test", admin, aud: ns, iss: "https://securetoken.google.com/" + ns,
                iat: time, auth_time: time, exp: time + 3600, firebase: { sign_in_provider: "google.com" } };
            url.searchParams.set("auth", [{ alg: "none", typ: "JWT" }, claims].map(value =>
                Buffer.from(JSON.stringify(value)).toString("base64url")).join(".") + ".");
        }
        return fetch(url, data ? { method: "PUT", body: JSON.stringify(data) } : {}).then(r => r.status);
    }
    const draft = { title: "Prueba", published: false, revision: 1, updatedAt: { ".sv": "timestamp" } };
    assert.equal(await request(null, draft), 401);
    assert.equal(await request(false, draft), 401);
    assert.equal(await request(true, draft), 200);
    assert.equal(await request(true, draft), 401);
    assert.equal(await request(null), 401);
    assert.equal(await request(false), 401);
    assert.equal(await request(true, undefined, "/catalogos"), 200);
    const live = { ...draft, published: true, revision: 2 };
    assert.equal(await request(true, live), 401);
    assert.equal(await request(true, { ...live, pages: ["https://example.org/file"] }), 401);
    assert.equal(await request(true, { ...live, pages: Array(101).fill(id) }), 401);
    assert.equal(await request(true, { ...live, pages: [id] }), 200);
    assert.equal(await request(null), 200);
    assert.equal(await request(null, undefined, "/catalogos"), 401);
    assert.equal(await request(false, { ...draft, revision: 3 }), 401);
    const paused = { ...live, pages: [id], enabled: false, revision: 3 };
    assert.equal(await request(true, { ...paused, enabled: "false" }), 401);
    assert.equal(await request(true, paused), 200);
    assert.equal(await request(null), 401);
    assert.equal(await request(false), 401);
    assert.equal(await request(null, undefined, path + "/pages"), 401);
    assert.equal(await request(true), 200);
    assert.equal(await request(false, { ...paused, enabled: true, revision: 4 }), 401);
    assert.equal(await request(true, { ...paused, enabled: true, revision: 4 }), 200);
    assert.equal(await request(null), 200);
    assert.equal(await request(true, { ...draft, revision: 5 }), 200);
    assert.equal(await request(null), 401);
});
