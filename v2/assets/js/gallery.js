/* Galerie Garanse v2 — JS vanilla, aucune bibliothèque.
   Filtres Disponibilité/Couleur/Format/Prix (OU dans une facette,
   ET entre facettes), recherche normalisée sans accents, compteur
   aria-live, état vide, scroll infini plafonné (3 lots auto puis
   bouton), Grille/Diaporama, visionneuse, swipe mobile.
   Mobile : panneau de boutons tactiles dépliés qui reste ouvert —
   aucun <select> natif (bug Android constaté). Bureau : listes
   déroulantes. artworks.json unique, chargé paresseusement. */
(function () {
  "use strict";

  var BASE = document.querySelector('link[rel="stylesheet"]').href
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
    q: "", view: "grille", viewerIndex: -1, slideIndex: 0,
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
    state.view = p.get("vue") === "diaporama" ? "diaporama" : "grille";
    if (searchInput) searchInput.value = state.q;
  }
  function syncURL() {
    var url = new URL(location.href);
    GROUPS.forEach(function (g) {
      if (state.filters[g[0]].length) url.searchParams.set(g[0], state.filters[g[0]].join(","));
      else url.searchParams.delete(g[0]);
    });
    if (state.q) url.searchParams.set("q", state.q); else url.searchParams.delete("q");
    if (state.view === "diaporama") url.searchParams.set("vue", "diaporama");
    else url.searchParams.delete("vue");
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
    state.shown = 0; state.autoLots = 0;
    grid.innerHTML = "";
    renderMore();
    updateCounter(); updateFilterCount(); syncURL();
    if (state.view === "diaporama") { state.slideIndex = 0; renderSlide(); }
  }
  function updateCounter() {
    var n = state.filtered.length;
    counter.textContent = n === 0 ? "Aucune toile"
      : n + (n > 1 ? " toiles" : " toile");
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

  /* ---------- Rendu grille (lots plafonnés) ---------- */
  function cardHTML(item) {
    var meta = esc(item.medium) + " · " + esc(item.dimensionsLabel) +
      (item.priceEur ? " · " + item.priceEur + " €"
                     : ' · <span class="status-sold">Vendue</span>');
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

  /* ---------- Grille / Diaporama ---------- */
  function setView(view) {
    state.view = view;
    $("view-grid").setAttribute("aria-pressed", view === "grille" ? "true" : "false");
    $("view-slideshow").setAttribute("aria-pressed", view === "diaporama" ? "true" : "false");
    $("results").hidden = view !== "grille";
    $("slideshow").hidden = view !== "diaporama";
    if (view === "diaporama") renderSlide();
    syncURL();
  }
  $("view-grid").addEventListener("click", function () { setView("grille"); });
  $("view-slideshow").addEventListener("click", function () { ensureData(); setView("diaporama"); });

  function ficheHTML(item) {
    var mail = "mailto:" + EMAIL +
      "?subject=" + encodeURIComponent("Renseignement — " + item.quote +
        " (" + item.dimensionsLabel + (item.priceEur ? ", " + item.priceEur + " €" : "") + ")") +
      "&body=" + encodeURIComponent("Bonjour,\n\nJe me renseigne sur cette toile :\n" +
        location.origin + item.url + "\n");
    return '<blockquote class="quote">« ' + esc(item.quote) + " »</blockquote>" +
      (item.quoteAuthor ? '<p class="quote-author">— ' + esc(item.quoteAuthor) + "</p>" : "") +
      '<p class="meta">' + esc(item.medium) + " · " + esc(item.dimensionsLabel) +
      (item.priceEur ? " · " + item.priceEur + " €" : ' · <span class="status-sold">Vendue</span>') + "</p>" +
      (item.priceEur ? '<p><a class="cta" href="' + mail + '">Se renseigner / réserver cette toile</a></p>' : "") +
      '<p><a href="' + esc(item.url) + '">Fiche complète de la toile</a></p>';
  }
  function renderSlide() {
    var item = state.filtered[state.slideIndex];
    var img = $("slideshow-img");
    if (!item) { $("slideshow-fiche").innerHTML = "<p>Aucune toile.</p>"; img.removeAttribute("src"); return; }
    img.src = item.images["1080"]; img.alt = item.alt;
    img.className = item.round ? "is-round" : "";
    $("slideshow-fiche").innerHTML = ficheHTML(item);
    $("slideshow-counter").textContent = (state.slideIndex + 1) + " / " + state.filtered.length;
  }
  function stepSlide(delta) {
    var n = state.filtered.length;
    if (!n) return;
    state.slideIndex = Math.min(Math.max(state.slideIndex + delta, 0), n - 1);
    renderSlide();
  }
  $("slideshow-prev").addEventListener("click", function () { stepSlide(-1); });
  $("slideshow-next").addEventListener("click", function () { stepSlide(1); });

  /* ---------- Visionneuse ---------- */
  var viewer = $("viewer");
  function openViewer(index) {
    state.viewerIndex = index;
    state.lastFocus = document.activeElement;
    viewer.hidden = false;
    document.body.style.overflow = "hidden";
    renderViewer();
    $("viewer-close").focus();
  }
  function closeViewer() {
    viewer.hidden = true;
    document.body.style.overflow = "";
    var url = new URL(location.href);
    url.searchParams.delete("oeuvre");
    history.replaceState(null, "", url);
    if (state.lastFocus) state.lastFocus.focus();
  }
  function renderViewer() {
    var item = state.filtered[state.viewerIndex];
    if (!item) return;
    var img = $("viewer-img");
    img.src = item.images["1080"]; img.alt = item.alt;
    img.className = item.round ? "is-round" : "";
    $("viewer-fiche").innerHTML = ficheHTML(item);
    var url = new URL(location.href);
    url.searchParams.set("oeuvre", item.slug);
    history.replaceState(null, "", url);
  }
  function stepViewer(delta) {
    var n = state.filtered.length;
    var next = state.viewerIndex + delta;
    if (next < 0 || next >= n) return;
    state.viewerIndex = next;
    renderViewer();
  }
  $("viewer-close").addEventListener("click", closeViewer);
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
    if (!viewer.hidden) {
      if (event.key === "Escape") closeViewer();
      if (event.key === "ArrowLeft") stepViewer(-1);
      if (event.key === "ArrowRight") stepViewer(1);
    } else if (state.view === "diaporama" && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) {
      if (event.key === "ArrowLeft") stepSlide(-1);
      if (event.key === "ArrowRight") stepSlide(1);
    }
    if (event.key === "Escape" && !sheet.hidden) setSheet(false);
  });

  /* ---------- Swipe gauche/droite (visionneuse + diaporama) ----------
     Suivi du doigt, seuil + flick, butée sans boucle aux extrémités,
     gestes verticaux abandonnés (touch-action: pan-y), contrôles
     exclus, aucun clic après un swipe. */
  function addSwipe(stage, img, onStep, canStep) {
    var startX = 0, startY = 0, dx = 0, startT = 0, tracking = false, horizontal = false;
    stage.addEventListener("pointerdown", function (event) {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (event.target.closest("button, a, input, select")) return;
      tracking = true; horizontal = false;
      startX = event.clientX; startY = event.clientY; dx = 0;
      startT = performance.now();
    });
    stage.addEventListener("pointermove", function (event) {
      if (!tracking) return;
      dx = event.clientX - startX;
      var dy = event.clientY - startY;
      if (!horizontal) {
        if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) { tracking = false; return; }
        if (Math.abs(dx) > 8) horizontal = true; else return;
      }
      var resisted = canStep(dx < 0 ? 1 : -1) ? dx : dx / 3; // butée
      img.style.transition = "none";
      img.style.transform = "translateX(" + resisted + "px)";
    });
    function end(event) {
      if (!tracking) return;
      tracking = false;
      if (!horizontal) return;
      var dt = Math.max(performance.now() - startT, 1);
      var flick = Math.abs(dx) / dt > 0.45 && Math.abs(dx) > 24;
      var step = dx < 0 ? 1 : -1;
      img.style.transition = "transform .25s ease";
      img.style.transform = "";
      if ((Math.abs(dx) > 60 || flick) && canStep(step)) onStep(step);
      event.preventDefault();
      // Supprime le clic fantôme post-swipe.
      var kill = function (e) { e.stopPropagation(); e.preventDefault(); };
      stage.addEventListener("click", kill, { capture: true, once: true });
      setTimeout(function () { stage.removeEventListener("click", kill, { capture: true }); }, 350);
    }
    stage.addEventListener("pointerup", end);
    stage.addEventListener("pointercancel", end);
  }
  addSwipe(document.querySelector(".viewer-stage"), $("viewer-img"),
    stepViewer, function (step) {
      var n = state.viewerIndex + step;
      return n >= 0 && n < state.filtered.length;
    });
  addSwipe(document.querySelector(".slideshow-stage"), $("slideshow-img"),
    stepSlide, function (step) {
      var n = state.slideIndex + step;
      return n >= 0 && n < state.filtered.length;
    });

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
      setView(state.view);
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
  if (state.q || activeCount() || state.view === "diaporama" ||
      new URLSearchParams(location.search).get("oeuvre")) {
    ensureData();
  } else if ("requestIdleCallback" in window) {
    requestIdleCallback(ensureData, { timeout: 2500 });
  } else {
    setTimeout(ensureData, 1200);
  }
})();
