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

  var BASE = document.querySelector('link[href$="/assets/css/main.css"]').href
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
    ["format", "Format"], ["prix", "Prix"]
  ];

  var state = {
    items: null, filtered: [], shown: 0, autoLots: 0,
    filters: { dispo: [], couleur: [], format: [], prix: [] },
    q: "", sort: "recent", viewerIndex: -1,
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
    url.searchParams.delete("vue");
    history.replaceState(null, "", url);
  }

  /* ---------- Filtrage / recherche ---------- */
  function matches(item) {
    var f = state.filters;
    if (f.dispo.length && !f.dispo.includes(item.status)) return false;
    if (f.couleur.length && !item.colors.some(function (c) { return f.couleur.includes(c); })) return false;
    if (f.format.length) {
      var formats = [item.sizeBucket, item.orientation].filter(Boolean);
      if (!formats.some(function (v) { return f.format.includes(v); })) return false;
    }
    if (f.prix.length && !f.prix.includes(item.priceBucket)) return false;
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
      : (state.shown < n ? state.shown + " / " + n + " toiles"
                         : n + (n > 1 ? " toiles" : " toile"));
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
    var host = $("active-pills");
    if (!host) return;
    var pills = [];
    GROUPS.forEach(function (g) {
      state.filters[g[0]].forEach(function (v) {
        pills.push({ group: g[0], value: v, text: label(g[0], v) });
      });
    });
    if (state.q) pills.push({ group: "q", value: state.q, text: "« " + state.q + " »" });
    host.hidden = pills.length === 0;
    host.innerHTML = pills.map(function (pill) {
      return '<button type="button" class="active-pill" data-pill-group="' + pill.group +
        '" data-pill-value="' + esc(pill.value) + '">' + esc(pill.text) +
        ' <span aria-hidden="true">✕</span></button>';
    }).join("");
    var reset = $("filters-reset-desktop");
    if (reset) reset.hidden = pills.length === 0;
  }
  $("active-pills").addEventListener("click", function (event) {
    var pill = event.target.closest("[data-pill-group]");
    if (!pill) return;
    if (pill.dataset.pillGroup === "q") {
      state.q = ""; if (searchInput) searchInput.value = "";
    } else {
      var list = state.filters[pill.dataset.pillGroup];
      var i = list.indexOf(pill.dataset.pillValue);
      if (i >= 0) list.splice(i, 1);
    }
    refreshChips(); applyFilters();
  });
  $("sort-select").addEventListener("change", function (event) {
    ensureData();
    state.sort = event.target.value;
    applyFilters();
  });

  /* ---------- Rendu grille (lots plafonnés) ---------- */
  function cardHTML(item) {
    var meta = esc(item.medium) + " · " + esc(item.dimensionsLabel) +
      (item.priceEur ? ' · <span class="price">' + fmtPrice(item.priceEur) + "</span>"
                     : ' <span class="badge sold">Vendue</span>');
    return '<article class="card"><a class="card-link" href="' + esc(item.url) +
      '" data-open-artwork="' + esc(item.slug) + '">' +
      '<span class="card-frame"><img class="card-img' + (item.round ? " is-round" : "") +
      '" src="' + esc(item.images["480"]) + '"' +
      ' srcset="' + esc(item.images["240"]) + ' 240w, ' + esc(item.images["360"]) +
      ' 360w, ' + esc(item.images["480"]) + ' 480w, ' + esc(item.images["720"]) + ' 720w"' +
      ' sizes="(max-width: 767px) 100vw, (max-width: 1023px) 50vw, 33vw"' +
      ' alt="' + esc(item.alt) + '" loading="lazy" decoding="async"></span>' +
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
        return '<button type="button" class="chip" data-filter-group="' + g[0] +
          '" data-filter-value="' + esc(v) + '" aria-pressed="' +
          (state.filters[g[0]].includes(v) ? "true" : "false") + '">' +
          esc(label(g[0], v)) + "</button>";
      }).join("");
      return '<div class="filter-group"><h3>' + g[1] + '</h3><div class="chips">' + chips + "</div></div>";
    }).join("");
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
    state.q = ""; if (searchInput) searchInput.value = "";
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
  var COLOR_DOTS = { bleu: "#2f5d8a", violet: "#7d4fa3", jaune: "#d9a441",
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
    var rel = state.items.filter(function (o) {
      return o.slug !== item.slug && o.colors.some(function (c) {
        return item.colors.includes(c); });
    }).slice(0, 6);
    if (!rel.length) return "";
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
      (item.priceEur ? '<p><a class="cta" href="' + mail + '">Se renseigner / réserver cette toile</a></p>' : "") +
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
    return '<section class="viewer-panel">' +
      '<div class="viewer-stage"><img class="' + (item.round ? "is-round" : "") +
      '" src="' + esc(item.images["1080"]) + '" alt="' + esc(item.alt) +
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
    preload(i - 2); preload(i + 2);
    var item = state.filtered[i];
    if (item && !viewer.hidden) {
      // URL réelle de la toile, sans rechargement : partage direct,
      // un refresh ouvre la page statique de la toile.
      history.replaceState({ viewer: i }, "", item.url);
    }
  }
  /* ---------- Visionneuse PhotoSwipe v5 (chargée à la demande) ---------- */
  var pswp = null, pswpLoading = null;
  function loadPhotoSwipe() {
    if (!pswpLoading) {
      var css = document.createElement("link");
      css.rel = "stylesheet";
      css.href = "https://cdn.jsdelivr.net/npm/photoswipe@5/dist/photoswipe.css";
      document.head.appendChild(css);
      pswpLoading = import(
        "https://cdn.jsdelivr.net/npm/photoswipe@5/dist/photoswipe.esm.js");
    }
    return pswpLoading;
  }
  function captionHTML(item) {
    var mail = "mailto:" + EMAIL + "?subject=" +
      encodeURIComponent("Renseignement — " + item.quote) +
      "&body=" + encodeURIComponent("Bonjour,\n\nJe me renseigne sur cette toile :\n" +
        location.origin + item.url);
    return '<div class="pswp-caption-inner">' +
      '<p class="pswp-quote">« ' + esc(item.quote) + ' »' +
      (item.quoteAuthor ? ' <span>— ' + esc(item.quoteAuthor) + "</span>" : "") + "</p>" +
      '<p class="pswp-meta">' + esc(item.medium) + " · " + esc(item.dimensionsLabel) +
      (item.priceEur ? " · <strong>" + fmtPrice(item.priceEur) + "</strong>"
                     : ' · <span class="badge-sold">Vendue</span>') + "</p>" +
      (item.priceEur ? '<a class="pswp-cta" href="' + mail +
        '">Se renseigner / réserver</a>' : "") +
      "</div>";
  }
  function openViewer(index) {
    state.viewerIndex = index;
    state.lastFocus = document.activeElement;
    loadPhotoSwipe().then(function (mod) {
      var PhotoSwipe = mod.default;
      var dataSource = state.filtered.map(function (item) {
        var w = item.pxW || 1080;
        var h = item.pxH || Math.round(1080 * (item.heightCm || 1) /
                                        (item.widthCm || 1));
        var scale = Math.min(1, 1080 / Math.max(w, h));
        return { src: item.images["1080"], width: Math.round(w * scale),
                 height: Math.round(h * scale), alt: item.alt, item: item };
      });
      pswp = new PhotoSwipe({
        dataSource: dataSource,
        index: index,
        bgOpacity: 1,
        showHideAnimationType: "fade",
        wheelToZoom: true,
        pinchToClose: true,
        closeOnVerticalDrag: true,
        paddingFn: function () { return { top: 56, bottom: 120, left: 0, right: 0 }; }
      });
      pswp.on("uiRegister", function () {
        pswp.ui.registerElement({
          name: "caption", order: 9, isButton: false, appendTo: "wrapper",
          onInit: function (el, pswp) {
            el.className = "pswp-caption";
            pswp.on("change", function () {
              el.innerHTML = captionHTML(pswp.currSlide.data.item);
            });
          }
        });
        pswp.ui.registerElement({
          name: "share", order: 8, isButton: true, appendTo: "bar",
          html: "⤴ Partager",
          onClick: function () {
            var item = pswp.currSlide.data.item;
            var data = { title: "Garanse — " + item.quote,
                         url: location.origin + item.url };
            if (navigator.share) navigator.share(data).catch(function () {});
            else if (navigator.clipboard) navigator.clipboard.writeText(data.url);
          }
        });
      });
      pswp.on("change", function () {
        state.viewerIndex = pswp.currIndex;
        var item = state.filtered[pswp.currIndex];
        if (item) history.replaceState({ viewer: pswp.currIndex }, "", item.url);
      });
      pswp.on("close", function () {
        pswp = null;
        if (history.state && "viewer" in history.state) history.back();
        if (state.lastFocus) state.lastFocus.focus();
      });
      history.pushState({ viewer: index }, "", state.filtered[index].url);
      pswp.init();
    }).catch(function () {
      // CDN injoignable : la carte reste un lien vers la page toile.
      location.href = state.filtered[index].url;
    });
  }
  function closeViewer() { if (pswp) pswp.close(); }
  addEventListener("popstate", function (event) {
    if (pswp && !(event.state && "viewer" in event.state)) pswp.close();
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
    }, 330);
  }
  $("viewer-close").addEventListener("click", closeViewer);
  $("viewer-share").addEventListener("click", function () {
    var item = state.filtered[state.viewerIndex];
    if (!item) return;
    var data = { title: "Garanse — " + item.quote, url: location.origin + item.url };
    if (navigator.share) { navigator.share(data).catch(function () {}); }
    else if (navigator.clipboard) {
      navigator.clipboard.writeText(data.url);
      $("viewer-share").textContent = "✓ Lien copié";
      setTimeout(function () { $("viewer-share").textContent = "⤴ Partager"; }, 2000);
    }
  });
  viewer.addEventListener("click", function (event) {
    var autre = event.target.closest("[data-goto-slug]");
    if (autre) {
      var idx = state.filtered.findIndex(function (i) {
        return i.slug === autre.dataset.gotoSlug; });
      if (idx < 0) { // hors filtre courant : repartir du catalogue complet
        state.filters = { dispo: [], couleur: [], format: [], prix: [] };
        state.q = ""; refreshChips(); applyFilters();
        idx = state.filtered.findIndex(function (i) {
          return i.slug === autre.dataset.gotoSlug; });
      }
      if (idx >= 0) { state.viewerIndex = idx; renderViewer(); }
      return;
    }
    var chip = event.target.closest("[data-color-filter]");
    if (!chip) return;
    state.filters.couleur = [chip.dataset.colorFilter];
    refreshChips(); applyFilters(); closeViewer();
  });
  $("viewer-prev").addEventListener("click", function () { stepViewer(-1); });
  $("viewer-next").addEventListener("click", function () { stepViewer(1); });
  grid.addEventListener("click", function (event) {
    var link = event.target.closest("[data-open-artwork]");
    if (!link || !state.items) return; // sans données : navigation normale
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
      if (event.key === "Escape") closeViewer();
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
    var pointers = {}, pinchDist = 0, pinchScale = 1, lastTap = 0, panStart = null;
    viewer.addEventListener("pointerdown", function (event) {
      pointers[event.pointerId] = { x: event.clientX, y: event.clientY };
      var ids = Object.keys(pointers);
      if (ids.length === 2) { // pinch
        tracking = false;
        var a = pointers[ids[0]], b = pointers[ids[1]];
        pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
        pinchScale = zoom.scale;
        return;
      }
      if (animating) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (event.target.closest("button, a, input, select")) return;
      tracking = true; horizontal = false;
      if (zoom.scale > 1) {
        panStart = { x: event.clientX, y: event.clientY, zx: zoom.x, zy: zoom.y };
      }
      try { viewer.setPointerCapture(event.pointerId); } catch (e) {}
      startX = event.clientX; startY = event.clientY; dx = 0;
      startT = performance.now();
    });
    viewer.addEventListener("pointermove", function (event) {
      if (pointers[event.pointerId]) {
        pointers[event.pointerId] = { x: event.clientX, y: event.clientY };
      }
      var ids = Object.keys(pointers);
      if (ids.length === 2 && pinchDist) {
        var a = pointers[ids[0]], b = pointers[ids[1]];
        var dist = Math.hypot(a.x - b.x, a.y - b.y);
        zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2,
               pinchScale * dist / pinchDist);
        return;
      }
      if (zoom.scale > 1 && panStart) {
        zoom.x = panStart.zx + event.clientX - panStart.x;
        zoom.y = panStart.zy + event.clientY - panStart.y;
        clampZoom();
        applyZoom();
        return;
      }
      if (!tracking) return;
      dx = event.clientX - startX;
      var dy = event.clientY - startY;
      if (!horizontal) {
        if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) { tracking = false; return; }
        if (Math.abs(dx) > 8) horizontal = true; else return;
      }
      var resisted = canStep(dx < 0 ? 1 : -1) ? dx : dx / 3; // butée
      track.style.transition = "none";
      track.style.transform = "translateX(calc(-100% + " + resisted + "px))";
    });
    function end(event) {
      delete pointers[event.pointerId];
      if (Object.keys(pointers).length < 2) pinchDist = 0;
      panStart = null;
      // double-tap sur l'image : zoom x2 / retour
      if (event.target.closest(".viewer-stage") && !horizontal &&
          Math.abs(dx) < 10) {
        var now = performance.now();
        if (now - lastTap < 320) {
          var img = currentImg();
          if (img) img.style.transition = "transform .25s ease";
          if (zoom.scale > 1) { zoom = { scale: 1, x: 0, y: 0 }; applyZoom(); }
          else zoomAt(event.clientX, event.clientY, 2.5);
          setTimeout(function () { if (img) img.style.transition = ""; }, 260);
          lastTap = 0;
        } else lastTap = now;
      }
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
      event.preventDefault();
      var kill = function (e) { e.stopPropagation(); e.preventDefault(); };
      viewer.addEventListener("click", kill, { capture: true, once: true });
      setTimeout(function () { viewer.removeEventListener("click", kill, { capture: true }); }, 350);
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
