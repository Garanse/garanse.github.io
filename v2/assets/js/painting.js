/* Page toile : tap sur l'image -> PhotoSwipe plein écran.
   Swipe entre toiles (URL synchronisée), à la fermeture on atterrit
   sur la page de la toile affichée. */
(function () {
  "use strict";
  var img = document.querySelector(".painting-img");
  if (!img) return;
  var base = location.pathname.replace(/\/\d{4}\/\d{2}\/\d{2}\/[^/]+\/?$/, "");
  var EMAIL = "annegaranse@gmail.com";
  img.style.cursor = "zoom-in";
  if (location.search) {
    document.querySelectorAll(".painting-nav a, .colorchip").forEach(function (a) {
      if (a.pathname !== location.pathname && !a.search) a.href += location.search;
    });
  }
  img.title = "Agrandir";

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function fmtPrice(n) { return n == null ? "" : n.toLocaleString("fr-FR") + " €"; }


  // Même logique de filtres/tri/recherche que la galerie, depuis la query.
  function applyContext(all) {
    var p = new URLSearchParams(location.search);
    function list(name) {
      var v = p.get(name);
      return v ? v.split(",").filter(Boolean) : [];
    }
    var dispo = list("dispo"), couleur = list("couleur"),
        format = list("format"), prix = list("prix"), q = p.get("q") || "";
    var terms = q.toLowerCase().normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").split(/\s+/).filter(Boolean);
    var items = all.filter(function (item) {
      if (dispo.length && !dispo.includes(item.status)) return false;
      if (couleur.length && !item.colors.some(function (c) {
        return couleur.includes(c); })) return false;
      if (format.length) {
        var formats = [item.sizeBucket, item.orientation].filter(Boolean);
        if (!formats.some(function (v) { return format.includes(v); })) return false;
      }
      if (prix.length && !prix.includes(item.priceBucket)) return false;
      if (terms.length && !terms.every(function (t) {
        return (item.searchText || "").includes(t); })) return false;
      return true;
    });
    var tri = p.get("tri");
    if (tri === "ancien") items.reverse();
    if (tri === "prix-asc") items.sort(function (a, b) {
      return (a.priceEur || Infinity) - (b.priceEur || Infinity); });
    if (tri === "prix-desc") items.sort(function (a, b) {
      return (b.priceEur || -1) - (a.priceEur || -1); });
    // La toile courante doit toujours être dans le viewer.
    if (!items.some(function (i) { return i.url === location.pathname; })) return all;
    return items;
  }
  img.addEventListener("click", function () {
    var css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "https://cdn.jsdelivr.net/npm/photoswipe@5/dist/photoswipe.css";
    document.head.appendChild(css);
    Promise.all([
      import("https://cdn.jsdelivr.net/npm/photoswipe@5/dist/photoswipe.esm.js"),
      fetch(base + "/assets/data/artworks.json").then(function (r) { return r.json(); })
    ]).then(function (results) {
      var PhotoSwipe = results[0].default;
      var items = applyContext(results[1].items);
      var index = items.findIndex(function (i) { return i.url === location.pathname; });
      if (index < 0) index = 0;
      var startUrl = location.pathname;
      var dataSource = items.map(function (item) {
        var w = item.pxW || 1080;
        var h = item.pxH || Math.round(1080 * (item.heightCm || 1) / (item.widthCm || 1));
        var scale = Math.min(1, 1080 / Math.max(w, h));
        return { src: item.images["1080"], width: Math.round(w * scale),
                 height: Math.round(h * scale), alt: item.alt, item: item };
      });
      var pswp = new PhotoSwipe({
        dataSource: dataSource, index: index, bgOpacity: 1,
        showHideAnimationType: "fade", wheelToZoom: true,
        pinchToClose: true, closeOnVerticalDrag: true,
        paddingFn: function () { return { top: 56, bottom: 120, left: 0, right: 0 }; }
      });
      pswp.on("uiRegister", function () {
        pswp.ui.registerElement({
          name: "caption", order: 9, isButton: false, appendTo: "wrapper",
          onInit: function (el, pswp) {
            el.className = "pswp-caption";
            pswp.on("change", function () {
              var item = pswp.currSlide.data.item;
              var mail = "mailto:" + EMAIL + "?subject=" +
                encodeURIComponent("Renseignement — " + item.quote) +
                "&body=" + encodeURIComponent("Bonjour,\n\nJe me renseigne sur cette toile :\n" +
                  location.origin + item.url);
              el.innerHTML = '<div class="pswp-caption-inner">' +
                '<p class="pswp-quote">« ' + esc(item.quote) + ' »' +
                (item.quoteAuthor ? ' <span>— ' + esc(item.quoteAuthor) + "</span>" : "") + "</p>" +
                '<p class="pswp-meta">' + esc(item.medium) + " · " + esc(item.dimensionsLabel) +
                (item.priceEur ? " · <strong>" + fmtPrice(item.priceEur) + "</strong>"
                               : ' · <span class="badge-sold">Vendue</span>') + "</p>" +
                (item.priceEur ? '<a class="pswp-cta" href="' + mail +
                  '">Se renseigner / réserver</a>' : "") + "</div>";
            });
          }
        });
        pswp.ui.registerElement({
          name: "share", order: 8, isButton: true, appendTo: "bar",
          html: "Partager",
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
        var item = items[pswp.currIndex];
        if (item) history.replaceState({ viewer: pswp.currIndex }, "", item.url + location.search);
      });
      pswp.on("close", function () {
        var item = items[pswp.currIndex];
        if (item && item.url !== startUrl) location.href = item.url + location.search;
        else history.replaceState(null, "", startUrl + location.search);
      });
      pswp.init();
    }).catch(function () { /* CDN injoignable : la page toile reste */ });
  });
})();
