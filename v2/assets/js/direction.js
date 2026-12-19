/* Sélecteur de direction visuelle — phase de relecture sous /v2.
   ?direction=N + localStorage. À retirer au cutover avec
   _includes/direction-selector.html et le script inline de head.html. */
(function () {
  "use strict";
  var valid = ["1", "9", "11", "12", "14"];
  var toggle = document.querySelector(".direction-toggle");
  var list = document.getElementById("direction-list");
  var current = document.querySelector(".direction-current");
  if (!toggle || !list) return;

  function reflect() {
    var d = document.documentElement.dataset.direction;
    if (current) current.textContent = d;
    list.querySelectorAll("[data-set-direction]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.dataset.setDirection === d ? "true" : "false");
    });
  }
  function setDirection(d) {
    if (!valid.includes(d)) return;
    document.documentElement.dataset.direction = d;
    try { localStorage.setItem("garanse-direction", d); } catch (e) { /* privé */ }
    var url = new URL(location.href);
    url.searchParams.set("direction", d);
    history.replaceState(null, "", url);
    reflect();
  }

  toggle.addEventListener("click", function () {
    var open = list.hidden;
    list.hidden = !open;
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
  });
  list.addEventListener("click", function (event) {
    var btn = event.target.closest("[data-set-direction]");
    if (!btn) return;
    setDirection(btn.dataset.setDirection);
    list.hidden = true;
    toggle.setAttribute("aria-expanded", "false");
  });
  document.addEventListener("click", function (event) {
    if (!event.target.closest(".direction-selector")) {
      list.hidden = true;
      toggle.setAttribute("aria-expanded", "false");
    }
  });

  // Menu mobile
  var navToggle = document.querySelector(".nav-toggle");
  var nav = document.getElementById("site-nav");
  if (navToggle && nav) {
    navToggle.addEventListener("click", function () {
      var spacer = document.getElementById("nav-spacer");
      if (!spacer) {
        spacer = document.createElement("div");
        spacer.id = "nav-spacer";
        nav.after(spacer);
      }
      if (!nav.classList.contains("open")) spacer.style.height = nav.offsetHeight + "px";
      else spacer.style.height = "0";
      var open = nav.classList.toggle("open");
      navToggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }
  reflect();
})();
(function () {
  var toolbar = document.querySelector(".toolbar");
  if (!toolbar) return;
  window.addEventListener("scroll", function () {
    if (window.innerWidth > 899) { toolbar.classList.remove("compact"); return; }
    var input = document.getElementById("search-input");
    var stuck = toolbar.getBoundingClientRect().top <= 57;
    if (stuck && !toolbar.classList.contains("compact")) {
      var before = toolbar.offsetHeight;
      toolbar.classList.add("compact");
      toolbar.style.marginBottom = (before - toolbar.offsetHeight + 19) + "px";
      if (input) input.placeholder = "Rechercher";
    } else if (!stuck && toolbar.classList.contains("compact")) {
      toolbar.classList.remove("compact");
      toolbar.style.marginBottom = "";
      if (input) input.placeholder = "Citation, auteur, couleur…";
    }
  }, { passive: true });
})();

(function () {
  var sel = document.getElementById("sort-select");
  if (!sel) return;
  var labels = {};
  Array.prototype.forEach.call(sel.options, function (o) { labels[o.value] = o.textContent; });
  function paint() {
    var compact = document.querySelector(".toolbar.compact");
    Array.prototype.forEach.call(sel.options, function (o) {
      o.textContent = (compact && o.selected) ? "Trier" : labels[o.value];
    });
  }
  sel.addEventListener("change", paint);
  sel.addEventListener("focus", function () {
    Array.prototype.forEach.call(sel.options, function (o) { o.textContent = labels[o.value]; });
  });
  sel.addEventListener("blur", paint);
  new MutationObserver(paint).observe(document.querySelector(".toolbar"), { attributes: true, attributeFilter: ["class"] });
  paint();
})();
