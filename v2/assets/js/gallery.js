/* Galerie Garanse v2 — JS vanilla, aucune bibliothèque.
   Filtres Disponibilité/Couleur/Format/Prix (OU dans une facette,
   ET entre facettes), recherche normalisée sans accents, compteur
   aria-live, état vide, scroll infini plafonné (3 lots auto puis
   bouton), visionneuse plein écran swipe pleine page
   (précédente/suivante préchargées, piste coulissante).
   Mobile : panneau de boutons tactiles dépliés qui reste ouvert —
   aucun <select> natif (bug Android constaté). Bureau : listes
   déroulantes. artworks.json unique, chargé paresseusement. */
(function () {
  "use strict";

  var BASE = document.querySelector('link[href*="/assets/css/main.css"]').href
    .replace(/\/assets\/css\/main\.css.*$/, "");
  var DATA_URL = BASE + "/assets/data/artworks.json";
  var EMAIL = "annegaranse@gmail.com";
  var PAGE = 12, AUTO_LOTS = 3;

  var LABELS = {
    dispo: { disponible: "Disponibles", vendue: "Vendues" },
    couleur: {},
    format: {
      petit: "Petit format", moyen: "Format moyen", grand: "Grand format",
      carre: "Carré", portrait: "Portrait", paysage: "Paysage", rond: "Rond", ovale: "Ovale"
    },
    prix: { "jusqua-300": "Jusqu'à 300 €", "301-700": "301 à 700 €", "plus-700": "Plus de 700 €" }
  };
  var GROUPS = [
    ["dispo", "Disponibilité"], ["couleur", "Couleur"],
    ["format", "Format"]
  ];
  var ICONS = {
    disponible: "✓", vendue: "✕",
  };

  var state = {
    items: null, filtered: [], shown: 0, autoLots: 0,
    filters: { dispo: [], couleur: [], format: [], prix: [] },
    priceMin: 0, priceMax: 1500,
    q: "", sort: "recent", viewerIndex: -1, depth: 0,
    lastFocus: null
  };

  var $ = function (id) { return document.getElementById(id); };
  var grid = $("gallery-grid"), counter = $("counter"),
      emptyState = $("empty-state"), moreBtn = $("more-btn"),
      sentinel = $("scroll-sentinel"), searchInput = $("search-input");

  function normalize(str) {
    return (str || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().trim();
  }
  function esc(str) {
    return String(str == null ? "" : str).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function fmtPrice(n) {
    return n == null ? "" : n.toLocaleString("fr-FR") + " €";
  }
  function label(group, value) {
    if (LABELS[group] && LABELS[group][value]) return LABELS[group][value];
    return value.charAt(0).toUpperCase() + value.slice(1).replace(/-/g, " ");
  }

  /* ---------- État <-> URL ---------- */
  function readURL() {
    var p = new URLSearchParams(location.search);
    GROUPS.forEach(function (g) {
      var v = p.get(g[0]);
      state.filters[g[0]] = v ? v.split(",").filter(Boolean) : [];
    });
    state.q = p.get("q") || "";
    state.sort = p.get("tri") || "recent";
    state.priceMin = parseInt(p.get("prixmin") || "0", 10) || 0;
    state.priceMax = parseInt(p.get("prixmax") || "1500", 10) || 1500;
    if (searchInput) searchInput.value = state.q;
  }
  function syncURL() {
    var url = new URL(location.href);
    GROUPS.forEach(function (g) {
      if (state.filters[g[0]].length) url.searchParams.set(g[0], state.filters[g[0]].join(","));
      else url.searchParams.delete(g[0]);
    });
    if (state.q) url.searchParams.set("q", state.q); else url.searchParams.delete("q");
    if (state.sort !== "recent") url.searchParams.set("tri", state.sort);
    else url.searchParams.delete("tri");
    if (state.priceMin > 0) url.searchParams.set("prixmin", state.priceMin);
    else url.searchParams.delete("prixmin");
    if (state.priceMax < 1500) url.searchParams.set("prixmax", state.priceMax);
    else url.searchParams.delete("prixmax");
    url.searchParams.delete("vue");
    history.replaceState(null, "", url);
  }

  /* ---------- Filtrage / recherche ---------- */
  function matches(item) {
    var f = state.filters;
    if (f.dispo.length && !f.dispo.includes(item.status)) return false;
    if (f.couleur.length && !f.couleur.every(function (c) { return item.colors.includes(c); })) return false;
    if (f.format.length) {
      var formats = [item.sizeBucket, item.orientation].filter(Boolean);
      if (!formats.some(function (v) { return f.format.includes(v); })) return false;
    }
    if (state.priceMin > 0 || state.priceMax < 1500) {
      if (!item.priceEur || item.priceEur < state.priceMin ||
          item.priceEur > state.priceMax) return false;
    }
    if (state.q) {
      var terms = normalize(state.q).split(/\s+/).filter(Boolean);
      var hay = item.searchText || "";
      if (!terms.every(function (t) { return hay.includes(t); })) return false;
    }
    return true;
  }
  function applyFilters() {
    if (!state.items) return;
    state.filtered = state.items.filter(matches);
    if (state.sort === "ancien") state.filtered.reverse();
    if (state.sort === "prix-asc") state.filtered.sort(function (a, b) {
      return (a.priceEur || Infinity) - (b.priceEur || Infinity); });
    if (state.sort === "prix-desc") state.filtered.sort(function (a, b) {
      return (b.priceEur || -1) - (a.priceEur || -1); });
    state.shown = 0; state.autoLots = 0;
    grid.innerHTML = "";
    renderMore();
    updateCounter(); updateFilterCount(); syncURL();
  }
  function updateCounter() {
    var n = state.filtered.length;
    counter.textContent = n === 0 ? "Aucune toile"
      : n + (n > 1 ? " toiles" : " toile");
    renderPills();
    emptyState.hidden = n !== 0;
    var apply = $("filters-apply");
    if (apply) apply.textContent = "Voir les " + n + (n > 1 ? " toiles" : " toile");
  }
  function activeCount() {
    return GROUPS.reduce(function (sum, g) { return sum + state.filters[g[0]].length; }, 0);
  }
  function updateFilterCount() {
    var n = activeCount();
    $("filters-count").textContent = n ? " (" + n + ")" : "";
  }


  function renderPills() {
    var active = GROUPS.some(function (g) { return state.filters[g[0]].length; }) || !!state.q;
    var reset = $("filters-reset-desktop");
    if (reset) reset.hidden = !active;
  }
  $("sort-select").addEventListener("change", function (event) {
    ensureData();
    state.sort = event.target.value;
    applyFilters();
  });

  /* ---------- Rendu grille (lots plafonnés) ---------- */
  function cardHTML(item) {
    var meta = esc(item.dimensionsLabel) +
      (item.priceEur ? ' · <span class="price">' + fmtPrice(item.priceEur) + "</span>"
                     : ' <span class="badge sold">Vendue</span>');
    return '<article class="card"><a class="card-link" href="' + esc(item.url) +
      '" data-open-artwork="' + esc(item.slug) + '">' +
      '<span class="card-frame"><picture><source type="image/webp" srcset="' +
      item.images["240"].replace(".jpg", ".webp") + " 240w," +
      item.images["360"].replace(".jpg", ".webp") + " 360w," +
      item.images["480"].replace(".jpg", ".webp") + " 480w," +
      item.images["720"].replace(".jpg", ".webp") + ' 720w" sizes="(max-width: 767px) 100vw, (max-width: 1023px) 50vw, 33vw">' +
      '<img class="card-img' + (item.round ? " is-round" : "") +
      '" src="' + esc(item.images["480"]) + '"' +
      ' srcset="' + esc(item.images["240"]) + ' 240w, ' + esc(item.images["360"]) +
      ' 360w, ' + esc(item.images["480"]) + ' 480w, ' + esc(item.images["720"]) + ' 720w"' +
      ' sizes="(max-width: 767px) 100vw, (max-width: 1023px) 50vw, 33vw"' +
      ' width="' + (item.pxW || (item.heightCm || 100) * 10) +
      '" height="' + (item.pxH || (item.widthCm || 100) * 10) +
      '" alt="' + esc(item.alt) + '" loading="lazy" decoding="async"></span>' +
      '<span class="card-caption"><span class="quote">« ' + esc(item.quote) + ' »</span>' +
      (item.quoteAuthor ? '<span class="quote-author">— ' + esc(item.quoteAuthor) + "</span>" : "") +
      '<span class="meta">' + meta + "</span></span></a></article>";
  }
  function renderMore() {
    var next = state.filtered.slice(state.shown, state.shown + PAGE);
    grid.insertAdjacentHTML("beforeend", next.map(cardHTML).join(""));
    state.shown += next.length;
    var remaining = state.filtered.length - state.shown;
    moreBtn.hidden = remaining <= 0;
    updateCounter();
    if (remaining > 0) moreBtn.textContent = "Voir plus d'œuvres (" + remaining + " restantes)";
  }
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      if (!entries[0].isIntersecting || !state.items) return;
      if (state.shown >= state.filtered.length) return;
      if (state.autoLots >= AUTO_LOTS) return; // plafond : bouton ensuite
      state.autoLots += 1;
      renderMore();
    }, { rootMargin: "400px 0px" }).observe(sentinel);
  }
  moreBtn.addEventListener("click", renderMore);

  /* ---------- UI filtres ---------- */
  function facetValues(facets, group) {
    return facets[{ dispo: "dispo", couleur: "couleurs", format: "formats", prix: "prix" }[group]] || [];
  }
  function buildMobileFilters(facets) {
    var host = $("filters-mobile");
    host.innerHTML = GROUPS.map(function (g) {
      var chips = facetValues(facets, g[0]).map(function (v) {
        var mark = g[0] === "couleur"
          ? '<span class="dot" style="background:' + (COLOR_DOTS[v] || "#ccc") + '"></span>'
          : (ICONS[v] ? '<span class="chip-icon" aria-hidden="true">' + ICONS[v] + "</span>" : "");
        return '<button type="button" class="chip" data-filter-group="' + g[0] +
          '" data-filter-value="' + esc(v) + '" aria-pressed="' +
          (state.filters[g[0]].includes(v) ? "true" : "false") + '">' +
          mark + esc(label(g[0], v)) + "</button>";
      }).join("");
      return '<div class="filter-group"><h3>' + g[1] + '</h3><div class="chips">' + chips + "</div></div>";
    }).join("") +
    '<div class="filter-group"><h3>Prix</h3>' +
    '<div class="price-slider"><div class="dual-range">' +
    '<div class="dual-track"></div><div class="dual-fill" id="price-fill"></div>' +
    '<input type="range" id="price-min" min="0" max="1500" step="10" value="' + state.priceMin + '" aria-label="Prix minimum">' +
    '<input type="range" id="price-max" min="0" max="1500" step="10" value="' + state.priceMax + '" aria-label="Prix maximum">' +
    '</div><p class="price-range" id="price-range"></p></div></div>';
    var minEl = $("price-min"), maxEl = $("price-max");
    function showRange() {
      $("price-range").textContent = state.priceMin + " € — " +
        (state.priceMax >= 1500 ? "1 500 € et +" : state.priceMax + " €");
      var fill = $("price-fill");
      fill.style.left = (state.priceMin / 15) + "%";
      fill.style.right = (100 - state.priceMax / 15) + "%";
    }
    showRange();
    minEl.addEventListener("input", function () {
      state.priceMin = Math.min(parseInt(minEl.value, 10), state.priceMax);
      minEl.value = state.priceMin; showRange(); applyFilters();
    });
    maxEl.addEventListener("input", function () {
      state.priceMax = Math.max(parseInt(maxEl.value, 10), state.priceMin);
      maxEl.value = state.priceMax; showRange(); applyFilters();
    });
  }
  function buildDesktopFilters(facets) {
    var host = $("filters-desktop");
    host.innerHTML = GROUPS.map(function (g) {
      var opts = facetValues(facets, g[0]).map(function (v) {
        return '<option value="' + esc(v) + '">' + esc(label(g[0], v)) + "</option>";
      }).join("");
      return "<label>" + g[1] + ' <select data-filter-select="' + g[0] +
        '"><option value="">Toutes</option>' + opts + "</select></label>";
    }).join("") +
    '<button type="button" class="toolbar-btn" id="filters-reset-desktop">Réinitialiser</button>';
    host.querySelectorAll("select").forEach(function (sel) {
      var group = sel.dataset.filterSelect;
      sel.value = state.filters[group][0] || "";
      sel.addEventListener("change", function () {
        state.filters[group] = sel.value ? [sel.value] : [];
        refreshChips(); applyFilters();
      });
    });
    $("filters-reset-desktop").addEventListener("click", resetFilters);
  }
  function refreshChips() {
    document.querySelectorAll(".chip").forEach(function (chip) {
      chip.setAttribute("aria-pressed",
        state.filters[chip.dataset.filterGroup].includes(chip.dataset.filterValue) ? "true" : "false");
    });
    document.querySelectorAll("[data-filter-select]").forEach(function (sel) {
      sel.value = state.filters[sel.dataset.filterSelect][0] || "";
    });
  }
  function resetFilters() {
    GROUPS.forEach(function (g) { state.filters[g[0]] = []; });
    state.q = ""; state.priceMin = 0; state.priceMax = 1500; if (searchInput) searchInput.value = "";
    refreshChips(); applyFilters();
  }
  $("filters-mobile").addEventListener("click", function (event) {
    var chip = event.target.closest(".chip");
    if (!chip) return;
    var group = chip.dataset.filterGroup, value = chip.dataset.filterValue;
    var list = state.filters[group], i = list.indexOf(value);
    if (i >= 0) list.splice(i, 1); else list.push(value);
    refreshChips(); applyFilters(); // le panneau reste ouvert
  });
  $("filters-reset").addEventListener("click", resetFilters);
  $("empty-reset").addEventListener("click", resetFilters);

  var sheet = $("filters-sheet");
  function setSheet(open) {
    sheet.hidden = !open;
    $("filters-open").setAttribute("aria-expanded", open ? "true" : "false");
    if (open) $("filters-apply").focus();
  }
  $("filters-open").addEventListener("click", function () { ensureData(); setSheet(true); });
  sheet.addEventListener("click", function (event) {
    if (event.target.closest("[data-close-filters]")) setSheet(false);
  });

  var debounce;
  searchInput.addEventListener("input", function () {
    ensureData();
    clearTimeout(debounce);
    debounce = setTimeout(function () {
      state.q = searchInput.value.trim();
      applyFilters();
    }, 150);
  });

  /* ---------- Fiche visionneuse ---------- */
  var COLOR_DOTS = { marines: "#1d4e6b", bleu: "#2f5d8a", violet: "#7d4fa3", jaune: "#d9a441",
    orange: "#d97b36", vert: "#4d7c4d", rouge: "#b03a2e", rose: "#d48aa6",
    marron: "#7a4a2b", gris: "#8a8a8a", blanc: "#f2f2f2", noir: "#222222" };
  function formatDate(iso) {
    var d = new Date(iso + "T12:00:00");
    return isNaN(d) ? iso : d.toLocaleDateString("fr-FR",
      { day: "numeric", month: "short", year: "numeric" });
  }
  function colorChips(item) {
    if (!item.colors || !item.colors.length) return "";
    return '<p class="colorchips-label">Voir les toiles en</p><div class="colorchips">' + item.colors.map(function (c) {
      return '<button type="button" class="colorchip" data-color-filter="' + esc(c) +
        '"><span class="dot" style="background:' + (COLOR_DOTS[c] || "#ccc") +
        '"></span>' + esc(c) + "</button>";
    }).join("") + "</div>";
  }

  function autresToiles(item) {
    if (!state.items) return "";
    // Similarité de palette (Jaccard) : couleurs partagées / union.
    // Disponibles uniquement ; égalités départagées par un mix
    // récence + proximité de prix.
    var mine = item.colors;
    var scored = state.items.filter(function (o) {
      return o.slug !== item.slug && o.status === "disponible" && o.colors.length;
    }).map(function (o) {
      var shared = o.colors.filter(function (c) { return mine.includes(c); }).length;
      var union = new Set(mine.concat(o.colors)).size;
      return { o: o, score: union ? shared / union : 0 };
    }).filter(function (x) { return x.score > 0; });
    if (!scored.length) return "";
    var byDate = scored.slice().sort(function (a, b) {
      return b.o.date.localeCompare(a.o.date); });
    var byPrice = scored.slice().sort(function (a, b) {
      return Math.abs((a.o.priceEur || 0) - (item.priceEur || 0)) -
             Math.abs((b.o.priceEur || 0) - (item.priceEur || 0)); });
    scored.forEach(function (x) {
      x.mix = (byDate.indexOf(x) + byPrice.indexOf(x)) / 2;
    });
    scored.sort(function (a, b) {
      return b.score - a.score || a.mix - b.mix;
    });
    var rel = scored.slice(0, 6).map(function (x) { return x.o; });
    return '<div class="autres"><h3>Autres toiles</h3><div class="autres-grid">' +
      rel.map(function (o) {
        return '<button type="button" class="autre" data-goto-slug="' + esc(o.slug) +
          '" aria-label="' + esc(o.quote) + '"><img src="' + esc(o.images["240"]) +
          '" alt="" loading="lazy"></button>';
      }).join("") + "</div></div>";
  }
  function ficheHTML(item) {
    var mail = "mailto:" + EMAIL +
      "?subject=" + encodeURIComponent("Renseignement — " + item.quote +
        " (" + item.dimensionsLabel + (item.priceEur ? ", " + fmtPrice(item.priceEur) : "") + ")") +
      "&body=" + encodeURIComponent("Bonjour,\n\nJe me renseigne sur cette toile :\n" +
        location.origin + item.url + "\n");
    return '<blockquote class="quote">« ' + esc(item.quote) + " »</blockquote>" +
      (item.quoteAuthor ? '<p class="quote-author">— ' + esc(item.quoteAuthor) + "</p>" : "") +
      '<dl class="fiche-rows">' +
      "<div><dt>Technique</dt><dd>" + esc(item.medium) + "</dd></div>" +
      "<div><dt>Dimensions</dt><dd>" + esc(item.dimensionsLabel) + "</dd></div>" +
      (item.priceEur ? "<div><dt>Prix</dt><dd>" + fmtPrice(item.priceEur) + "</dd></div>" : "") +
      "<div><dt>Statut</dt><dd>" + (item.priceEur ? "Disponible" : "Vendue") + "</dd></div>" +
      (item.date ? "<div><dt>Date</dt><dd>" + esc(formatDate(item.date)) + "</dd></div>" : "") +
      "</dl>" + colorChips(item) +
      '<p class="fiche-actions">' +
      (item.priceEur ? '<a class="cta" href="' + mail + '">Réserver cette toile</a>' : "") +
      '<button type="button" class="share-btn" data-share>Partager</button></p>' +
      autresToiles(item);
  }
  /* ---------- Visionneuse : piste coulissante pleine page ----------
     Trois panneaux (précédente, courante, suivante) préchargés ;
     le swipe vaut pour toute la page, pas seulement l'image, et la
     transition suit le doigt façon galerie photo. */
  var viewer = $("viewer"), track = $("viewer-track");
  var animating = false;
  var zoom = { scale: 1, x: 0, y: 0 };
  function panelHTML(item) {
    if (!item) return '<section class="viewer-panel" aria-hidden="true"></section>';
    var rw = item.pxW || (item.heightCm || 100) * 10;
    var rh = item.pxH || (item.widthCm || 100) * 10;
    return '<section class="viewer-panel">' +
      '<div class="viewer-stage"><img class="' + (item.round ? "is-round" : "") +
      '" src="' + esc(item.images["480"]) + '" data-full="' + esc(item.images["1080"]) +
      '" width="' + rw + '" height="' + rh +
      '" style="aspect-ratio:' + rw + "/" + rh + '" alt="' + esc(item.alt) +
      '" draggable="false"></div>' +
      '<div class="viewer-fiche">' + ficheHTML(item) + "</div></section>";
  }
  function preload(index) {
    var item = state.filtered[index];
    if (item) { var im = new Image(); im.src = item.images["1080"]; }
  }
  function currentImg() {
    var panels = track.querySelectorAll(".viewer-panel");
    return panels[1] ? panels[1].querySelector("img") : null;
  }
  function zoomAt(clientX, clientY, newScale) {
    var img = currentImg();
    if (!img) return;
    newScale = Math.min(4, Math.max(1, newScale));
    var rect = img.getBoundingClientRect();
    var cx = rect.left + rect.width / 2 - zoom.x;
    var cy = rect.top + rect.height / 2 - zoom.y;
    var px = (clientX - cx - zoom.x) / zoom.scale;
    var py = (clientY - cy - zoom.y) / zoom.scale;
    zoom.scale = newScale;
    zoom.x = clientX - cx - newScale * px;
    zoom.y = clientY - cy - newScale * py;
    clampZoom(img);
    applyZoom();
  }
  function clampZoom(img) {
    img = img || currentImg();
    if (!img || zoom.scale <= 1) { zoom.x = 0; zoom.y = 0; return; }
    var maxX = img.offsetWidth * (zoom.scale - 1) / 2;
    var maxY = img.offsetHeight * (zoom.scale - 1) / 2;
    zoom.x = Math.min(maxX, Math.max(-maxX, zoom.x));
    zoom.y = Math.min(maxY, Math.max(-maxY, zoom.y));
  }
  function applyZoom() {
    var img = currentImg();
    if (img) img.style.transform = "translate(" + zoom.x + "px," + zoom.y +
      "px) scale(" + zoom.scale + ")";
  }
  function renderViewer() {
    zoom = { scale: 1, x: 0, y: 0 };
    var i = state.viewerIndex;
    track.style.transition = "none";
    track.style.transform = "translateX(-100%)";
    track.innerHTML = panelHTML(state.filtered[i - 1]) +
      panelHTML(state.filtered[i]) + panelHTML(state.filtered[i + 1]);
    track.querySelectorAll(".viewer-panel").forEach(function (panel, idx) {
      if (idx !== 1) { panel.setAttribute("aria-hidden", "true"); panel.inert = true; }
    });
    $("viewer-counter").textContent = (i + 1) + " / " + state.filtered.length;
    $("viewer-prev").hidden = i <= 0;
    $("viewer-next").hidden = i >= state.filtered.length - 1;
    track.querySelectorAll("img[data-full]").forEach(function (img) {
      var full = new Image();
      full.onload = function () { if (img.isConnected) img.src = full.src; };
      full.src = img.dataset.full;
      if (full.complete && full.naturalWidth) img.src = full.src;
    });
    preload(i - 2); preload(i + 2);
    if (item && item.images["1600"]) { var big = new Image(); big.src = item.images["1600"]; }
    var item = state.filtered[i];
    if (item && !viewer.hidden) {
      // URL réelle de la toile, sans rechargement : partage direct,
      // un refresh ouvre la page statique de la toile.
      history.replaceState({ viewer: i }, "", item.url + location.search);
    }
  }
  function openViewer(index, noPush) {
    state.viewerIndex = index;
    state.lastFocus = document.activeElement;
    viewer.hidden = false;
    document.body.style.overflow = "hidden";
    if (!noPush) {
      var clean = new URLSearchParams(location.search);
      clean.delete("oeuvre");
      var qs = clean.toString();
      history.pushState({ viewer: index }, "",
        state.filtered[index].url + (qs ? "?" + qs : ""));
      state.depth += 1;
    }
    renderViewer();
    if (!pswpLoading) {
      var css = document.createElement("link");
      css.rel = "stylesheet";
      css.href = "https://cdn.jsdelivr.net/npm/photoswipe@5/dist/photoswipe.css";
      document.head.appendChild(css);
      pswpLoading = import(
        "https://cdn.jsdelivr.net/npm/photoswipe@5/dist/photoswipe.esm.js");
      pswpLoading.catch(function () { pswpLoading = null; });
    }
    $("viewer-close").focus();
    try {
      var hintCount = parseInt(localStorage.getItem("garanse-swipe-hint") || "0", 10);
      if (hintCount < 3) {
        $("viewer-hint").textContent = window.matchMedia("(pointer: coarse)").matches
          ? "← Glissez pour changer de toile →" : "Flèches ← → · Échap pour fermer";
        $("viewer-hint").hidden = false;
        localStorage.setItem("garanse-swipe-hint", String(hintCount + 1));
        setTimeout(function () { $("viewer-hint").hidden = true; }, 4000);
      }
    } catch (e) { $("viewer-hint").hidden = false; }
  }
  function closeViewer(fromPop) {
    viewer.hidden = true;
    document.body.style.overflow = "";
    if (!fromPop) {
      var d = Math.max(state.depth, 1);
      state.depth = 0;
      history.go(-d);
    } else {
      state.depth = Math.max(state.depth - 1, 0);
    }
    setTimeout(function () {
      var p = new URLSearchParams(location.search);
      if (p.has("oeuvre")) {
        p.delete("oeuvre");
        var qs = p.toString();
        history.replaceState(null, "", location.pathname + (qs ? "?" + qs : ""));
      }
    }, 50);
    // Revenir dans la galerie à l'emplacement de la toile fermée.
    var item = state.filtered[state.viewerIndex];
    if (item) {
      while (state.shown <= state.viewerIndex && state.shown < state.filtered.length) {
        renderMore();
      }
      var card = grid.querySelector('[data-open-artwork="' + item.slug + '"]');
      if (card) {
        var timers = [50, 300].map(function (ms) {
          return setTimeout(function () {
            card.scrollIntoView({ block: "center" });
          }, ms);
        });
        var cancel = function () {
          timers.forEach(clearTimeout);
          window.removeEventListener("touchstart", cancel);
          window.removeEventListener("wheel", cancel);
        };
        window.addEventListener("touchstart", cancel, { passive: true });
        window.addEventListener("wheel", cancel, { passive: true });
        setTimeout(cancel, 700);
        return;
      }
    }
    if (state.lastFocus) state.lastFocus.focus();
  }
  var activePswp = null;
  addEventListener("popstate", function (event) {
    if (activePswp) {
      var item = state.filtered[state.viewerIndex];
      if (item) history.pushState({ viewer: state.viewerIndex }, "",
                                  item.url + location.search);
      activePswp.close();
      return;
    }
    if (!viewer.hidden && !(event.state && "viewer" in event.state)) {
      closeViewer(true);
    } else if ((event.state && "viewer" in event.state) ||

               /\/toiles\//.test(location.pathname)) {
      readURL(); refreshChips(); applyFilters();
      var idx = state.filtered.findIndex(function (i) {
        return i.url === location.pathname; });
      if (idx >= 0) {
        if (viewer.hidden) openViewer(idx, true);
        else {
          state.depth = Math.max(state.depth - 1, 1);
          state.viewerIndex = idx; renderViewer();
        }
      }
    }
  });
  function canStep(step) {
    var n = state.viewerIndex + step;
    return n >= 0 && n < state.filtered.length;
  }
  function stepViewer(step) {
    if (animating || !canStep(step)) return;
    animating = true;
    track.style.transition = "transform .32s ease";
    track.style.transform = "translateX(" + (step > 0 ? -200 : 0) + "%)";
    setTimeout(function () {
      state.viewerIndex += step;
      animating = false;
      renderViewer();
    }, 190);
  }
  $("viewer-close").addEventListener("click", function () { closeViewer(); });
  viewer.addEventListener("click", function (event) {
    var shareBtn = event.target.closest("[data-share]");
    if (shareBtn) {
      var item = state.filtered[state.viewerIndex];
      if (item) {
        var data = { title: "Garanse — " + item.quote,
                     url: location.origin + item.url };
        if (navigator.share) navigator.share(data).catch(function () {});
        else if (navigator.clipboard) {
          navigator.clipboard.writeText(data.url);
          shareBtn.textContent = "Lien copié";
          setTimeout(function () { shareBtn.textContent = "Partager"; }, 2000);
        }
      }
      return;
    }
    var autre = event.target.closest("[data-goto-slug]");
    if (autre) {
      var idx = state.filtered.findIndex(function (i) {
        return i.slug === autre.dataset.gotoSlug; });
      if (idx < 0) { // hors filtre courant : repartir du catalogue complet
        state.filters = { dispo: [], couleur: [], format: [], prix: [] };
        state.q = ""; state.priceMin = 0; state.priceMax = 1500; refreshChips(); applyFilters();
        idx = state.filtered.findIndex(function (i) {
          return i.slug === autre.dataset.gotoSlug; });
      }
      if (idx >= 0) {
        state.viewerIndex = idx;
        history.pushState({ viewer: idx }, "",
          state.filtered[idx].url + location.search);
        state.depth += 1;
        renderViewer();
      }
      return;
    }
    var imgEl = currentImg();
    if (imgEl) {
      var r = imgEl.getBoundingClientRect();
      if (event.clientX >= r.left && event.clientX <= r.right &&
          event.clientY >= r.top && event.clientY <= r.bottom) {
        openZoom(); return;
      }
    }
    var chip = event.target.closest("[data-color-filter]");
    if (!chip) return;
    state.filters.couleur = [chip.dataset.colorFilter];
    refreshChips(); applyFilters();
    // Entrée d'historique propre : Retour ramène à la toile regardée.
    viewer.hidden = true;
    document.body.style.overflow = "";
    history.pushState(null, "", BASE + "/" + location.search);
  });

  /* Zoom : PhotoSwipe sur la seule toile affichée, retour au viewer swipe. */
  var pswpLoading = null;
  function openZoom() {
    var item = state.filtered[state.viewerIndex];
    if (!item) return;
    if (!pswpLoading) {
      var css = document.createElement("link");
      css.rel = "stylesheet";
      css.href = "https://cdn.jsdelivr.net/npm/photoswipe@5/dist/photoswipe.css";
      document.head.appendChild(css);
      pswpLoading = import(
        "https://cdn.jsdelivr.net/npm/photoswipe@5/dist/photoswipe.esm.js");
    }
    pswpLoading.then(function (mod) {
      var it = item;
      var w = it.pxW || (it.heightCm || 100) * 10;
      var h = it.pxH || (it.widthCm || 100) * 10;
      var scale = Math.min(1, 1600 / Math.max(w, h));
      var pswp = new mod.default({
        dataSource: [{ src: it.images["1600"] || it.images["1080"],
                       msrc: (currentImg() && currentImg().src) || it.images["480"],
                       width: Math.round(w * scale),
                       height: Math.round(h * scale), alt: it.alt }],
        index: 0,
        bgOpacity: 1, showHideAnimationType: "zoom",
        showAnimationDuration: 320, hideAnimationDuration: 260,
        getThumbBoundsFn: function () {
          var img = currentImg();
          if (!img) return null;
          var r = img.getBoundingClientRect();
          var ratio = (img.naturalWidth || w) / (img.naturalHeight || h);
          var pw = Math.min(r.width, r.height * ratio);
          var ph = pw / ratio;
          return { x: r.left + (r.width - pw) / 2,
                   y: r.top + (r.height - ph) / 2 + window.scrollY, w: pw };
        },
        wheelToZoom: true, pinchToClose: true, closeOnVerticalDrag: true,
        allowPanToNext: false
      });
      activePswp = pswp;
      pswp.on("close", function () { activePswp = null; renderViewer(); });
      pswp.init();
    }).catch(function () {});
  }
  $("viewer-prev").addEventListener("click", function () { stepViewer(-1); });
  $("viewer-next").addEventListener("click", function () { stepViewer(1); });
  grid.addEventListener("click", function (event) {
    var link = event.target.closest("[data-open-artwork]");
    if (!link || !state.items) return;
    var index = state.filtered.findIndex(function (i) { return i.slug === link.dataset.openArtwork; });
    if (index < 0) return;
    event.preventDefault();
    openViewer(index);
  });
  document.addEventListener("keydown", function (event) {
    if (!viewer.hidden && event.key === "Tab") {
      var focusables = viewer.querySelectorAll(
        'button:not([hidden]), a[href], [tabindex]:not([tabindex="-1"])');
      var list = Array.prototype.filter.call(focusables, function (el) {
        return !el.closest('[aria-hidden="true"]') && el.offsetParent !== null;
      });
      if (list.length) {
        var first = list[0], last = list[list.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault(); last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault(); first.focus();
        }
      }
    }
    if (!viewer.hidden) {
      if (event.key === "Escape" && !activePswp) closeViewer();
      if (event.key === "ArrowLeft") stepViewer(-1);
      if (event.key === "ArrowRight") stepViewer(1);
    }
    if (event.key === "Escape" && !sheet.hidden) setSheet(false);
  });

  /* Swipe gauche/droite sur toute la visionneuse : suivi du doigt,
     seuil + flick, butée sans boucle, gestes verticaux abandonnés
     (touch-action: pan-y), contrôles exclus, aucun clic post-swipe. */
  (function addViewerSwipe() {
    var startX = 0, startY = 0, dx = 0, startT = 0, tracking = false, horizontal = false;
    viewer.addEventListener("pointerdown", function (event) {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (event.target.closest("input, select")) return;
      tracking = true; horizontal = false;
      try { viewer.setPointerCapture(event.pointerId); } catch (e) {}
      startX = event.clientX; startY = event.clientY; dx = 0;
      startT = performance.now();
    });
    viewer.addEventListener("pointermove", function (event) {
      if (!tracking) return;
      dx = event.clientX - startX;
      var dy = event.clientY - startY;
      if (!horizontal) {
        if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) { tracking = false; return; }
        if (Math.abs(dx) > 14) horizontal = true; else return;
      }
      var resisted = canStep(dx < 0 ? 1 : -1) ? dx : dx / 3; // butée
      track.style.transition = "none";
      track.style.transform = "translateX(calc(-100% + " + resisted + "px))";
    });
    function end(event) {
      if (!tracking) return;
      tracking = false;
      if (!horizontal) return;
      var dt = Math.max(performance.now() - startT, 1);
      var flick = Math.abs(dx) / dt > 0.45 && Math.abs(dx) > 24;
      var step = dx < 0 ? 1 : -1;
      if ((Math.abs(dx) > 45 || flick) && canStep(step)) {
        stepViewer(step);
      } else {
        track.style.transition = "transform .25s ease";
        track.style.transform = "translateX(-100%)";
      }
      if (Math.abs(dx) > 20) {
        event.preventDefault();
        var kill = function (e) { e.stopPropagation(); e.preventDefault(); };
        viewer.addEventListener("click", kill, { capture: true, once: true });
        setTimeout(function () { viewer.removeEventListener("click", kill, { capture: true }); }, 30);
      }
    }
    viewer.addEventListener("pointerup", end);
    viewer.addEventListener("pointercancel", end);
  })();

  /* ---------- Retour en haut ---------- */
  var backTop = $("back-top");
  addEventListener("scroll", function () { backTop.hidden = scrollY < 600; }, { passive: true });
  backTop.addEventListener("click", function () {
    scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });

  /* ---------- Chargement paresseux des données ---------- */
  var loading = null;
  function ensureData() {
    if (state.items || loading) return loading;
    loading = fetch(DATA_URL).then(function (r) {
      if (!r.ok) throw new Error("artworks.json " + r.status);
      return r.json();
    }).then(function (data) {
      state.items = data.items;
      buildMobileFilters(data.facets);
      buildDesktopFilters(data.facets);
      applyFilters();
      var slug = new URLSearchParams(location.search).get("oeuvre");
      if (slug) {
        var index = state.filtered.findIndex(function (i) { return i.slug === slug; });
        if (index >= 0) openViewer(index);
      }
    }).catch(function () {
      counter.textContent = "Catalogue indisponible — la liste complète reste accessible ci-dessous.";
    });
    return loading;
  }
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  var toolbar = $("toolbar");
  var headerEl = document.querySelector(".site-header");
  if (toolbar && headerEl) headerEl.appendChild(toolbar);
  window.addEventListener("scroll", function () {
    var y = window.scrollY;
    if (y > 120) toolbar.classList.add("compact");
    else if (y < 40) {
      toolbar.classList.remove("compact");
      toolbar.classList.remove("search-open");
    }
  }, { passive: true });
  searchInput.addEventListener("focus", function () {
    toolbar.classList.add("search-open");
  });
  searchInput.addEventListener("blur", function () {
    if (!searchInput.value) toolbar.classList.remove("search-open");
  });
  readURL();
  $("sort-select").value = state.sort;
  if (state.q || activeCount() ||
      new URLSearchParams(location.search).get("oeuvre")) {
    ensureData();
  } else if ("requestIdleCallback" in window) {
    requestIdleCallback(ensureData, { timeout: 2500 });
  } else {
    setTimeout(ensureData, 1200);
  }
})();
