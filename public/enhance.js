/* BriefReady enhancements: scroll progress, nav spy, magnetic buttons, parallax, count-up,
   live scope ledger, FAQ, command palette, page transitions, sidebar glider, ring + confetti, theme fade.
   Loaded with `defer` after gsap/ScrollTrigger/animations.js. Every feature fails safe. */
(function () {
  "use strict";

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduced = function () { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; };
  var fine = function () { return window.matchMedia("(pointer: fine)").matches; };
  var hasGsap = function () { return !!window.gsap; };
  var safe = function (fn) { try { fn(); } catch (e) { if (window.console) console.warn("[enhance]", e); } };

  function freeze(els) { els.forEach(function (e) { e.style.transition = "none"; }); }
  function thaw(els) { els.forEach(function (e) { e.style.transition = ""; e.style.willChange = ""; }); }

  /* ---------- 1. Scroll progress bar ---------- */
  function initProgress() {
    var bar = document.createElement("div");
    bar.id = "scrollProgress";
    bar.setAttribute("aria-hidden", "true");
    document.body.appendChild(bar);
    var ticking = false;
    function update() {
      var h = document.documentElement.scrollHeight - window.innerHeight;
      bar.style.transform = "scaleX(" + (h > 0 ? Math.min(1, window.scrollY / h) : 0) + ")";
      ticking = false;
    }
    window.addEventListener("scroll", function () { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
    window.addEventListener("resize", update);
    update();
  }

  /* ---------- 2. Active nav link while scrolling ---------- */
  function initNavSpy() {
    var links = $$("#publicLandingView .apple-glass-nav nav a[href^='#']");
    if (!links.length || !window.IntersectionObserver) return;
    var map = {};
    links.forEach(function (a) { var el = $(a.getAttribute("href")); if (el) map[el.id] = a; });
    var visible = {};
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { visible[e.target.id] = e.isIntersecting ? e.intersectionRatio : 0; });
      var best = null, bestVal = 0;
      Object.keys(visible).forEach(function (id) { if (visible[id] > bestVal) { bestVal = visible[id]; best = id; } });
      links.forEach(function (a) { a.classList.toggle("is-active", !!best && map[best] === a); });
    }, { rootMargin: "-30% 0px -40% 0px", threshold: [0, 0.1, 0.25, 0.5, 0.75, 1] });
    Object.keys(map).forEach(function (id) { io.observe($("#" + id)); });
  }

  /* ---------- 3. Magnetic hero buttons ---------- */
  function initMagnetic() {
    if (!hasGsap() || reduced() || !fine()) return;
    $$("#publicOverview [data-hero='actions'] button").forEach(function (btn) {
      var xTo = gsap.quickTo(btn, "x", { duration: 0.4, ease: "power3.out" });
      var yTo = gsap.quickTo(btn, "y", { duration: 0.4, ease: "power3.out" });
      btn.addEventListener("pointermove", function (e) {
        var r = btn.getBoundingClientRect();
        xTo((e.clientX - (r.left + r.width / 2)) * 0.22);
        yTo((e.clientY - (r.top + r.height / 2)) * 0.28);
      });
      btn.addEventListener("pointerleave", function () { xTo(0); yTo(0); });
    });
  }

  /* ---------- 4. Hero watermark parallax ---------- */
  function initParallax() {
    if (reduced()) return;
    var mark = $("#publicOverview .hero-watermark");
    if (!mark) return;
    var mx = 0, ticking = false;
    function apply() {
      var y = Math.min(window.scrollY, 900) * 0.14;
      mark.style.transform = "translate3d(" + mx.toFixed(1) + "px," + y.toFixed(1) + "px,0)";
      ticking = false;
    }
    window.addEventListener("scroll", function () { if (!ticking) { ticking = true; requestAnimationFrame(apply); } }, { passive: true });
    if (fine()) {
      window.addEventListener("pointermove", function (e) {
        mx = (e.clientX / window.innerWidth - 0.5) * -28;
        if (!ticking) { ticking = true; requestAnimationFrame(apply); }
      }, { passive: true });
    }
    mark.style.willChange = "transform";
  }

  /* ---------- 5. Count-up numbers ---------- */
  function initCountUp() {
    var nodes = $$("[data-count]");
    if (!nodes.length || !window.IntersectionObserver) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        io.unobserve(e.target);
        var el = e.target, to = parseInt(el.getAttribute("data-count"), 10) || 0;
        if (!hasGsap() || reduced() || to === 0) { el.textContent = String(to); return; }
        var o = { v: 0 };
        el.textContent = "0";
        gsap.to(o, { v: to, duration: 1.4, ease: "power2.out", onUpdate: function () { el.textContent = String(Math.round(o.v)); } });
      });
    }, { threshold: 0.6 });
    nodes.forEach(function (n) { io.observe(n); });
  }

  /* ---------- 6. FAQ accordion with smooth height ---------- */
  function initFaq() {
    $$(".faq-item").forEach(function (item) {
      var summary = $("summary", item), body = $(".faq-body", item);
      if (!summary || !body) return;
      summary.addEventListener("click", function (e) {
        e.preventDefault();
        if (!hasGsap() || reduced()) { item.open = !item.open; return; }
        if (item.dataset.busy) return;
        item.dataset.busy = "1";
        if (item.open) {
          gsap.to(body, { height: 0, duration: 0.35, ease: "power2.inOut", onComplete: function () { item.open = false; body.style.height = ""; delete item.dataset.busy; } });
        } else {
          item.open = true;
          gsap.fromTo(body, { height: 0 }, { height: "auto", duration: 0.4, ease: "power2.out", onComplete: function () { body.style.height = ""; delete item.dataset.busy; } });
        }
      });
    });
  }

  /* ---------- 7. Interactive Scope Ledger on the landing page ---------- */
  function initDemoLedger() {
    var rows = $$("[data-ledger-row]"), ring = $("#demoRing"), count = $("#demoCount"), msg = $("#demoMsg");
    if (!rows.length || !ring) return;
    var C = 263.9, current = 0;
    function render(animate) {
      var n = rows.filter(function (r) { return r.getAttribute("aria-pressed") === "true"; }).length;
      var off = C * (1 - n / rows.length);
      if (hasGsap() && animate && !reduced()) gsap.to(ring, { strokeDashoffset: off, duration: 0.6, ease: "power3.out" });
      else ring.style.strokeDashoffset = off;
      count.textContent = n + " of " + rows.length;
      msg.textContent = n === rows.length ? "Every line is settled. Ready to sign off." : (n ? "Good. " + (rows.length - n) + " to go." : "Tap a line to confirm it.");
      if (n === rows.length && n !== current && hasGsap() && !reduced()) gsap.fromTo(msg, { y: 6, opacity: 0 }, { y: 0, opacity: 1, duration: 0.4 });
      current = n;
    }
    rows.forEach(function (row) {
      row.addEventListener("click", function () {
        var on = row.getAttribute("aria-pressed") !== "true";
        row.setAttribute("aria-pressed", String(on));
        $("em", row).textContent = on ? "Confirmed" : "Unclear";
        render(true);
      });
    });
    render(false);
  }

  /* ---------- 8. Command palette (Ctrl/Cmd + K) ---------- */
  var cmd = { el: null, input: null, list: null, items: [], idx: 0 };
  function actionLabel(el) { return (el.getAttribute("aria-label") || el.textContent || "").replace(/\s+/g, " ").trim(); }

  function buildCommands() {
    var out = [];
    var workspace = $("#authenticatedWorkspaceView") && !$("#authenticatedWorkspaceView").classList.contains("hidden");
    function click(el) { return function () { el.click(); }; }
    if (workspace) {
      $$("#verticalNavList [data-action='nav']").forEach(function (b) { out.push({ group: "Go to", label: actionLabel(b), run: click(b) }); });
      $$("[data-action='brief-step']").forEach(function (b) {
        var l = actionLabel(b).replace(/^\d+\s*/, "");
        out.push({ group: "Brief steps", label: "Step " + b.getAttribute("data-step") + ": " + l, run: click(b) });
      });
      var cta = $("#sideCta .side-cta"); if (cta) out.push({ group: "Actions", label: actionLabel(cta).replace(/^[＋+]\s*/, ""), run: click(cta) });
      var prof = $("[data-action='open-profile-drawer']"); if (prof) out.push({ group: "Account", label: "Open profile", run: click(prof) });
      out.push({ group: "Appearance", label: "Light theme", run: click($("#topLightModeBtn")) });
      out.push({ group: "Appearance", label: "Dark theme", run: click($("#topDarkModeBtn")) });
      var so = $("[data-action='sign-out']"); if (so) out.push({ group: "Account", label: "Sign out", run: click(so) });
    } else {
      [["Overview", "#publicOverview"], ["Features", "#publicFeatures"], ["Try the scope ledger", "#publicDemo"], ["How it works", "#publicHowItWorks"], ["FAQ", "#publicFaq"]].forEach(function (p) {
        out.push({ group: "Jump to", label: p[0], run: function () { var t = $(p[1]); if (t) t.scrollIntoView({ behavior: reduced() ? "auto" : "smooth" }); } });
      });
      $$("#publicLandingView [data-action='open-login']").forEach(function (b) { if (b.closest(".apple-glass-nav")) out.push({ group: "Account", label: actionLabel(b), run: click(b) }); });
      $$("#publicOverview [data-hero='actions'] button").forEach(function (b) { out.push({ group: "Start", label: actionLabel(b).replace(/\s*→\s*$/, ""), run: click(b) }); });
      var tb = $("#publicThemeBtn"); if (tb) out.push({ group: "Appearance", label: "Toggle light / dark", run: click(tb) });
    }
    return out;
  }

  function renderList(q) {
    var query = (q || "").trim().toLowerCase();
    cmd.items = buildCommands().filter(function (c) { return !query || c.label.toLowerCase().indexOf(query) !== -1; });
    cmd.idx = 0;
    cmd.list.innerHTML = "";
    if (!cmd.items.length) { cmd.list.innerHTML = '<div class="cmdk-empty">Nothing matches that.</div>'; return; }
    var last = "";
    cmd.items.forEach(function (c, i) {
      if (c.group !== last) { var g = document.createElement("div"); g.className = "cmdk-group"; g.textContent = c.group; cmd.list.appendChild(g); last = c.group; }
      var b = document.createElement("button");
      b.type = "button"; b.className = "cmdk-item"; b.setAttribute("role", "option"); b.dataset.i = String(i);
      b.setAttribute("aria-selected", i === 0 ? "true" : "false");
      var span = document.createElement("span"); span.textContent = c.label; b.appendChild(span);
      b.addEventListener("click", function () { runItem(i); });
      b.addEventListener("pointermove", function () { select(i); });
      cmd.list.appendChild(b);
    });
  }
  function select(i) {
    cmd.idx = i;
    $$(".cmdk-item", cmd.list).forEach(function (b) { b.setAttribute("aria-selected", b.dataset.i === String(i) ? "true" : "false"); });
    var cur = $(".cmdk-item[aria-selected='true']", cmd.list); if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: "nearest" });
  }
  function runItem(i) { var c = cmd.items[i]; if (!c) return; closePalette(); setTimeout(function () { safe(c.run); }, 60); }
  function openPalette() {
    if (!cmd.el) buildPalette();
    cmd.el.classList.add("open");
    cmd.input.value = ""; renderList("");
    if (hasGsap() && !reduced()) gsap.fromTo($(".cmdk-panel", cmd.el), { y: 14, opacity: 0, scale: 0.98 }, { y: 0, opacity: 1, scale: 1, duration: 0.3, ease: "power3.out" });
    setTimeout(function () { cmd.input.focus(); }, 20);
  }
  function closePalette() { if (cmd.el) cmd.el.classList.remove("open"); }
  function buildPalette() {
    var el = document.createElement("div");
    el.id = "cmdk"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Quick search");
    el.innerHTML = '<div class="cmdk-panel"><input class="cmdk-input" type="text" placeholder="Search pages and actions…" aria-label="Search" autocomplete="off" spellcheck="false"><div class="cmdk-list" role="listbox"></div><div class="cmdk-foot"><span><kbd>↑</kbd> <kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span></div></div>';
    document.body.appendChild(el);
    cmd.el = el; cmd.input = $(".cmdk-input", el); cmd.list = $(".cmdk-list", el);
    el.addEventListener("mousedown", function (e) { if (e.target === el) closePalette(); });
    cmd.input.addEventListener("input", function () { renderList(cmd.input.value); });
    cmd.input.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown") { e.preventDefault(); if (cmd.items.length) select((cmd.idx + 1) % cmd.items.length); }
      else if (e.key === "ArrowUp") { e.preventDefault(); if (cmd.items.length) select((cmd.idx - 1 + cmd.items.length) % cmd.items.length); }
      else if (e.key === "Enter") { e.preventDefault(); runItem(cmd.idx); }
      else if (e.key === "Escape") { e.preventDefault(); closePalette(); }
    });
  }
  function initPalette() {
    document.addEventListener("keydown", function (e) {
      if ((e.ctrlKey || e.metaKey) && (e.key === "k" || e.key === "K")) {
        e.preventDefault();
        if (cmd.el && cmd.el.classList.contains("open")) closePalette(); else openPalette();
      } else if (e.key === "Escape" && cmd.el && cmd.el.classList.contains("open")) closePalette();
    });
    document.addEventListener("click", function (e) {
      var t = e.target.closest && e.target.closest("[data-action='open-palette']");
      if (t) openPalette();
    });
  }

  /* ---------- 9. Page transitions inside the workspace ---------- */
  function initPageTransitions() {
    if (!hasGsap() || !window.MutationObserver) return;
    var armedAt = 0;
    var TRIGGERS = "[data-action='nav'],[data-action='brief-step'],[data-action='view-fl'],[data-action='proj-tab'],[data-action='new-brief'],[data-action='pick-thread'],[data-action='start-chat']";
    document.addEventListener("click", function (e) {
      if (e.target.closest && e.target.closest(TRIGGERS)) armedAt = Date.now();
    }, true);
    ["briefWorkspaceContainer", "marketplaceContainer"].forEach(function (id) {
      var box = document.getElementById(id);
      if (!box) return;
      new MutationObserver(function () {
        if (!armedAt || Date.now() - armedAt > 900 || box.classList.contains("hidden")) return;
        armedAt = 0;
        var root = box.firstElementChild;
        var kids = root ? $$(":scope > *", root).slice(0, 14) : [];
        if (!kids.length) return;
        var dy = reduced() ? 0 : 18;
        freeze(kids);
        gsap.fromTo(kids, { opacity: 0, y: dy }, { opacity: 1, y: 0, duration: 0.55, ease: "power2.out", stagger: 0.06,
          onComplete: function () { gsap.set(kids, { clearProps: "opacity,transform" }); thaw(kids); } });
      }).observe(box, { childList: true });
    });
  }

  /* ---------- 10. Sidebar highlight glides between items (pure CSS transition, no JS tween) ---------- */
  function initSidebarGlider() {
    var nav = document.getElementById("verticalNavList");
    if (!nav || !window.MutationObserver) return;
    var last = null;
    new MutationObserver(function () {
      var g = $(".vertical-nav-glider", nav);
      if (!g) return;
      var m = /translateY\(([-\d.]+)px\)/.exec(g.getAttribute("style") || "");
      var target = m ? parseFloat(m[1]) : 0;
      if (last !== null && last !== target && !reduced()) {
        g.style.transition = "none";
        g.style.transform = "translateY(" + last + "px)";
        void g.offsetHeight;                       // commit the old position
        g.style.transition = "";                   // hand control back to the stylesheet's easing
        g.style.transform = "translateY(" + target + "px)";
      }
      last = target;
    }).observe(nav, { childList: true });
  }

  /* ---------- 11. Scope ring fills when it appears or changes ---------- */
  function initRing() {
    var box = document.getElementById("briefWorkspaceContainer");
    if (!box || !hasGsap() || !window.MutationObserver || reduced()) return;
    var lastFill = 0;
    new MutationObserver(function () {
      var c = $("circle[stroke='url(#ledgerGrad)']", box);
      if (!c) { lastFill = 0; return; }
      var arr = (c.getAttribute("stroke-dasharray") || "").split(/\s+/);
      var fill = parseFloat(arr[0]) || 0, total = arr[1] || "339.3";
      if (fill === lastFill) return;
      var from = lastFill; lastFill = fill;
      var o = { v: from };
      gsap.to(o, { v: fill, duration: 0.9, ease: "power3.out", onUpdate: function () { c.setAttribute("stroke-dasharray", o.v.toFixed(1) + " " + total); } });
    }).observe(box, { childList: true });
  }

  /* ---------- 12. Confetti when a requirement is settled ---------- */
  function burst(x, y) {
    if (!hasGsap() || reduced()) return;
    var colors = ["#26542B", "#4E9444", "#9BDB4D", "#B8EB54", "#F2F6F0"];
    for (var i = 0; i < 18; i++) {
      var b = document.createElement("span");
      b.className = "confetti-bit";
      b.style.left = x + "px"; b.style.top = y + "px";
      b.style.background = colors[i % colors.length];
      document.body.appendChild(b);
      gsap.to(b, {
        x: (Math.random() - 0.5) * 220, y: -40 - Math.random() * 130, rotation: Math.random() * 540 - 270, duration: 0.9 + Math.random() * 0.4,
        ease: "power2.out", onComplete: function (el) { return function () { el.remove(); }; }(b)
      });
      gsap.to(b, { opacity: 0, delay: 0.55, duration: 0.55 });
    }
  }
  function initConfetti() {
    document.addEventListener("click", function (e) {
      var btn = e.target.closest && e.target.closest("[data-action='save-q-answer']");
      if (!btn || /submit/i.test(btn.textContent)) return;
      var input = document.getElementById("qAns_" + btn.getAttribute("data-id"));
      if (!input || !input.value.trim()) return;
      var r = btn.getBoundingClientRect();
      burst(r.left + r.width / 2, r.top + r.height / 2);
    }, true);
  }

  /* ---------- 13. Instant light/dark switch with a circular reveal ---------- */
  function initThemeSwitch() {
    var html = document.documentElement, replaying = false;
    var SEL = "[data-action='toggle-theme'],[data-action='set-theme']";
    document.addEventListener("click", function (e) {
      var el = e.target.closest && e.target.closest(SEL);
      if (!el || replaying) return;
      if (el.getAttribute("data-action") === "set-theme" && el.getAttribute("data-theme-val") === html.getAttribute("data-theme")) return;
      var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      var end = function () { html.classList.remove("theme-switching"); };
      html.classList.add("theme-switching");                      // pauses every CSS transition, so the switch itself is instant
      if (reduced()) { setTimeout(end, 80); return; }
      if (document.startViewTransition) {
        e.preventDefault(); e.stopImmediatePropagation();
        var radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
        var vt = document.startViewTransition(function () { replaying = true; delete el.dataset.busyUntil; try { el.click(); } finally { replaying = false; } });
        vt.ready.then(function () {
          html.animate({ clipPath: ["circle(0px at " + x + "px " + y + "px)", "circle(" + radius + "px at " + x + "px " + y + "px)"] },
                       { duration: 300, easing: "cubic-bezier(.22,1,.36,1)", pseudoElement: "::view-transition-new(root)" });
        }).catch(function () {});
        vt.finished.then(end, end);
        return;
      }
      // Browsers without View Transitions: a quick wash from the old background colour
      var ov = document.createElement("div");
      ov.style.cssText = "position:fixed;inset:0;z-index:2147483000;pointer-events:none;opacity:1;transition:opacity .2s ease;background:" + getComputedStyle(document.body).backgroundColor;
      document.body.appendChild(ov);
      requestAnimationFrame(function () { requestAnimationFrame(function () { ov.style.opacity = "0"; setTimeout(function () { ov.remove(); end(); }, 230); }); });
    }, true);
  }

  /* ---------- 16. Headline rules, steps connector ---------- */
  function initHeadingRules() {
    var heads = $$("#publicFeatures h2, #publicHowItWorks h2, #publicDemo h2, #publicFaq h2");
    if (!heads.length || !window.IntersectionObserver) { heads.forEach(function (h) { h.classList.add("rule-in"); }); return; }
    var io = new IntersectionObserver(function (en) { en.forEach(function (x) { if (x.isIntersecting) { x.target.classList.add("rule-in"); io.unobserve(x.target); } }); }, { threshold: 0.8 });
    heads.forEach(function (h) { io.observe(h); });
  }
  function initStepsLine() {
    var grid = $("#publicHowItWorks .grid");
    if (!grid || !window.IntersectionObserver) return;
    grid.style.position = "relative";
    var line = document.createElement("div");
    line.className = "steps-line"; line.setAttribute("aria-hidden", "true");
    line.innerHTML = "<i></i><b></b><b></b><b></b>";
    grid.insertBefore(line, grid.firstChild);
    var io = new IntersectionObserver(function (en) { en.forEach(function (x) { if (x.isIntersecting) { grid.classList.add("steps-go"); io.disconnect(); } }); }, { threshold: 0.35 });
    io.observe(grid);
  }

  /* ---------- 17. Workspace render hooks: earnings, status pills, chat, bell ---------- */
  var pillArmedAt = 0, chatCounts = {};
  function earningsAnimate(box) {
    var h2 = $$("h2", box).filter(function (h) { return /^Monthly Revenue/.test(h.textContent); })[0];
    if (!h2 || !hasGsap()) return;
    var bars = $$(".grid-cols-12 > div > div.rounded-t-xl", box);
    if (bars.length && !reduced()) gsap.from(bars, { scaleY: 0, transformOrigin: "50% 100%", duration: 0.9, ease: "power3.out", stagger: 0.045, clearProps: "transform" });
    $$("div", box).filter(function (d) { return /text-\[26px\]/.test(d.className) && /^₹[\d,]+$/.test(d.textContent.trim()); }).forEach(function (d) {
      var to = parseInt(d.textContent.replace(/[^\d]/g, ""), 10) || 0, o = { v: 0 };
      if (reduced() || !to) return;
      d.textContent = "₹0";
      gsap.to(o, { v: to, duration: 1.1, ease: "power2.out", onUpdate: function () { d.textContent = "₹" + Math.round(o.v).toLocaleString("en-IN"); }, onComplete: function () { d.textContent = "₹" + to.toLocaleString("en-IN"); } });
    });
  }
  function pillsPop(box) {
    if (!pillArmedAt || Date.now() - pillArmedAt > 900 || !hasGsap() || reduced()) return;
    pillArmedAt = 0;
    var pills = $$("[class*='pill-Confirmed']", box).filter(function (p) { return p.offsetParent !== null; }).slice(0, 12);
    if (pills.length) gsap.fromTo(pills, { scale: 0.8 }, { scale: 1, duration: 0.55, ease: "back.out(3)", stagger: 0.04, clearProps: "transform" });
  }
  function chatSlide(box) {
    var form = $("#mktChatForm", box);
    if (!form || !hasGsap()) return;
    var list = form.previousElementSibling, head = form.parentElement && form.parentElement.firstElementChild;
    if (!list) return;
    var key = head ? head.textContent.replace(/\s+/g, " ").trim().slice(0, 50) : "t", n = list.children.length;
    if (chatCounts[key] !== undefined && n > chatCounts[key] && !reduced()) {
      gsap.from(list.lastElementChild, { y: 18, opacity: 0, duration: 0.5, ease: "power3.out", clearProps: "opacity,transform" });
      list.scrollTop = list.scrollHeight;
    }
    chatCounts[key] = n;
  }
  function initRenderHooks() {
    if (!window.MutationObserver) return;
    document.addEventListener("click", function (e) {
      var t = e.target.closest && e.target.closest("[data-action]");
      if (t && /confirm|status|settle|save-q|verify|mark|set-item|toggle-item/i.test(t.getAttribute("data-action"))) pillArmedAt = Date.now();
    }, true);
    ["briefWorkspaceContainer", "marketplaceContainer"].forEach(function (id) {
      var box = document.getElementById(id);
      if (!box) return;
      new MutationObserver(function () { safe(function () { earningsAnimate(box); pillsPop(box); chatSlide(box); }); }).observe(box, { childList: true });
    });
  }
  function initBell() {
    var badge = document.getElementById("mktNotifBadge"), btn = document.getElementById("mktNotifBtn"), ws = document.getElementById("authenticatedWorkspaceView");
    if (!badge || !btn || !hasGsap() || !window.MutationObserver) return;
    var svg = $("svg", btn), last = badge.textContent;
    function wiggle() {
      if (reduced() || !svg || badge.classList.contains("hidden")) return;
      gsap.fromTo(svg, { rotation: 0, transformOrigin: "50% 8%" }, { keyframes: { rotation: [0, 16, -14, 10, -7, 3, 0] }, duration: 0.9, ease: "power2.out" });
    }
    new MutationObserver(function () { if (badge.textContent !== last) { last = badge.textContent; wiggle(); } }).observe(badge, { childList: true, characterData: true, subtree: true });
    if (ws) new MutationObserver(function () { if (!ws.classList.contains("hidden")) setTimeout(wiggle, 1700); }).observe(ws, { attributes: true, attributeFilter: ["class"] });
  }

  /* ---------- 18. Button loading spinners ---------- */
  function initButtonLoading() {
    document.addEventListener("click", function (e) {
      var btn = e.target.closest && e.target.closest("#authSubmitBtn,[data-action='run-analyze'],[data-action='send-for-approval'],[data-action='retry-save']");
      if (!btn || btn.classList.contains("btn-loading")) return;
      btn.classList.add("btn-loading");
      var t0 = Date.now(), isAuth = btn.id === "authSubmitBtn", overlay = document.getElementById("loginOverlay"), err = document.getElementById("authErrorBox");
      (function poll() {
        var done = !btn.isConnected || Date.now() - t0 > (isAuth ? 4500 : 1500);
        if (!done && isAuth && Date.now() - t0 > 400) done = (overlay && overlay.classList.contains("hidden")) || (err && !err.classList.contains("hidden"));
        if (done) btn.classList.remove("btn-loading"); else setTimeout(poll, 120);
      })();
    }, true);
  }

  /* ---------- 19. Card spotlight ---------- */
  function initSpotlight() {
    if (!fine() || reduced()) return;
    var SEL = ".cardova-dark-card,.stat,.card-hover-lift", ticking = false, ev = null;
    document.addEventListener("pointermove", function (e) {
      ev = e;
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () {
        ticking = false;
        var t = ev.target.closest && ev.target.closest(SEL);
        if (!t) return;
        var r = t.getBoundingClientRect();
        t.style.setProperty("--mx", (ev.clientX - r.left) + "px");
        t.style.setProperty("--my", (ev.clientY - r.top) + "px");
      });
    }, { passive: true });
  }

  /* ---------- 14. Back-to-top button (landing page only) ---------- */
  function initToTop() {
    var btn = document.createElement("button");
    btn.id = "toTop"; btn.type = "button"; btn.setAttribute("aria-label", "Back to top");
    btn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    document.body.appendChild(btn);
    var landing = $("#publicLandingView"), ticking = false;
    function update() {
      var on = landing && !landing.classList.contains("hidden") && window.scrollY > 700;
      btn.classList.toggle("show", !!on); ticking = false;
    }
    window.addEventListener("scroll", function () { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
    btn.addEventListener("click", function () { window.scrollTo({ top: 0, behavior: reduced() ? "auto" : "smooth" }); });
    update();
  }

  /* ---------- 15. Tab title follows the current page ---------- */
  function initTitles() {
    var base = document.title, nav = document.getElementById("verticalNavList"), ws = document.getElementById("authenticatedWorkspaceView");
    if (!nav || !ws || !window.MutationObserver) return;
    function update() {
      var active = $(".active", nav);
      var label = active ? active.textContent.replace(/\s+/g, " ").trim() : "";
      document.title = (!ws.classList.contains("hidden") && label) ? label + " · BriefReady" : base;
    }
    new MutationObserver(update).observe(nav, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    new MutationObserver(update).observe(ws, { attributes: true, attributeFilter: ["class"] });
    update();
  }

  function init() {
    [initProgress, initNavSpy, initMagnetic, initParallax, initCountUp, initFaq, initDemoLedger,
     initPalette, initPageTransitions, initSidebarGlider, initRing, initConfetti, initThemeSwitch, initToTop, initTitles,
     initHeadingRules, initStepsLine, initRenderHooks, initBell, initButtonLoading, initSpotlight].forEach(safe);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
