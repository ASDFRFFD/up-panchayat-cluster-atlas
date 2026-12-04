(() => {
  const canvas = document.getElementById("map");
  const ctx = canvas.getContext("2d");
  const tip = document.getElementById("tip");
  const rail = document.getElementById("rail");
  const railFill = document.getElementById("railFill");
  const railBtns = [...document.querySelectorAll(".r-btn")];
  const stops = [...document.querySelectorAll(".stop")];

  let summary = null;
  let insights = null;
  let bySlug = new Map();
  let features = [];
  let bounds = { minX: 77, maxX: 85, minY: 23.8, maxY: 30.5 };
  let districtCache = new Map();

  let mode = "cover";
  let hoverSlug = null;
  let rafId = null;
  let lastFrame = 0;
  let anim = {
    zoom: 0,
    targetZoom: 0,
    morph: 0,
    targetMorph: 0,
    cx: 0.5,
    cy: 0.5,
    targetCx: 0.5,
    targetCy: 0.5,
    scale: 1,
    targetScale: 1,
  };

  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const fmtIN = (n) => Number(n).toLocaleString("en-IN");

  function hexToRgb(hex) {
    const h = hex.replace("#", "");
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function mixColor(c1, c2, t) {
    const a = hexToRgb(c1), b = hexToRgb(c2);
    return `rgb(${Math.round(lerp(a[0], b[0], t))},${Math.round(lerp(a[1], b[1], t))},${Math.round(lerp(a[2], b[2], t))})`;
  }

  function scheduleDraw() {
    if (!rafId) {
      lastFrame = performance.now();
      rafId = requestAnimationFrame(draw);
    }
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    scheduleDraw();
    if (summary) drawScatter();
  }
  window.addEventListener("resize", resize);
  resize();

  function projectRing(ring) {
    return ring.map(([lon, lat]) => [
      (lon - bounds.minX) / (bounds.maxX - bounds.minX),
      1 - (lat - bounds.minY) / (bounds.maxY - bounds.minY),
    ]);
  }

  function prepareFeatures(geojson) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const f of geojson.features) {
      const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
      for (const poly of polys) {
        for (const ring of poly) {
          for (const [x, y] of ring) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
    }
    bounds = { minX, maxX, minY, maxY };

    const sorted = [...summary.districts].sort((a, b) => b.clusters - a.clusters);
    const rankMap = new Map(sorted.map((d, i) => [d.slug, i]));

    features = geojson.features.map((f) => {
      const slug = f.properties.slug;
      const d = bySlug.get(slug);
      const rawPolys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
      const rings = rawPolys.map((poly) => poly.map(projectRing));

      let bestRing = rings[0][0];
      for (const poly of rings) {
        if (poly[0].length > bestRing.length) bestRing = poly[0];
      }
      let sx = 0, sy = 0;
      for (const [x, y] of bestRing) {
        sx += x;
        sy += y;
      }

      return {
        slug,
        name: f.properties.name,
        data: d,
        rank: rankMap.get(slug) ?? 0,
        rings,
        cx: sx / bestRing.length,
        cy: sy / bestRing.length,
        gridRect: null,
        screenPolys: [],
      };
    });
  }

  function getDistrictFill(f) {
    const d = f.data;
    if (!d) return "#dcdbd5";
    const isHover = f.slug === hoverSlug;

    if (mode === "cover") {
      if (f.slug === "sitapur") return isHover ? "#fb8849" : "rgba(251, 136, 73, 0.62)";
      if (f.slug === "jaunpur") return isHover ? "#437248" : "rgba(67, 114, 72, 0.5)";
      if (f.slug === "lucknow") return isHover ? "#121641" : "rgba(18, 22, 65, 0.42)";
      if (f.slug === "prayagraj") return isHover ? "#6f97cf" : "rgba(111, 151, 207, 0.52)";
      return isHover ? "#d8cebc" : "#e7dfd0";
    }
    if (mode === "clusters") {
      const t = clamp((d.clusters - 47) / (432 - 47), 0, 1);
      return isHover ? "#fb8849" : mixColor("#ede6d8", "#121641", Math.pow(t, 0.85));
    }
    if (mode === "zoom") {
      return f.slug === "lucknow" ? "#fb8849" : "#e5ddd0";
    }
    if (mode === "density") {
      const t = clamp((d.avgGps - 1.87) / (5.0 - 1.87), 0, 1);
      if (isHover) return "#121641";
      return t < 0.5 ? mixColor("#b8402f", "#e8e6df", t * 2) : mixColor("#e8e6df", "#3557b7", (t - 0.5) * 2);
    }
    if (mode === "pop") {
      const t = clamp((d.pop - 239006) / (4217427 - 239006), 0, 1);
      return isHover ? "#121641" : mixColor("#f5e2cf", "#7d2f0e", Math.pow(t, 0.8));
    }
    if (mode === "grid") {
      if (isHover) return "#121641";
      if (d.clusters >= 300) return "#fb8849";
      if (d.clusters >= 220) return "#437248";
      if (d.clusters >= 140) return "#e3cf3b";
      return "#78aeeb";
    }
    return "#d9d8d2";
  }

  function updateCameraTargets() {
    const mobile = window.innerWidth <= 760;
    if (mode === "zoom") {
      const lko = features.find((f) => f.slug === "lucknow");
      if (lko) {
        anim.targetCx = lko.cx;
        anim.targetCy = lko.cy;
        anim.targetScale = mobile ? 5.2 : 6.4;
      }
      anim.targetZoom = 1;
      anim.targetMorph = 0;
    } else if (mode === "grid") {
      anim.targetCx = 0.5;
      anim.targetCy = 0.5;
      anim.targetScale = 1;
      anim.targetZoom = 0;
      anim.targetMorph = 1;
    } else {
      anim.targetCx = 0.5;
      anim.targetCy = 0.5;
      anim.targetScale = 1;
      anim.targetZoom = 0;
      anim.targetMorph = 0;
    }
    scheduleDraw();
  }

  function getViewportBox() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (w <= 760) {
      if (mode === "cover") {
        const slot = document.getElementById("heroMapSlot");
        if (slot) {
          const r = slot.getBoundingClientRect();
          if (r.height > 60) {
            return { x: r.left + 8, y: r.top + 8, w: r.width - 16, h: r.height - 34 };
          }
        }
      }
      return { x: 18, y: 66, w: w - 36, h: h * 0.44 };
    }
    if (mode === "cover") return { x: w * 0.48, y: 74, w: w * 0.49, h: h - 110 };
    const colW = Math.min(440, Math.max(330, w * 0.31));
    return { x: 36, y: 74, w: w - colW - 96, h: h - 146 };
  }

  function toScreen(nx, ny, box) {
    const base = Math.min(box.w, box.h * 1.15);
    const ox = box.x + box.w * 0.5;
    const oy = box.y + box.h * 0.48;
    return [ox + (nx - anim.cx) * base * anim.scale, oy + (ny - anim.cy) * base * anim.scale];
  }

  function drawLucknowCallout(lko, box) {
    if (anim.zoom < 0.25 || !lko) return;
    ctx.save();
    ctx.globalAlpha = clamp((anim.zoom - 0.25) / 0.65, 0, 1);

    const [lx, ly] = toScreen(lko.cx, lko.cy, box);
    const cols = 15, rows = 13;
    let featuredPt = [lx, ly];
    let idx = 0;
    for (let ry = 0; ry < rows; ry++) {
      for (let rx = 0; rx < cols; rx++) {
        if (idx >= 195) break;
        const dx = lx + (rx - cols / 2 + 0.5) * 8.2;
        const dy = ly + (ry - rows / 2 + 0.5) * 8.2;
        const isFeatured = idx === 82;
        ctx.beginPath();
        ctx.arc(dx, dy, isFeatured ? 4.2 : 2.1, 0, Math.PI * 2);
        ctx.fillStyle = isFeatured ? "#ffffff" : "rgba(18, 22, 65, 0.72)";
        ctx.fill();
        if (isFeatured) {
          ctx.strokeStyle = "#17181b";
          ctx.lineWidth = 1.5;
          ctx.stroke();
          featuredPt = [dx, dy];
        }
        idx++;
      }
    }

    const cardW = Math.min(270, box.w * 0.65);
    const cardH = 92;
    const cardX = clamp(lx + 42, box.x + 12, box.x + box.w - cardW - 12);
    const cardY = clamp(ly - 130, box.y + 12, box.y + box.h - cardH - 12);

    ctx.beginPath();
    ctx.setLineDash([4, 4]);
    ctx.moveTo(featuredPt[0], featuredPt[1]);
    ctx.lineTo(cardX, cardY + cardH * 0.5);
    ctx.strokeStyle = "#17181b";
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "rgba(23, 24, 27, 0.16)";
    ctx.fillRect(cardX + 4, cardY + 4, cardW, cardH);

    ctx.fillStyle = "#fffdf8";
    ctx.fillRect(cardX, cardY, cardW, cardH);
    ctx.strokeStyle = "#17181b";
    ctx.lineWidth = 1.2;
    ctx.strokeRect(cardX, cardY, cardW, cardH);

    ctx.fillStyle = "#6f97cf";
    ctx.fillRect(cardX, cardY, cardW, 22);
    ctx.fillStyle = "#ffffff";
    ctx.font = '700 11px "Courier Prime", monospace';
    ctx.fillText("LUC191110185 · BKT BLOCK", cardX + 8, cardY + 15);

    ctx.fillStyle = "#121641";
    ctx.font = '700 13px "Courier Prime", monospace';
    ctx.fillText("CLUSTER: MO PUR GARHI", cardX + 8, cardY + 42);
    ctx.fillStyle = "#17181b";
    ctx.font = '400 12px "Courier Prime", monospace';
    ctx.fillText("HQ VILLAGE: TIKAREE", cardX + 8, cardY + 60);
    ctx.fillStyle = "#55575e";
    ctx.fillText("4 Constituent GPs · 4,949 Pop.", cardX + 8, cardY + 78);

    ctx.restore();
  }

  function draw(now) {
    rafId = null;
    const dt = clamp((now - lastFrame) / 1000, 0.004, 0.05);
    lastFrame = now;
    const k = 1 - Math.exp(-9 * dt);
    anim.zoom = lerp(anim.zoom, anim.targetZoom, k);
    anim.morph = lerp(anim.morph, anim.targetMorph, k);
    anim.cx = lerp(anim.cx, anim.targetCx, k);
    anim.cy = lerp(anim.cy, anim.targetCy, k);
    anim.scale = lerp(anim.scale, anim.targetScale, k);

    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    if (features.length) {
      const box = getViewportBox();
      const cols = 10, rows = 8, tileGap = 6;
      const tileSize = Math.min((box.w - tileGap * (cols - 1)) / cols, (box.h - tileGap * (rows - 1)) / rows, 44);
      const gridW = cols * tileSize + (cols - 1) * tileGap;
      const gridH = rows * tileSize + (rows - 1) * tileGap;
      const gridX0 = box.x + (box.w - gridW) * 0.5;
      const gridY0 = box.y + (box.h - gridH) * 0.5;

      for (const f of features) {
        const gx = gridX0 + (f.rank % cols) * (tileSize + tileGap);
        const gy = gridY0 + Math.floor(f.rank / cols) * (tileSize + tileGap);
        f.gridRect = [gx, gy, tileSize, tileSize];
        const fill = getDistrictFill(f);
        const m = anim.morph;

        ctx.beginPath();
        f.screenPolys = [];

        if (m < 0.99) {
          const [fcx, fcy] = toScreen(f.cx, f.cy, box);
          for (const poly of f.rings) {
            for (const ring of poly) {
              const pts = [];
              for (let i = 0; i < ring.length; i++) {
                const [sx, sy] = toScreen(ring[i][0], ring[i][1], box);
                let px = sx, py = sy;
                if (m > 0.01) {
                  const tx = gx + tileSize * 0.5 + (sx - fcx) * (1 - m);
                  const ty = gy + tileSize * 0.5 + (sy - fcy) * (1 - m);
                  px = lerp(sx, tx, m);
                  py = lerp(sy, ty, m);
                }
                pts.push([px, py]);
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
              }
              ctx.closePath();
              f.screenPolys.push(pts);
            }
          }
          ctx.globalAlpha = 1 - m * 0.85;
          ctx.fillStyle = fill;
          ctx.fill();
          ctx.strokeStyle = f.slug === hoverSlug ? "#17181b" : "rgba(23, 24, 27, 0.35)";
          ctx.lineWidth = f.slug === hoverSlug ? 1.8 : 0.75;
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

        if (m > 0.15) {
          ctx.save();
          ctx.globalAlpha = clamp((m - 0.15) / 0.85, 0, 1);
          ctx.fillStyle = fill;
          ctx.fillRect(gx, gy, tileSize, tileSize);
          ctx.strokeStyle = f.slug === hoverSlug ? "#17181b" : "rgba(23, 24, 27, 0.35)";
          ctx.lineWidth = f.slug === hoverSlug ? 2 : 1;
          ctx.strokeRect(gx, gy, tileSize, tileSize);
          ctx.restore();
        }
      }

      if (anim.zoom > 0.25) {
        drawLucknowCallout(features.find((f) => f.slug === "lucknow"), box);
      }
    }

    const settled =
      Math.abs(anim.zoom - anim.targetZoom) < 0.001 &&
      Math.abs(anim.morph - anim.targetMorph) < 0.001 &&
      Math.abs(anim.cx - anim.targetCx) < 0.001 &&
      Math.abs(anim.cy - anim.targetCy) < 0.001 &&
      Math.abs(anim.scale - anim.targetScale) < 0.001;

    if (!settled) scheduleDraw();
  }

  function pointInPoly(x, y, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1];
      const xj = poly[j][0], yj = poly[j][1];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi) inside = !inside;
    }
    return inside;
  }

  function hitTest(x, y) {
    if (!features.length) return null;
    if (anim.morph > 0.6) {
      for (const f of features) {
        if (!f.gridRect) continue;
        const [gx, gy, gw, gh] = f.gridRect;
        if (x >= gx && x <= gx + gw && y >= gy && y <= gy + gh) return f;
      }
      return null;
    }
    for (const f of features) {
      for (const poly of f.screenPolys) {
        if (pointInPoly(x, y, poly)) return f;
      }
    }
    return null;
  }

  function showDistrictTip(d, clientX, clientY) {
    tip.innerHTML = `
      <div class="t-title">${d.name}</div>
      <div class="t-sub">Top block: ${d.topBlock}</div>
      <table>
        <tr><td>Blocks</td><td>${d.blocks}</td></tr>
        <tr class="${mode === "clusters" || mode === "grid" ? "cur" : ""}"><td>Cluster HQs</td><td>${fmtIN(d.clusters)}</td></tr>
        <tr><td>Gram Panchayats</td><td>${fmtIN(d.gps)}</td></tr>
        <tr class="${mode === "density" ? "cur" : ""}"><td>Avg GPs / Cluster</td><td>${d.avgGps}</td></tr>
        <tr class="${mode === "pop" ? "cur" : ""}"><td>Population</td><td>${fmtIN(d.pop)}</td></tr>
      </table>
    `;
    tip.style.left = `${Math.min(window.innerWidth - 245, clientX + 16)}px`;
    tip.style.top = `${Math.min(window.innerHeight - 170, clientY + 16)}px`;
    tip.classList.add("on");
  }

  window.addEventListener("mousemove", (e) => {
    if (e.target.closest("#doc, .mast")) {
      if (hoverSlug) {
        hoverSlug = null;
        scheduleDraw();
      }
      if (!e.target.closest("#scatterChart")) tip.classList.remove("on");
      return;
    }
    const hit = hitTest(e.clientX, e.clientY);
    if (hit && hit.data) {
      if (hoverSlug !== hit.slug) {
        hoverSlug = hit.slug;
        scheduleDraw();
      }
      showDistrictTip(hit.data, e.clientX, e.clientY);
      canvas.style.cursor = "pointer";
    } else {
      if (hoverSlug) {
        hoverSlug = null;
        scheduleDraw();
      }
      tip.classList.remove("on");
      canvas.style.cursor = "default";
    }
  });

  canvas.addEventListener("click", (e) => {
    const hit = hitTest(e.clientX, e.clientY);
    if (hit && hit.data) jumpToDistrict(hit.slug);
  });

  function jumpToDistrict(slug) {
    document.getElementById("expDistrict").value = slug;
    loadDistrictExplorer(slug);
    document.getElementById("explorer").scrollIntoView({ behavior: "smooth" });
  }

  // Global Top Search
  const topSearch = document.getElementById("topSearch");
  const topSearchDrop = document.getElementById("topSearchDrop");

  function updateTopSearch() {
    if (!summary) return;
    const q = topSearch.value.trim().toLowerCase();
    const matches = summary.districts
      .filter((d) => !q || d.name.toLowerCase().includes(q) || d.topBlock.toLowerCase().includes(q))
      .slice(0, 12);

    if (!matches.length) {
      topSearchDrop.innerHTML = `<div class="search-item"><span>No district matched</span></div>`;
    } else {
      topSearchDrop.innerHTML = matches
        .map(
          (d) => `
          <button type="button" class="search-item" data-slug="${d.slug}">
            <strong>${d.name}</strong>
            <span>${d.clusters} clusters · ${d.blocks} blocks</span>
          </button>
        `
        )
        .join("");
    }
    topSearchDrop.classList.add("open");
  }

  topSearch.addEventListener("focus", updateTopSearch);
  topSearch.addEventListener("input", updateTopSearch);
  topSearch.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      const first = topSearchDrop.querySelector(".search-item[data-slug]");
      if (first) {
        jumpToDistrict(first.dataset.slug);
        topSearchDrop.classList.remove("open");
        topSearch.blur();
      }
    } else if (e.key === "Escape") {
      topSearchDrop.classList.remove("open");
      topSearch.blur();
    }
  });

  topSearchDrop.addEventListener("click", (e) => {
    const item = e.target.closest(".search-item[data-slug]");
    if (!item) return;
    jumpToDistrict(item.dataset.slug);
    topSearchDrop.classList.remove("open");
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".mast-search")) topSearchDrop.classList.remove("open");
  });

  // Number counter tween
  function tweenNum(el) {
    const target = Number(el.dataset.val);
    if (!target) return;
    const start = Math.floor(target * 0.72);
    const t0 = performance.now();
    function step(now) {
      const p = clamp((now - t0) / 700, 0, 1);
      const ease = 1 - Math.pow(1 - p, 3);
      el.textContent = fmtIN(Math.round(lerp(start, target, ease)));
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  // Keep mobile cover map aligned inside #heroMapSlot on scroll
  window.addEventListener(
    "scroll",
    () => {
      if (window.innerWidth <= 760 && mode === "cover") scheduleDraw();
    },
    { passive: true }
  );

  // IntersectionObserver for stops & doc
  const mapIds = ["s1", "s2", "s3", "s4", "s5"];
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const sec = entry.target;
        stops.forEach((s) => s.classList.remove("on"));
        sec.classList.add("on", "seen");

        const m = sec.dataset.mode;
        if (m) {
          mode = m;
          rail.classList.add("on");
          const idx = mapIds.indexOf(sec.id);
          railBtns.forEach((b, i) => b.classList.toggle("active", i === idx));
          railFill.style.width = `${(idx / (mapIds.length - 1)) * 100}%`;
          const numEl = sec.querySelector(".num");
          if (numEl) tweenNum(numEl);
        } else {
          if (sec.id === "s0") mode = "cover";
          rail.classList.remove("on");
        }
        updateCameraTargets();
      }
    },
    { threshold: window.innerWidth <= 760 ? 0.32 : 0.52 }
  );
  stops.forEach((s) => io.observe(s));

  const docEl = document.getElementById("doc");
  const docIo = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) rail.classList.remove("on");
    },
    { threshold: 0.04 }
  );
  if (docEl) docIo.observe(docEl);

  railBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById(btn.dataset.stop)?.scrollIntoView({ behavior: "smooth" });
    });
  });

  // Scatter Plot Analytics
  let scatterPts = [];
  function drawScatter() {
    const sc = document.getElementById("scatterChart");
    if (!sc || !summary) return;
    const rect = sc.parentElement.getBoundingClientRect();
    if (!rect.width) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    sc.width = Math.floor(rect.width * dpr);
    sc.height = Math.floor(rect.height * dpr);
    const sctx = sc.getContext("2d");
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const w = rect.width, h = rect.height;
    const pad = { l: 58, r: 22, t: 18, b: 36 };
    const pw = w - pad.l - pad.r;
    const ph = h - pad.t - pad.b;

    sctx.clearRect(0, 0, w, h);

    // Gridlines
    sctx.strokeStyle = "rgba(111, 151, 207, 0.28)";
    sctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = pad.t + (ph * i) / 4;
      sctx.beginPath();
      sctx.moveTo(pad.l, y);
      sctx.lineTo(w - pad.r, y);
      sctx.stroke();

      const popVal = Math.round(45 - i * 11.25);
      sctx.fillStyle = "#55575e";
      sctx.font = '400 11px "Courier Prime", monospace';
      sctx.fillText(`${popVal}L`, 10, y + 4);
    }

    for (let i = 0; i <= 4; i++) {
      const x = pad.l + (pw * i) / 4;
      sctx.fillStyle = "#55575e";
      sctx.font = '400 11px "Courier Prime", monospace';
      sctx.fillText(`${i * 110}`, x - 8, h - 12);
    }

    // Axes
    sctx.strokeStyle = "#17181b";
    sctx.lineWidth = 1.5;
    sctx.beginPath();
    sctx.moveTo(pad.l, pad.t);
    sctx.lineTo(pad.l, h - pad.b);
    sctx.lineTo(w - pad.r, h - pad.b);
    sctx.stroke();

    // Average ratio line (9,678 residents per Cluster HQ)
    sctx.save();
    sctx.setLineDash([5, 4]);
    sctx.strokeStyle = "#121641";
    sctx.lineWidth = 1.2;
    sctx.beginPath();
    sctx.moveTo(pad.l, h - pad.b);
    const endPop = 440 * 9678;
    const endY = h - pad.b - (endPop / 4500000) * ph;
    sctx.lineTo(pad.l + pw, endY);
    sctx.stroke();
    sctx.restore();

    scatterPts = summary.districts.map((d) => {
      const x = pad.l + (d.clusters / 440) * pw;
      const y = h - pad.b - (d.pop / 4500000) * ph;
      const r = clamp(4 + (d.blocks / 23) * 7, 4, 11);
      const color = d.avgGps >= 4.0 ? "#3557b7" : d.avgGps >= 3.2 ? "#fb8849" : "#437248";

      sctx.beginPath();
      sctx.arc(x, y, r, 0, Math.PI * 2);
      sctx.fillStyle = color;
      sctx.globalAlpha = 0.85;
      sctx.fill();
      sctx.globalAlpha = 1;
      sctx.strokeStyle = "#17181b";
      sctx.lineWidth = 1;
      sctx.stroke();

      return { x, y, r, d };
    });
  }

  const scatterCanvas = document.getElementById("scatterChart");
  scatterCanvas.addEventListener("mousemove", (e) => {
    const rect = scatterCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    let found = null;
    for (const p of scatterPts) {
      if (Math.hypot(mx - p.x, my - p.y) <= p.r + 4) {
        found = p.d;
        break;
      }
    }
    if (found) {
      showDistrictTip(found, e.clientX, e.clientY);
      scatterCanvas.style.cursor = "pointer";
    } else {
      tip.classList.remove("on");
      scatterCanvas.style.cursor = "default";
    }
  });
  scatterCanvas.addEventListener("mouseleave", () => tip.classList.remove("on"));
  scatterCanvas.addEventListener("click", (e) => {
    const rect = scatterCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    for (const p of scatterPts) {
      if (Math.hypot(mx - p.x, my - p.y) <= p.r + 4) {
        jumpToDistrict(p.d.slug);
        break;
      }
    }
  });

  function renderAnalytics() {
    const ds = summary.districts;
    const topC = [...ds].sort((a, b) => b.clusters - a.clusters)[0];
    const topP = [...ds].sort((a, b) => b.pop - a.pop)[0];
    const topR = [...ds].sort((a, b) => b.avgGps - a.avgGps)[0];

    document.getElementById("stTopCluster").textContent = topC.name;
    document.getElementById("stTopClusterSub").textContent = `${fmtIN(topC.clusters)} clusters · ${topC.blocks} blocks`;

    document.getElementById("stTopPop").textContent = topP.name;
    document.getElementById("stTopPopSub").textContent = `${fmtIN(topP.pop)} rural residents`;

    document.getElementById("stTopRatio").textContent = topR.name;
    document.getElementById("stTopRatioSub").textContent = `${topR.avgGps} GPs per Cluster HQ`;

    document.getElementById("stAvgClust").textContent = `${(summary.totals.clusters / 75).toFixed(1)} / dist.`;
    document.getElementById("stAvgSub").textContent = `${(summary.totals.blocks / 75).toFixed(1)} blocks · ${(summary.totals.gps / summary.totals.clusters).toFixed(2)} GPs/HQ`;

    // Tiers
    const tiers = [
      { label: "Mega (300+ clusters)", count: ds.filter((d) => d.clusters >= 300).length, color: "var(--saffron)" },
      { label: "Large (220–299)", count: ds.filter((d) => d.clusters >= 220 && d.clusters < 300).length, color: "var(--green)" },
      { label: "Medium (140–219)", count: ds.filter((d) => d.clusters >= 140 && d.clusters < 220).length, color: "var(--hl-3)" },
      { label: "Compact (40–139)", count: ds.filter((d) => d.clusters < 140).length, color: "var(--rule)" },
    ];
    document.getElementById("tierBars").innerHTML = tiers
      .map(
        (t) => `
      <div class="tier-row">
        <div class="bar-meta"><span>${t.label}</span><strong>${t.count} districts (${Math.round((t.count / 75) * 100)}%)</strong></div>
        <div class="bar-track"><div class="bar-fill" style="width:${(t.count / 75) * 100}%;background:${t.color}"></div></div>
      </div>`
      )
      .join("");

    // Packing Ratio Extremes
    const byRatio = [...ds].sort((a, b) => b.avgGps - a.avgGps);
    const maxRatio = Math.max(byRatio[0].avgGps, 1);
    const extremes = [...byRatio.slice(0, 4), ...byRatio.slice(-4).reverse()];
    document.getElementById("ratioCompare").innerHTML = extremes
      .map(
        (d, i) => `
      <div class="ratio-row">
        <div class="bar-meta"><span>${d.name}</span><strong>${d.avgGps} GPs/HQ</strong></div>
        <div class="bar-track"><div class="bar-fill" style="width:${(d.avgGps / maxRatio) * 100}%;background:${i < 4 ? "var(--blue)" : "var(--red)"}"></div></div>
      </div>`
      )
      .join("");

    // Head-to-Head selects
    const cmpA = document.getElementById("cmpA");
    const cmpB = document.getElementById("cmpB");
    const opts = ds.map((d) => `<option value="${d.slug}">${d.name}</option>`).join("");
    cmpA.innerHTML = opts;
    cmpB.innerHTML = opts;
    cmpA.value = "lucknow";
    cmpB.value = "varanasi";

    function renderComparison() {
      const a = bySlug.get(cmpA.value);
      const b = bySlug.get(cmpB.value);
      if (!a || !b) return;
      const metrics = [
        { label: "Cluster HQs", va: a.clusters, vb: b.clusters },
        { label: "Gram Panchayats", va: a.gps, vb: b.gps },
        { label: "Development Blocks", va: a.blocks, vb: b.blocks },
        { label: "Rural Population", va: a.pop, vb: b.pop },
      ];
      document.getElementById("cmpResults").innerHTML = metrics
        .map((m) => {
          const mx = Math.max(m.va, m.vb, 1);
          return `
          <div class="cmp-row">
            <div class="bar-meta">
              <span><strong>${a.name}:</strong> ${fmtIN(m.va)}</span>
              <span>${m.label}</span>
              <span><strong>${b.name}:</strong> ${fmtIN(m.vb)}</span>
            </div>
            <div class="cmp-pair">
              <div class="bar-track"><div class="cmp-bar-a" style="width:${(m.va / mx) * 100}%"></div></div>
              <div class="bar-track"><div class="cmp-bar-b" style="width:${(m.vb / mx) * 100}%"></div></div>
            </div>
          </div>`;
        })
        .join("");
    }
    cmpA.addEventListener("change", renderComparison);
    cmpB.addEventListener("change", renderComparison);
    renderComparison();
    drawScatter();

    // Hall of Extremes + Live Rebalancing Simulator
    if (insights) {
      const mg = insights.maxGpsCluster;
      const mp = insights.maxPopCluster;
      const mn = insights.minSingleGp;
      document.getElementById("exMaxGpsTitle").textContent = `${mg.name} · ${mg.gps} GPs`;
      document.getElementById("exMaxGpsSub").textContent = `${mg.district} (${mg.block}) · 1 Sachiv supervising ${mg.gps} GPs (${fmtIN(mg.pop)} pop.)`;
      document.getElementById("exMaxPopTitle").textContent = `${mp.name} · ${fmtIN(mp.pop)}`;
      document.getElementById("exMaxPopSub").textContent = `${mp.district} · ${mp.block} block (${mp.gps} GP cluster)`;
      document.getElementById("exMinGpTitle").textContent = `${mn.block} · ${fmtIN(mn.pop)} Pop.`;
      document.getElementById("exMinGpSub").textContent = `${mn.district} · ${mn.cluster}`;
      document.getElementById("exSingleTitle").textContent = `${fmtIN(insights.singleGpClusters)} Clusters (${((insights.singleGpClusters / insights.totalClusters) * 100).toFixed(1)}%)`;

      const simCap = document.getElementById("simCap");
      const maxHist = Math.max(...Object.values(insights.gpHist), 1);

      function renderSimulator() {
        const cap = Number(simCap.value);
        document.getElementById("simCapVal").textContent = cap;
        let overClusters = 0;
        let excessGps = 0;
        let newSachivs = 0;

        const cols = Object.entries(insights.gpHist)
          .map(([k, count]) => {
            const g = Number(k);
            const isOver = g > cap;
            if (isOver) {
              overClusters += count;
              excessGps += (g - cap) * count;
              newSachivs += (Math.ceil(g / cap) - 1) * count;
            }
            const hPct = Math.max(4, Math.round((count / maxHist) * 100));
            return `
            <div class="sh-col" title="${g} GPs/Cluster: ${fmtIN(count)} clusters">
              <span class="sh-val">${count > 999 ? (count / 1000).toFixed(1) + "k" : count}</span>
              <div class="sh-bar ${isOver ? "over" : "ok"}" style="height:${hPct}%"></div>
              <span class="sh-lbl">${g}</span>
            </div>`;
          })
          .join("");

        document.getElementById("simHist").innerHTML = cols;
        document.getElementById("simOverClusters").textContent = fmtIN(overClusters);
        document.getElementById("simExcessGps").textContent = fmtIN(excessGps);
        document.getElementById("simNewSachivs").textContent = `+${fmtIN(newSachivs)}`;
        const okPct = (((insights.totalClusters - overClusters) / insights.totalClusters) * 100).toFixed(1);
        document.getElementById("simShare").textContent = `${okPct}%`;
      }

      simCap.addEventListener("input", renderSimulator);
      renderSimulator();
    }
  }

  // Explorer + Sorting + Rankings
  const expDistrict = document.getElementById("expDistrict");
  const expBlock = document.getElementById("expBlock");
  const expSearch = document.getElementById("expSearch");
  let activeDistrictData = null;
  let sortState = { key: "pop", dir: -1 };

  async function loadDistrictExplorer(slug) {
    if (!districtCache.has(slug)) {
      const res = await fetch(`data/districts/${slug}.json`);
      districtCache.set(slug, await res.json());
    }
    activeDistrictData = districtCache.get(slug);

    expBlock.innerHTML =
      `<option value="">All Blocks (${activeDistrictData.blocks.length})</option>` +
      activeDistrictData.blocks.map((b) => `<option value="${b.name}">${b.name} (${b.clusters})</option>`).join("");
    expSearch.value = "";
    renderExplorer();
  }

  function renderExplorer() {
    if (!activeDistrictData) return;
    const blk = expBlock.value;
    const q = expSearch.value.trim().toLowerCase();

    const filtered = activeDistrictData.clusters
      .filter((c) => {
        if (blk && c.block !== blk) return false;
        if (q && !`${c.code} ${c.name} ${c.hq} ${c.block}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        const va = a[sortState.key], vb = b[sortState.key];
        return typeof va === "number" ? (va - vb) * sortState.dir : String(va).localeCompare(String(vb)) * sortState.dir;
      });

    const blocksInView = blk ? activeDistrictData.blocks.filter((b) => b.name === blk) : activeDistrictData.blocks;
    const totalGps = filtered.reduce((s, c) => s + c.gps, 0);
    const totalPop = filtered.reduce((s, c) => s + c.pop, 0);

    document.getElementById("kBlocks").textContent = fmtIN(blocksInView.length);
    document.getElementById("kClusters").textContent = fmtIN(filtered.length);
    document.getElementById("kGps").textContent = fmtIN(totalGps);
    document.getElementById("kPop").textContent = fmtIN(totalPop);
    document.getElementById("clusterCountTag").textContent = `(${fmtIN(filtered.length)} shown)`;

    // Cluster Size Distribution Strip
    const s1 = filtered.filter((c) => c.gps === 1).length;
    const s23 = filtered.filter((c) => c.gps >= 2 && c.gps <= 3).length;
    const s45 = filtered.filter((c) => c.gps >= 4 && c.gps <= 5).length;
    const s6p = filtered.filter((c) => c.gps >= 6).length;
    document.getElementById("distSizeStrip").innerHTML = `
      <span><strong>Cluster Size Mix:</strong></span>
      <span class="dist-pill"><span class="dist-dot" style="background:var(--hl-4)"></span>1 GP: <b>${s1}</b></span>
      <span class="dist-pill"><span class="dist-dot" style="background:var(--hl-2)"></span>2–3 GPs: <b>${s23}</b></span>
      <span class="dist-pill"><span class="dist-dot" style="background:var(--hl-1)"></span>4–5 GPs: <b>${s45}</b></span>
      <span class="dist-pill"><span class="dist-dot" style="background:var(--navy)"></span>6+ GPs: <b>${s6p}</b></span>
    `;

    const maxBlkPop = Math.max(...activeDistrictData.blocks.map((b) => b.pop), 1);
    const totalDistrictPop = activeDistrictData.blocks.reduce((s, b) => s + b.pop, 0) || 1;

    // Peer District Twins (3 closest statistical matches)
    const curSum = bySlug.get(expDistrict.value);
    if (curSum && summary) {
      const twins = summary.districts
        .filter((d) => d.slug !== curSum.slug)
        .map((d) => ({
          d,
          dist:
            Math.abs(d.clusters - curSum.clusters) / 400 +
            Math.abs(d.blocks - curSum.blocks) / 20 +
            Math.abs(d.avgGps - curSum.avgGps) / 3,
        }))
        .sort((a, b) => a.dist - b.dist)
        .slice(0, 3);
      document.getElementById("peerTwins").innerHTML =
        `<span><strong>Statistical Peer Twins:</strong></span>` +
        twins
          .map(
            ({ d }) =>
              `<button type="button" class="peer-btn" data-peer="${d.slug}">${d.name} (${d.clusters} cl. · ${d.avgGps} GPs/HQ)</button>`
          )
          .join("");
    }

    // Block Workload Treemap Strip
    document.getElementById("blockTreemap").innerHTML = activeDistrictData.blocks
      .map((b) => {
        const wPct = Math.max(4, (b.pop / totalDistrictPop) * 100);
        const ratio = b.clusters ? b.gps / b.clusters : 0;
        const bg = ratio >= 4.2 ? "var(--hl-1)" : ratio >= 3.2 ? "var(--hl-3)" : "var(--hl-2)";
        return `<div class="tm-tile ${blk === b.name ? "active" : ""}" data-blk="${b.name}" style="flex:${wPct} 1 0;background:${bg}" title="${b.name}: ${b.clusters} clusters, ${b.gps} GPs (${ratio.toFixed(2)}/Sachiv)">${b.name}</div>`;
      })
      .join("");

    document.querySelector("#blockTable tbody").innerHTML = blocksInView
      .map(
        (b) => `
      <tr>
        <td><strong>${b.name}</strong></td>
        <td>${fmtIN(b.clusters)}</td>
        <td>${fmtIN(b.gps)}</td>
        <td>${fmtIN(b.pop)}</td>
        <td><div class="mini-bar" style="width:${Math.round((b.pop / maxBlkPop) * 100)}%"></div></td>
      </tr>`
      )
      .join("");

    document.querySelector("#clusterTable tbody").innerHTML = filtered
      .slice(0, 300)
      .map(
        (c) => `
      <tr>
        <td><code>${c.code}</code></td>
        <td>${c.block}</td>
        <td><strong>${c.name}</strong></td>
        <td>${c.hq}</td>
        <td>${c.gps}</td>
        <td>${fmtIN(c.pop)}</td>
      </tr>`
      )
      .join("");
  }

  document.querySelectorAll("#clusterTable th[data-sort]").forEach((th) => {
    th.addEventListener("click", () => {
      const k = th.dataset.sort;
      if (sortState.key === k) sortState.dir *= -1;
      else sortState = { key: k, dir: k === "gps" || k === "pop" ? -1 : 1 };
      renderExplorer();
    });
  });

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function renderRankings() {
    const byClust = [...summary.districts].sort((a, b) => b.clusters - a.clusters).slice(0, 10);
    const maxC = byClust[0].clusters;
    document.querySelector("#topClustersTable tbody").innerHTML = byClust
      .map(
        (d) => `
      <tr>
        <td><strong>${d.name}</strong></td>
        <td>${d.blocks}</td>
        <td>${fmtIN(d.clusters)}</td>
        <td style="width:90px"><div class="mini-bar" style="width:${Math.round((d.clusters / maxC) * 100)}%;background:var(--hl-1)"></div></td>
      </tr>`
      )
      .join("");

    const byPop = [...summary.districts].sort((a, b) => b.pop - a.pop).slice(0, 10);
    const maxP = byPop[0].pop;
    document.querySelector("#topPopTable tbody").innerHTML = byPop
      .map(
        (d) => `
      <tr>
        <td><strong>${d.name}</strong></td>
        <td>${fmtIN(d.gps)}</td>
        <td>${fmtIN(d.pop)}</td>
        <td style="width:90px"><div class="mini-bar" style="width:${Math.round((d.pop / maxP) * 100)}%;background:var(--hl-2)"></div></td>
      </tr>`
      )
      .join("");
  }

  document.getElementById("peerTwins").addEventListener("click", (e) => {
    const btn = e.target.closest(".peer-btn[data-peer]");
    if (btn) jumpToDistrict(btn.dataset.peer);
  });

  document.getElementById("blockTreemap").addEventListener("click", (e) => {
    const tile = e.target.closest(".tm-tile[data-blk]");
    if (!tile) return;
    expBlock.value = expBlock.value === tile.dataset.blk ? "" : tile.dataset.blk;
    renderExplorer();
  });

  document.getElementById("resetBlockBtn").addEventListener("click", () => {
    expBlock.value = "";
    renderExplorer();
  });

  // EN / HI Language Switcher
  const i18nHi = {
    nav_why: "क्यों",
    nav_analytics: "एनालिटिक्स",
    nav_explorer: "खोजें",
    sec_analytics: "प्रदेश स्तरीय एनालिटिक्स एवं बेंचमार्क",
    sim_title: "लाइव सचिव कार्यभार पुनर्संतुलन सिम्युलेटर (Policy What-If)",
  };
  const i18nEn = {
    nav_why: "Why",
    nav_analytics: "Analytics",
    nav_explorer: "Explorer",
    sec_analytics: "Statewide analytics & benchmarks",
    sim_title: "Live Sachiv Rebalancing Simulator (Policy What-If)",
  };
  let isHindi = false;
  const langToggle = document.getElementById("langToggle");
  langToggle.addEventListener("click", () => {
    isHindi = !isHindi;
    langToggle.classList.toggle("on", isHindi);
    const dict = isHindi ? i18nHi : i18nEn;
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const k = el.dataset.i18n;
      if (dict[k]) el.textContent = dict[k];
    });
  });

  // Presenter Clicker Mode
  const slides = ["s0", "basics", "s1", "s2", "s3", "s4", "s5", "analytics"];
  let slideIdx = 0;
  let presenting = false;
  const presentBtn = document.getElementById("presentBtn");
  const presentHud = document.getElementById("presentHud");
  const pLabel = document.getElementById("pLabel");

  function goSlide(idx) {
    slideIdx = clamp(idx, 0, slides.length - 1);
    pLabel.textContent = `Slide ${slideIdx + 1} / ${slides.length}`;
    document.getElementById(slides[slideIdx])?.scrollIntoView({ behavior: "smooth" });
  }
  function setPresenting(on) {
    presenting = on;
    presentHud.classList.toggle("on", on);
    if (on) goSlide(0);
  }
  presentBtn.addEventListener("click", () => setPresenting(!presenting));
  document.getElementById("pPrev").addEventListener("click", () => goSlide(slideIdx - 1));
  document.getElementById("pNext").addEventListener("click", () => goSlide(slideIdx + 1));
  document.getElementById("pExit").addEventListener("click", () => setPresenting(false));
  document.addEventListener("keydown", (e) => {
    if (!presenting) return;
    if (e.key === "ArrowRight" || e.key === " ") {
      e.preventDefault();
      goSlide(slideIdx + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      goSlide(slideIdx - 1);
    } else if (e.key === "Escape") {
      setPresenting(false);
    }
  });

  expDistrict.addEventListener("change", () => loadDistrictExplorer(expDistrict.value));
  expBlock.addEventListener("change", renderExplorer);
  expSearch.addEventListener("input", renderExplorer);

  document.getElementById("dlSummaryJson").addEventListener("click", () => {
    downloadFile("up_panchayat_summary_75_districts.json", JSON.stringify(summary, null, 2), "application/json");
  });
  document.getElementById("dlSummaryCsv").addEventListener("click", () => {
    const header = "District,Blocks,Clusters,Gram_Panchayats,Population,Avg_GPs_Per_Cluster,Top_Block\n";
    const rows = summary.districts
      .map((d) => `"${d.name}",${d.blocks},${d.clusters},${d.gps},${d.pop},${d.avgGps},"${d.topBlock}"`)
      .join("\n");
    downloadFile("up_panchayat_summary_75_districts.csv", header + rows, "text/csv");
  });
  document.getElementById("dlLucknowJson").addEventListener("click", async () => {
    const res = await fetch("data/districts/lucknow.json");
    downloadFile("lucknow_panchayat_clusters.json", await res.text(), "application/json");
  });
  document.getElementById("expDlJson").addEventListener("click", () => {
    if (!activeDistrictData) return;
    downloadFile(`${expDistrict.value}_clusters.json`, JSON.stringify(activeDistrictData, null, 2), "application/json");
  });
  document.getElementById("expDlCsv").addEventListener("click", () => {
    if (!activeDistrictData) return;
    const header = "Cluster_Code,Block,Cluster_Name,HQ_Village,Gram_Panchayats,Population\n";
    const rows = activeDistrictData.clusters
      .map((c) => `"${c.code}","${c.block}","${c.name}","${c.hq}",${c.gps},${c.pop}`)
      .join("\n");
    downloadFile(`${expDistrict.value}_clusters.csv`, header + rows, "text/csv");
  });

  async function init() {
    const [sumRes, mapRes, insRes] = await Promise.all([
      fetch("data/summary.json"),
      fetch("data/up_map.json"),
      fetch("data/insights.json"),
    ]);
    summary = await sumRes.json();
    const geo = await mapRes.json();
    insights = await insRes.json();
    bySlug = new Map(summary.districts.map((d) => [d.slug, d]));

    prepareFeatures(geo);
    renderAnalytics();
    renderRankings();

    expDistrict.innerHTML = summary.districts
      .map((d) => `<option value="${d.slug}">${d.name} (${d.clusters} clusters)</option>`)
      .join("");
    expDistrict.value = "lucknow";
    await loadDistrictExplorer("lucknow");

    updateCameraTargets();
    scheduleDraw();
  }

  init();
})();
