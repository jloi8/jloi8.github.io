(function () {
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  document.querySelectorAll(".can-open").forEach(function (tile) {
    var btn = tile.querySelector(".tile-hit");
    var detail = tile.querySelector(".detail");
    if (detail) detail.setAttribute("aria-hidden", "true");

    tile.addEventListener("click", function (event) {
      if (event.target.closest("a")) return;
      var open = !tile.classList.contains("is-open");
      tile.classList.toggle("is-open", open);
      if (btn) btn.setAttribute("aria-expanded", open ? "true" : "false");
      if (detail) detail.setAttribute("aria-hidden", open ? "false" : "true");
      if (open && !reduce) {
        burst(tile, event.clientX, event.clientY);
        tile.classList.remove("just-opened");
        void tile.offsetWidth;
        tile.classList.add("just-opened");
      }
    });
  });

  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape") return;
    var tile = document.activeElement && document.activeElement.closest(".tile.is-open");
    if (!tile) return;
    var btn = tile.querySelector(".tile-hit");
    var detail = tile.querySelector(".detail");
    tile.classList.remove("is-open");
    if (btn) {
      btn.setAttribute("aria-expanded", "false");
      btn.focus();
    }
    if (detail) detail.setAttribute("aria-hidden", "true");
  });

  document.querySelectorAll(".sticker").forEach(makeDraggable);

  var letters = document.querySelector(".letters");
  if (letters && !reduce) {
    letters.addEventListener("click", function () {
      letters.classList.remove("wiggle");
      void letters.offsetWidth;
      letters.classList.add("wiggle");
    });
  }

  if (fine && !reduce) {
    document.querySelectorAll(".tile").forEach(function (tile) {
      tile.addEventListener("pointermove", function (event) {
        var rect = tile.getBoundingClientRect();
        var px = (event.clientX - rect.left) / rect.width - 0.5;
        var py = (event.clientY - rect.top) / rect.height - 0.5;
        tile.style.setProperty("--ry", (px * 5).toFixed(2) + "deg");
        tile.style.setProperty("--rx", (py * -4).toFixed(2) + "deg");
      });
      tile.addEventListener("pointerleave", function () {
        tile.style.setProperty("--ry", "0deg");
        tile.style.setProperty("--rx", "0deg");
      });
    });

    document.querySelectorAll("[data-magnet]").forEach(function (el) {
      el.addEventListener("pointermove", function (event) {
        var rect = el.getBoundingClientRect();
        var x = event.clientX - (rect.left + rect.width / 2);
        var y = event.clientY - (rect.top + rect.height / 2);
        el.style.setProperty("--mx", clamp(x * 0.22, -8, 8).toFixed(1) + "px");
        el.style.setProperty("--my", clamp(y * 0.28, -8, 8).toFixed(1) + "px");
      });
      el.addEventListener("pointerleave", function () {
        el.style.setProperty("--mx", "0px");
        el.style.setProperty("--my", "0px");
      });
    });

    var cursor = document.querySelector(".cursor");
    if (cursor) {
      var x = window.innerWidth / 2;
      var y = window.innerHeight / 2;
      var cx = x;
      var cy = y;
      window.addEventListener("pointermove", function (event) {
        x = event.clientX;
        y = event.clientY;
        cursor.classList.add("on");
        var hot = event.target.closest && event.target.closest(".tile, a, button, .sticker, .letters");
        document.body.classList.toggle("hot", Boolean(hot));
      });
      document.documentElement.addEventListener("pointerleave", function () {
        cursor.classList.remove("on");
      });
      (function loop() {
        cx += (x - cx) * 0.2;
        cy += (y - cy) * 0.2;
        cursor.style.transform = "translate3d(" + cx + "px," + cy + "px,0)";
        requestAnimationFrame(loop);
      })();
    }
  }

  function burst(tile, clientX, clientY) {
    var rect = tile.getBoundingClientRect();
    var originX = clientX || rect.left + rect.width / 2;
    var originY = clientY || rect.top + rect.height / 2;
    var colours = ["#f2d15a", "#e6a017", "#ee5c3c", "#f3ecdf", "#14685c", "#9d3454"];
    for (var i = 0; i < 9; i++) {
      var bit = document.createElement("span");
      bit.className = "bit" + (i % 2 ? " round" : "");
      var angle = (Math.PI * 2 * i) / 9 + Math.random() * 0.4;
      var dist = 36 + Math.random() * 48;
      bit.style.left = originX - rect.left + "px";
      bit.style.top = originY - rect.top + "px";
      bit.style.background = colours[i % colours.length];
      bit.style.setProperty("--bx", Math.cos(angle) * dist + "px");
      bit.style.setProperty("--by", Math.sin(angle) * dist + "px");
      bit.style.setProperty("--br", (Math.random() * 180 - 90) + "deg");
      tile.appendChild(bit);
      bit.addEventListener("animationend", function () {
        this.remove();
      });
    }
  }

  function makeDraggable(el) {
    var dx = 0;
    var dy = 0;
    var sx = 0;
    var sy = 0;
    var dragging = false;

    el.addEventListener("pointerdown", function (event) {
      dragging = true;
      sx = event.clientX;
      sy = event.clientY;
      el.classList.add("is-dragging");
      el.setPointerCapture(event.pointerId);
    });

    el.addEventListener("pointermove", function (event) {
      if (!dragging) return;
      dx += event.clientX - sx;
      dy += event.clientY - sy;
      sx = event.clientX;
      sy = event.clientY;
      el.style.setProperty("--dx", dx + "px");
      el.style.setProperty("--dy", dy + "px");
    });

    function end() {
      dragging = false;
      el.classList.remove("is-dragging");
    }

    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }
})();
