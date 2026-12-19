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
      var open = nav.classList.toggle("open");
      navToggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }
  reflect();
})();
(function () {
  var ticking = false;
  function update() {
    ticking = false;
    if (window.innerWidth > 899) return;
    var y = Math.max(0, window.scrollY);
    var p = Math.min(y / 140, 1);
    var nav = document.getElementById("site-nav");
    var header = document.querySelector(".site-header");
    if (nav && header && nav.parentElement === header && window.innerWidth <= 899) {
      header.after(nav);
    }
    var toolbar = document.querySelector(".toolbar");
    if (nav) { nav.style.maxHeight = ""; nav.style.opacity = ""; }
    document.body.classList.toggle("scrolled", p > 0.85);
    if (toolbar) {
      toolbar.classList.toggle("compact", p > 0.85);
      toolbar.style.maxHeight = (150 - p * 74) + "px";
    }
  }
  window.addEventListener("scroll", function () {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }, { passive: true });
  update();
})();
