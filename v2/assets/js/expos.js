(function () {
  var scrubber = document.getElementById("date-scrubber");
  if (!scrubber) return;
  var sections = Array.prototype.slice.call(document.querySelectorAll(".expo-year[id]"));
  if (!sections.length) return;
  sections.forEach(function (sec) {
    var b = document.createElement("button");
    b.type = "button"; b.textContent = sec.id; b.dataset.year = sec.id;
    b.addEventListener("click", function () { go(sec); });
    scrubber.appendChild(b);
  });
  function go(sec) {
    var d = sec.closest("details");
    if (d) d.open = true;
    sec.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  var dragging = false;
  function fromEvent(e) {
    var r = scrubber.getBoundingClientRect();
    var y = (e.touches ? e.touches[0].clientY : e.clientY);
    var p = Math.min(1, Math.max(0, (y - r.top) / r.height));
    var idx = Math.min(sections.length - 1, Math.floor(p * sections.length));
    go(sections[idx]);
  }
  scrubber.addEventListener("pointerdown", function (e) { dragging = true; scrubber.setPointerCapture(e.pointerId); fromEvent(e); });
  scrubber.addEventListener("pointermove", function (e) { if (dragging) fromEvent(e); });
  scrubber.addEventListener("pointerup", function () { dragging = false; });
  var observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      if (en.isIntersecting) {
        scrubber.querySelectorAll("button").forEach(function (b) {
          b.classList.toggle("active", b.dataset.year === en.target.id);
        });
      }
    });
  }, { rootMargin: "-40% 0px -55% 0px" });
  sections.forEach(function (sec) { observer.observe(sec); });
})();
