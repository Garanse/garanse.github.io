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
  window.addEventListener("scroll", function () {
    var y = window.scrollY;
    var toolbar = document.querySelector(".toolbar");
    var header = document.querySelector(".site-header");
    var before = (header ? header.offsetHeight : 0) + (toolbar ? toolbar.offsetHeight : 0);
    if (y > 64 && !document.body.classList.contains("scrolled")) {
      document.body.classList.add("scrolled"); if (toolbar) toolbar.classList.add("compact");
    } else if (y < 24 && document.body.classList.contains("scrolled")) {
      document.body.classList.remove("scrolled"); if (toolbar) toolbar.classList.remove("compact");
    } else return;
    [header, toolbar].forEach(function (el) { if (el) el.style.transition = "none"; });
    var after = (header ? header.offsetHeight : 0) + (toolbar ? toolbar.offsetHeight : 0);
    [header, toolbar].forEach(function (el) { if (el) el.style.transition = ""; });
    window.scrollBy(0, after - before);
  }, { passive: true });
})();
(function () {
  var cur = document.querySelector('.site-nav a[aria-current="page"]');
  var t = document.querySelector(".nav-toggle");
  if (cur && t) t.dataset.page = cur.textContent.trim();
})();
