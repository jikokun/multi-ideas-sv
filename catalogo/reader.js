import { loadImage, spread } from "./model.js";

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
        <div class="reader-stage"><div class="reader-book"></div></div>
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
    let startTouch;
    const events = new AbortController();

    function page(i) {
        const sheet = document.createElement("div");
        sheet.className = "reader-sheet";
        const img = new Image();
        img.alt = "Página " + (i + 1) + " de " + title;
        img.draggable = false;
        loadImage(img, pages[i], 2000, () => {
            sheet.textContent = "No se pudo cargar la página " + (i + 1) + ".";
            const retry = document.createElement("button");
            retry.type = "button";
            retry.textContent = "Reintentar";
            retry.onclick = e => { e.stopPropagation(); sheet.replaceWith(page(i)); };
            sheet.append(retry);
        });
        sheet.append(img);
        return sheet;
    }

    function draw(animate = false) {
        const before = visible;
        const previousSheets = Array.from(book.children).slice(0, before.length);
        visible = spread(index, pages.length, wide && !zoom);
        const forward = visible[0] > before[0];
        const scale = zoom ? 2.25 : 1;
        const width = Math.min((stage.clientWidth - 20) / visible.length, (stage.clientHeight - 16) * 8.5 / 11);
        book.style.setProperty("--sheet", Math.floor(width * scale) + "px");
        book.classList.toggle("paired", visible.length === 2);
        stage.classList.toggle("enlarged", zoom);
        stage.scrollTo(0, 0);
        book.replaceChildren(...visible.map(page));
        if (animate && before[0] !== visible[0] && !zoom && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
            const leaf = forward ? previousSheets.at(-1) : previousSheets[0];
            leaf.getAnimations().forEach(animation => animation.cancel());
            leaf.setAttribute("aria-hidden", "true");
            leaf.classList.add("turning");
            const paired = visible.length === 2;
            leaf.style.left = paired && forward ? "50%" : "0";
            leaf.style.transformOrigin = forward ? "left" : "right";
            book.append(leaf);
            const direction = forward ? -1 : 1;
            const flip = leaf.animate([
                { transform: "rotateY(0)", filter: "brightness(1)" },
                { transform: "rotateY(" + direction * 92 + "deg)", filter: "brightness(.7)" }
            ], { duration: 320, easing: "ease-in" });
            flip.onfinish = () => leaf.remove();
            if (paired) {
                const incoming = book.children[forward ? 0 : 1];
                incoming.style.transformOrigin = forward ? "right" : "left";
                const unfold = incoming.animate([
                    { transform: "rotateY(" + -direction * 90 + "deg)", filter: "brightness(.7)" },
                    { transform: "rotateY(0)", filter: "brightness(1)" }
                ], { duration: 310, delay: 300, easing: "ease-out", fill: "backwards" });
                if (before.length === 2) {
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
        range.value = index + 1;
        range.disabled = pages.length === 1;
        root.querySelector("output").textContent = visible.map(n => n + 1).join("–") + " / " + pages.length;
        control("prev").disabled = visible[0] === 0;
        control("next").disabled = visible.at(-1) === pages.length - 1;
        control("zoom").setAttribute("aria-pressed", zoom);
    }

    function go(to, animate = true) {
        if (to < 0 || to >= pages.length) return;
        index = to;
        draw(animate);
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
        if (zoom) return;
        const rect = book.getBoundingClientRect();
        if (e.clientX < rect.left + rect.width / 2) prev();
        else next();
    };
    stage.addEventListener("touchstart", e => {
        startTouch = e.touches.length === 1 ? e.touches[0] : null;
    }, { passive: true });
    stage.addEventListener("touchend", e => {
        if (!startTouch || zoom) return;
        const dx = e.changedTouches[0].clientX - startTouch.clientX;
        const dy = e.changedTouches[0].clientY - startTouch.clientY;
        startTouch = null;
        if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy)) {
            if (e.cancelable) e.preventDefault();
            if (dx < 0) next();
            else prev();
        }
    }, { passive: false });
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
        events.abort();
        resize.disconnect();
        root.replaceChildren();
    };
}
