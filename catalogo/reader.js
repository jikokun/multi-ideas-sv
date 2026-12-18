import { loadImage, readingSize, spread, swipeStep } from "./model.js?v=3";

const icons = {
    book: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
    prev: "M15 5l-7 7 7 7",
    next: "M9 5l7 7-7 7",
    zoom: "M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0Zm-2 6 6 6M6 10h8M10 6v8",
    full: "M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6",
    share: "M8 12H6v9h12v-9h-2M12 15V2m-5 5 5-5 5 5",
    close: "M5 5l14 14M19 5 5 19"
};

function icon(name) {
    return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
}

function button(name, label) {
    return `<button type="button" data-control="${name}" title="${label}" aria-label="${label}">${icon(name)}</button>`;
}

export function showReader(root, { title, pages }, close) {
    root.innerHTML = `
        <div class="reader-bar">
            ${icon("book")}<strong></strong>
            ${button("zoom", "Ampliar o reducir")}
            ${button("full", "Pantalla completa")}
            ${close ? button("close", "Cerrar vista previa") : button("share", "Compartir catálogo")}
        </div>
        <div class="reader-stage"><div class="reader-book"></div>
            <span class="reader-swipe-hint" hidden>‹ &nbsp; Deslizá para pasar página &nbsp; ›</span>
        </div>
        <div class="reader-controls">
            ${button("prev", "Página anterior")}
            <output aria-live="polite"></output>
            <input type="range" aria-label="Ir a página" min="1" max="${pages.length}">
            ${button("next", "Página siguiente")}
        </div>`;
    root.querySelector("strong").textContent = title;
    const stage = root.querySelector(".reader-stage");
    const book = root.querySelector(".reader-book");
    const range = root.querySelector("input");
    const control = name => root.querySelector(`[data-control="${name}"]`);
    let index = 0, visible = [], wide = false, zoom = false;
    const hint = stage.querySelector(".reader-swipe-hint");
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    const cache = new Map();
    let drag, suppressClick = false, renderId = 0, size;
    const events = new AbortController();

    // Conservar la imagen decodificada para pasar de hoja sin otra descarga.
    function request(i, resolution, priority) {
        const key = i + ":" + resolution;
        const existing = cache.get(key);
        if (existing) {
            if (priority === "high") existing.img.fetchPriority = "high";
            return existing;
        }
        const img = new Image();
        img.decoding = "async";
        img.fetchPriority = priority;
        img.alt = "Página " + (i + 1) + " de " + title;
        img.draggable = false;
        const entry = { img, i, resolution };
        cache.set(key, entry);
        entry.ready = new Promise(resolve => {
            img.onload = async () => {
                if (img.decode) await img.decode().catch(() => {});
                resolve(true);
            };
            loadImage(img, pages[i], resolution, () => {
                cache.delete(key);
                resolve(false);
            });
        });
        return entry;
    }

    function preload(turn) {
        if (turn !== renderId || zoom || navigator.connection?.saveData) return;
        const ahead = visible.at(-1) + 1;
        const behind = visible[0] - 1;
        for (const i of [ahead, ahead + 1, behind, behind - 1]) {
            if (i >= 0 && i < pages.length) request(i, size, "low");
        }
    }

    function page(i, entry) {
        const sheet = document.createElement("div");
        sheet.className = "reader-sheet pending";
        const preview = zoom && cache.get(i + ":" + size)?.img;
        if (preview?.complete && preview.naturalWidth) sheet.append(preview);
        else sheet.textContent = "Cargando página " + (i + 1) + "…";
        entry.ready.then(loaded => {
            if (!book.contains(sheet)) return;
            sheet.classList.remove("pending");
            if (loaded) {
                sheet.replaceChildren(entry.img);
                return;
            }
            if (sheet.querySelector("img")) return;
            sheet.textContent = "No se pudo cargar la página " + (i + 1) + ".";
            const retry = document.createElement("button");
            retry.type = "button";
            retry.textContent = "Reintentar";
            retry.onclick = e => { e.stopPropagation(); draw(); };
            sheet.append(retry);
        });
        return sheet;
    }

    function draw(animate = false, offset = 0) {
        resetDrag();
        book.getAnimations().forEach(animation => animation.cancel());
        const turn = ++renderId;
        const before = visible;
        const previousSheets = Array.from(book.children).slice(0, before.length);
        visible = spread(index, pages.length, wide && !zoom);
        const forward = visible[0] > before[0];
        if (!zoom) stage.classList.remove("enlarged");
        const scale = zoom ? 2.25 : 1;
        const width = Math.min((stage.clientWidth - 20) / visible.length, (stage.clientHeight - 16) * 8.5 / 11);
        const resolution = readingSize(width, window.devicePixelRatio, zoom);
        if (!zoom) size = resolution;
        for (const [key, item] of cache) {
            const nearby = item.i >= visible[0] - 2 && item.i <= visible.at(-1) + 2;
            if (nearby && (item.resolution === size || (zoom && item.i === index))) continue;
            cache.delete(key);
            if (!item.img.complete) {
                item.img.onload = item.img.onerror = null;
                item.img.removeAttribute("src");
            }
        }
        const requested = visible.map(i => request(i, resolution, "high"));
        Promise.all(requested.map(item => item.ready)).then(() => preload(turn));
        book.style.setProperty("--sheet", Math.floor(width * scale) + "px");
        book.classList.toggle("paired", visible.length === 2);
        stage.classList.toggle("enlarged", zoom);
        hint.hidden = zoom || index !== 0 || pages.length < 2 || stage.clientHeight - width * 11 / 8.5 < 106;
        stage.scrollTo(0, 0);
        book.replaceChildren(...visible.map((i, pos) => page(i, requested[pos])));
        if (animate && before.length && before[0] !== visible[0] && !zoom && !reducedMotion.matches) {
            animateTurn(previousSheets, forward, width, offset);
        }
        range.value = index + 1;
        range.disabled = pages.length === 1;
        root.querySelector("output").textContent = visible.map(n => n + 1).join("–") + " / " + pages.length;
        control("prev").disabled = visible[0] === 0;
        control("next").disabled = visible.at(-1) === pages.length - 1;
        control("zoom").setAttribute("aria-pressed", zoom);
    }

    function animateTurn(previousSheets, forward, width, offset) {
        const leaf = forward ? previousSheets.at(-1) : previousSheets[0];
        leaf.getAnimations().forEach(animation => animation.cancel());
        leaf.setAttribute("aria-hidden", "true");
        leaf.classList.add("turning");
        const paired = visible.length === 2;
        leaf.style.left = paired && forward ? "50%" : "0";
        leaf.style.transformOrigin = forward ? "left" : "right";
        book.append(leaf);
        const direction = forward ? -1 : 1;
        if (offset && !paired && previousSheets.length === 1) {
            const options = { duration: 195, easing: "cubic-bezier(.22,.7,.27,1)" };
            const slide = dx => ({ transform: "translate3d(" + dx + "px,0,0)" });
            leaf.animate([slide(offset), slide(direction * width)], options).onfinish = () => leaf.remove();
            book.firstElementChild.animate([slide(offset - direction * width), slide(0)], options);
            return;
        }
        const flip = leaf.animate([
            { transform: "rotateY(0)", filter: "brightness(1)" },
            { transform: "rotateY(" + direction * 92 + "deg)", filter: "brightness(.7)" }
        ], { duration: 205, easing: "ease-in" });
        flip.onfinish = () => leaf.remove();
        if (paired) {
            const incoming = book.children[forward ? 0 : 1];
            incoming.style.transformOrigin = forward ? "right" : "left";
            const unfold = incoming.animate([
                { transform: "rotateY(" + -direction * 90 + "deg)", filter: "brightness(.7)" },
                { transform: "rotateY(0)", filter: "brightness(1)" }
            ], { duration: 200, delay: 190, easing: "ease-out", fill: "backwards" });
            if (previousSheets.length === 2) {
                const under = previousSheets[forward ? 0 : 1];
                under.getAnimations().forEach(animation => animation.cancel());
                under.classList.add("turning");
                under.setAttribute("aria-hidden", "true");
                under.style.left = forward ? "0" : "50%";
                under.style.zIndex = "0";
                book.append(under);
                unfold.onfinish = () => under.remove();
            }
        }
    }

    function go(to, animate = true, offset = 0) {
        if (to < 0 || to >= pages.length || to === index) return;
        index = to;
        draw(animate, offset);
    }
    const next = () => go(visible.at(-1) + 1);
    const prev = () => go(visible[0] - 1);
    control("next").onclick = next;
    control("prev").onclick = prev;
    range.oninput = () => go(Number(range.value) - 1, false);
    control("zoom").onclick = () => { zoom = !zoom; draw(); };
    if (!document.fullscreenEnabled || close) control("full").hidden = true;
    control("full").onclick = async () => {
        try {
            if (document.fullscreenElement) await document.exitFullscreen();
            else await root.requestFullscreen();
        } catch { control("full").hidden = true; }
    };
    if (close) control("close").onclick = close;
    else control("share").onclick = async () => {
        try {
            if (navigator.share) return await navigator.share({ title, url: location.href });
            await navigator.clipboard.writeText(location.href);
            const share = control("share");
            share.textContent = "Copiado";
            setTimeout(() => { share.innerHTML = icon("share"); }, 2000);
        } catch (error) {
            if (error.name !== "AbortError") window.prompt("Copiá el enlace", location.href);
        }
    };
    book.onclick = e => {
        if (zoom || suppressClick || window.visualViewport?.scale > 1) return;
        const rect = book.getBoundingClientRect();
        if (e.clientX < rect.left + rect.width / 2) prev();
        else next();
    };

    function resetDrag() {
        drag?.neighbor?.remove();
        drag = null;
        book.style.transform = "";
    }
    stage.addEventListener("pointerdown", e => {
        suppressClick = false;
        if (!e.isPrimary || zoom || e.button !== 0 || e.target.closest("button") || window.visualViewport?.scale > 1) {
            suppressClick = true;
            return resetDrag();
        }
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp, offset: 0 };
    });
    stage.addEventListener("pointermove", e => {
        if (!drag || drag.id !== e.pointerId) return;
        const dx = e.clientX - drag.x;
        const dy = e.clientY - drag.y;
        if (!suppressClick && Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
        suppressClick = true;
        if (Math.abs(dy) > Math.abs(dx)) return resetDrag();
        if (!stage.hasPointerCapture(e.pointerId)) stage.setPointerCapture(e.pointerId);
        if (reducedMotion.matches || wide) return;
        const edge = dx > 0 ? visible[0] === 0 : visible.at(-1) === pages.length - 1;
        const target = index - Math.sign(dx);
        if (drag.target !== target) {
            drag.neighbor?.remove();
            drag.target = target;
            if (!edge && dx !== 0) {
                drag.neighbor = page(target, request(target, size, "high"));
                drag.neighbor.classList.add("neighbor");
                drag.neighbor.setAttribute("aria-hidden", "true");
                drag.neighbor.style.left = dx < 0 ? "100%" : "-100%";
                book.append(drag.neighbor);
            }
        }
        drag.offset = Math.sign(dx) * Math.min(Math.abs(dx) * (edge ? 0.12 : 0.8), stage.clientWidth * 0.6);
        book.style.transform = "translate3d(" + drag.offset + "px,0,0)";
    });
    stage.addEventListener("pointerup", e => {
        if (!drag || drag.id !== e.pointerId) return;
        const { x, y, time, offset } = drag;
        resetDrag();
        const step = swipeStep(e.clientX - x, e.clientY - y, e.timeStamp - time, stage.clientWidth);
        const to = step > 0 ? visible.at(-1) + 1 : visible[0] - 1;
        if (step && to >= 0 && to < pages.length) {
            suppressClick = true;
            go(to, true, offset);
        } else if (offset) {
            book.animate([{ transform: "translateX(" + offset + "px)" }, { transform: "none" }], { duration: 135 });
        }
    });
    stage.addEventListener("pointercancel", resetDrag);
    stage.addEventListener("lostpointercapture", e => {
        if (e.target === stage && drag?.id === e.pointerId) resetDrag();
    });
    document.addEventListener("keydown", e => {
        if (e.target === range || e.altKey || e.ctrlKey || e.metaKey) return;
        const action = { ArrowRight: next, ArrowLeft: prev, Home: () => go(0), End: () => go(pages.length - 1) }[e.key];
        if (action) { e.preventDefault(); action(); }
    }, { signal: events.signal });
    const resize = new ResizeObserver(() => {
        wide = stage.clientWidth >= 760 && stage.clientWidth > stage.clientHeight;
        draw();
    });
    resize.observe(stage);
    return () => {
        renderId++;
        cache.clear();
        events.abort();
        resize.disconnect();
        root.replaceChildren();
    };
}
