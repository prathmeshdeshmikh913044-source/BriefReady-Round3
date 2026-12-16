/* BriefReady motion: one intro controller, hero word rotation, scroll reveals, workspace entrance.
   Loaded with `defer` after gsap.min.js and ScrollTrigger.min.js.
   Under reduced-motion the movement/blur is dropped but soft opacity fades still run. */
(function () {
  "use strict";

  var WORDS = ["trust.", "approve.", "understand.", "sign off."];
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduced = function () { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; };
  var hasGsap = function () { return !!window.gsap; };

  /* CSS transitions on an element fight GSAP (they re-ease every frame = laggy). Park them while tweening. */
  function freeze(els) { els.forEach(function (e) { if (e) { e.style.transition = "none"; e.style.willChange = "transform, opacity"; } }); }
  function thaw(els) { els.forEach(function (e) { if (e) { e.style.transition = ""; e.style.willChange = ""; } }); }

  var heroTargets = function () {
    return ["#publicLandingView .glass-nav-shell", "#publicOverview [data-hero='badge']", "#publicOverview h1",
            "#publicOverview [data-hero='description']", "#publicOverview [data-hero='actions']"]
      .map(function (s) { return $(s); }).filter(Boolean);
  };
  var underlinePath = function () { return $("#publicOverview .ink-underline"); };

  /* ---------- shared state between the intro and the workspace entrance ---------- */
  var introActive = true;
  var dataIsReady = false, dataWaiters = [];
  function markDataReady() { dataIsReady = true; dataWaiters.splice(0).forEach(function (f) { f(); }); }
  function whenDataReady(fn) { if (dataIsReady) fn(); else dataWaiters.push(fn); }
  var pendingEntrance = false;

  /* ---------- Workspace entrance: bar + logo glide in from the right, options appear as it settles ---------- */
  function playWorkspaceEntrance() {
    var view = $("#authenticatedWorkspaceView");
    if (!view || !hasGsap()) return;
    var bar = $(".apple-glass-nav", view);
    if (!bar) return;
    var logo = $("header > div > button", bar);
    var right = $("header > div > div", bar) || $(".apple-glass-nav > div > div:last-child", view);
    var options = right ? Array.prototype.slice.call(right.children) : [];
    var soft = reduced();
    var all = [bar, logo].concat(options);
    freeze(all);
    var tl = gsap.timeline({ onComplete: function () { gsap.set(all, { clearProps: "opacity,transform" }); thaw(all); } });
    if (soft) {
      tl.fromTo(bar, { opacity: 0 }, { opacity: 1, duration: 0.45 }, 0);
      return tl;
    }
    tl.fromTo(bar, { x: 240, opacity: 0 }, { x: 0, opacity: 1, duration: 0.9, ease: "power3.out" }, 0);
    if (logo) tl.fromTo(logo, { x: 130, opacity: 0 }, { x: 0, opacity: 1, duration: 1, ease: "power3.out" }, 0.05);
    if (options.length) {
      tl.fromTo(options, { x: 36, y: 6, opacity: 0 },
                { x: 0, y: 0, opacity: 1, duration: 0.55, ease: "power2.out", stagger: 0.09 }, 0.4);
    }
    return tl;
  }

  function watchWorkspace() {
    var view = $("#authenticatedWorkspaceView");
    if (!view || !window.MutationObserver) return;
    var wasHidden = view.classList.contains("hidden");
    new MutationObserver(function () {
      var hidden = view.classList.contains("hidden");
      if (wasHidden && !hidden) { if (introActive) pendingEntrance = true; else playWorkspaceEntrance(); }
      wasHidden = hidden;
    }).observe(view, { attributes: true, attributeFilter: ["class"] });
    if (!wasHidden && introActive) pendingEntrance = true;
  }

  /* ---------- Underline follows the current word's width and redraws on each change ---------- */
  function fitUnderline(index, animate) {
    var el = document.getElementById("heroFlipWord");
    if (!el || !hasGsap()) return;
    var accent = el.closest(".hero-accent");
    var svg = accent && $("svg", accent);
    var sizer = $$(".flip-sizer", el.parentNode)[index];
    var path = underlinePath();
    if (!svg || !sizer) return;
    gsap.to(svg, { width: sizer.offsetWidth, duration: animate ? 0.4 : 0, ease: "power2.out" });
    if (path && animate) {
      path.style.animation = "none";
      gsap.fromTo(path, { strokeDashoffset: 240 }, { strokeDashoffset: 0, duration: 0.7, ease: "power2.out", delay: 0.2 });
    }
  }

  /* ---------- Hero word rotation ---------- */
  var flipStarted = false;
  function initHeroFlip() {
    if (flipStarted) return;
    var el = document.getElementById("heroFlipWord");
    if (!el) return;
    flipStarted = true;
    el.textContent = WORDS[0];
    if (!hasGsap()) return;
    var path = underlinePath();
    if (path) { path.style.animation = "none"; gsap.set(path, { strokeDashoffset: 0 }); }
    var index = 0, busy = false, soft = reduced();
    fitUnderline(0, false);
    window.addEventListener("resize", function () { fitUnderline(index, false); });
    function next() {
      if (busy || document.hidden || el.offsetParent === null) return;
      busy = true;
      index = (index + 1) % WORDS.length;
      var tl = gsap.timeline({ onComplete: function () { busy = false; } });
      if (soft) {
        tl.to(el, { opacity: 0, duration: 0.18 })
          .add(function () { el.textContent = WORDS[index]; fitUnderline(index, true); })
          .to(el, { opacity: 1, duration: 0.35 });
      } else {
        tl.to(el, { yPercent: -90, opacity: 0, duration: 0.2, ease: "power2.in" })
          .add(function () { el.textContent = WORDS[index]; fitUnderline(index, true); })
          .fromTo(el, { yPercent: 105, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.4, ease: "power3.out" });
      }
    }
    setInterval(next, 2800);
  }

  /* ---------- Headline: split into words so they can rise one by one ---------- */
  function splitHeadline(h1) {
    var words = [];
    function splitText(node) {
      var parts = node.nodeValue.split(/(\s+)/), frag = document.createDocumentFragment();
      parts.forEach(function (p) {
        if (!p) return;
        if (/^\s+$/.test(p)) { frag.appendChild(document.createTextNode(p)); return; }
        var w = document.createElement("span"), i = document.createElement("span");
        w.className = "hw"; i.className = "hwi"; i.textContent = p; w.appendChild(i); frag.appendChild(w); words.push(i);
      });
      node.parentNode.replaceChild(frag, node);
    }
    (function walk(el) {
      Array.prototype.slice.call(el.childNodes).forEach(function (n) {
        if (n.nodeType === 3 && n.nodeValue.trim()) splitText(n);
        else if (n.nodeType === 1 && !n.classList.contains("hero-accent")) walk(n);
      });
    })(h1);
    return words;
  }

  /* ---------- Intro controller (splash -> landing / workspace) ---------- */
  var splashStarted = false;
  function initSplash() {
    if (splashStarted) return;
    splashStarted = true;
    var splash = $("#splashIntro");
    var targets = heroTargets();
    var h1 = $("#publicOverview h1");
    var path = underlinePath();
    var soft = reduced();
    var dy = soft ? 0 : 22;
    var words = [], accent = null;
    var finished = false, exiting = false, autoTimer = null, tl = null;

    function finish() {
      if (finished) return;
      finished = true;
      clearTimeout(autoTimer);
      introActive = false;
      if (splash) { splash.classList.add("splash-exit"); splash.style.display = "none"; }
      if (hasGsap()) {
        gsap.set(targets, { clearProps: "opacity,transform,visibility" });
        if (words.length) gsap.set(words, { clearProps: "opacity,transform" });
        if (accent) gsap.set(accent, { clearProps: "opacity,transform" });
      }
      thaw(targets);
      initHeroFlip();
    }

    if (!splash) { introActive = false; finish(); return; }
    if (!hasGsap()) {
      var simple = function () { if (exiting) return; exiting = true; splash.classList.add("splash-exit"); setTimeout(finish, 620); };
      splash.addEventListener("click", simple, { once: true });
      autoTimer = setTimeout(simple, 2200);
      return;
    }

    try { if (h1) { words = splitHeadline(h1); accent = $(".hero-accent", h1); } } catch (e) { words = []; }
    var useWords = words.length > 0;

    freeze([splash].concat(targets));
    var navShell = targets[0];
    var rest = targets.slice(1).filter(function (t) { return !(useWords && t === h1); });   // badge, description, buttons
    if (navShell) gsap.set(navShell, { y: dy ? -26 : 0 });
    gsap.set(rest, { opacity: 0, y: dy });
    if (useWords) {
      gsap.set(words, soft ? { opacity: 0 } : { yPercent: 118 });
      if (accent) gsap.set(accent, { opacity: 0, y: dy ? 14 : 0 });
    } else if (h1) { gsap.set(h1, { opacity: 0, y: dy }); }
    if (path) { path.style.animation = "none"; gsap.set(path, { strokeDashoffset: 240 }); }

    function runExit(fast) {
      exiting = true;
      var landingShown = !$("#publicLandingView").classList.contains("hidden");
      tl = gsap.timeline({ onComplete: finish });
      tl.to(splash, { opacity: 0, duration: 0.55, ease: "power2.inOut", onComplete: function () { splash.style.visibility = "hidden"; splash.style.pointerEvents = "none"; } }, 0);
      if (landingShown) {
        var badge = rest[0], desc = rest[1], actions = rest[2];
        if (navShell) tl.to(navShell, { y: 0, duration: 0.8, ease: "power3.out" }, 0.2);
        if (badge) tl.to(badge, { opacity: 1, y: 0, duration: 0.6, ease: "power3.out" }, 0.3);
        var headEnd = 0.45;
        if (useWords) {
          var each = 0.05;
          tl.to(words, soft ? { opacity: 1, duration: 0.5, stagger: 0.04 } : { yPercent: 0, duration: 0.85, ease: "power4.out", stagger: each }, 0.45);
          headEnd = 0.45 + each * words.length + 0.2;
          if (accent) tl.to(accent, { opacity: 1, y: 0, duration: 0.7, ease: "power3.out" }, 0.45 + each * (words.length - 0.5));
        } else if (h1) { tl.to(h1, { opacity: 1, y: 0, duration: 0.7, ease: "power3.out" }, 0.45); headEnd = 1.0; }
        if (desc) tl.to(desc, { opacity: 1, y: 0, duration: 0.6, ease: "power3.out" }, headEnd - 0.3);
        if (actions) tl.to(actions, { opacity: 1, y: 0, duration: 0.6, ease: "power3.out" }, headEnd - 0.15);
        if (path) tl.to(path, { strokeDashoffset: 0, duration: 0.8, ease: "power2.out" }, headEnd);
      } else if (pendingEntrance) {
        pendingEntrance = false;
        tl.add(function () { playWorkspaceEntrance(); }, 0.2);
      }
      if (fast) tl.timeScale(2.2);
    }

    function requestExit(fast) {
      if (exiting) { if (fast && tl) tl.timeScale(3); return; }
      clearTimeout(autoTimer);
      // never reveal the page before its data has rendered (avoids a landing flash for signed-in users)
      var capped = setTimeout(function () { if (!exiting) runExit(fast); }, 3500);
      whenDataReady(function () { clearTimeout(capped); if (!exiting) runExit(fast); });
    }

    splash.addEventListener("click", function () { requestExit(true); });
    autoTimer = setTimeout(function () { requestExit(false); }, 2200);
  }

  /* ---------- Scroll reveals below the hero ---------- */
  var revealsStarted = false;
  function buildReveals() {
    if (revealsStarted) return;
    revealsStarted = true;
    gsap.registerPlugin(ScrollTrigger);
    var dy = reduced() ? 0 : 40;
    $$("#publicLandingView section:not(#publicOverview)").forEach(function (section) {
      var head = $$(":scope > div:first-child > .mono, :scope > div:first-child > h2, :scope > .text-center > *", section);
      var cards = $$(".cardova-dark-card, .rounded-2xl.border, [data-reveal]", section);
      var done = function (els) { return function () { gsap.set(els, { clearProps: "opacity,transform" }); thaw(els); }; };
      if (head.length) {
        freeze(head);
        gsap.from(head, { opacity: 0, y: dy * 0.5, duration: 0.8, ease: "power2.out", stagger: 0.1, onComplete: done(head),
          scrollTrigger: { trigger: section, start: "top 85%", once: true } });
      }
      if (cards.length) {
        freeze(cards);
        gsap.from(cards, { opacity: 0, y: dy, duration: 0.9, ease: "power3.out", stagger: 0.15, onComplete: done(cards),
          scrollTrigger: { trigger: cards[0], start: "top 90%", once: true } });
      }
    });
    ScrollTrigger.refresh();
  }
  function initScrollReveals() {
    if (revealsStarted || !hasGsap() || !window.ScrollTrigger) return;
    var landing = $("#publicLandingView");
    if (!landing || !landing.classList.contains("hidden")) { buildReveals(); return; }
    // signed-in session: build once the landing page is actually on screen (e.g. after sign out)
    var mo = new MutationObserver(function () {
      if (!landing.classList.contains("hidden")) { mo.disconnect(); setTimeout(buildReveals, 60); }
    });
    mo.observe(landing, { attributes: true, attributeFilter: ["class"] });
  }

  window.BriefReadyMotion = {
    initSplash: initSplash, initHeroFlip: initHeroFlip, initScrollReveals: initScrollReveals,
    dataReady: markDataReady, playWorkspaceEntrance: playWorkspaceEntrance
  };
  document.addEventListener("DOMContentLoaded", watchWorkspace);
  // safety net: if the page script never reports data (error), do not hold the intro forever
  setTimeout(markDataReady, 6000);
})();
