// Ochtendroutine: Lyam's morning screen and Lyam's own home.
// - The cards: one big picture card at a time over the home; OK ticks the task off and shows the next one.
//   On the sport card, OK opens that day's video in YouTube and ticks it off.
// - It starts by itself at the start time on the chosen days (07:30, Monday to Friday): it picks Lyam at the
//   top (once that morning) and opens the cards. Back closes them for today; the big button starts them again.
// - Lyam's home (while he is the person selected): a morning space picture, a big Start button in the middle,
//   only YouTube in the row and no Keep watching. Everyone else has the normal home.
// - The tasks, the times, the days and the sport videos come from lyam/ochtend.json in the justvi1982/couch-tv
//   repository (edit it on github.com, the TV reads it at start and every 5 minutes). Without it, or offline,
//   the TV uses the last one it read, or DEFAULTS below.
// Plain ES5: old TV WebViews run it too.
(function () {
  "use strict";

  var PERSON = "lyam";   // the person's name (or id) in Couch TV's People, any case
  var CONFIG_URL = "https://raw.githubusercontent.com/justvi1982/couch-tv/main/lyam/ochtend.json";
  // Lyam's home: only these apps in his row (package names on the TV)
  var LYAM_APPS = ["com.google.android.youtube.tv", "com.google.android.youtube.tvkids"];
  var DEFAULTS = {
    start: "07:30", einde: "10:00", dagen: ["ma", "di", "wo", "do", "vr"],
    taken: [
      { plaatje: "☀️", taak: "Opstaan" },
      { plaatje: "🚽", taak: "Naar de wc" },
      { plaatje: "👕", taak: "Aankleden" },
      { plaatje: "🤸", taak: "7 minuten sporten", video: "" },
      { plaatje: "🥣", taak: "Ontbijten" },
      { plaatje: "🪥", taak: "Tanden poetsen" },
      { plaatje: "💇", taak: "Haren kammen" },
      { plaatje: "🎒", taak: "Tas pakken" },
      { plaatje: "👟", taak: "Schoenen aan" },
      { plaatje: "🧥", taak: "Jas aan" }
    ]
  };

  var DAYNAMES = { zo: 0, ma: 1, di: 2, wo: 3, do: 4, vr: 5, za: 6 };
  var COLORS = ["#ff6b4a", "#ffc233", "#3ccf7a", "#4da3ff", "#b58cff", "#ff7ab8", "#2ec4c4", "#ff9f43"];
  var NEXT = { 13: 1, 23: 1, 66: 1, 32: 1, 39: 1, 40: 1, 34: 1, 176: 1, 179: 1, 415: 1 };
  var PREV = { 37: 1, 38: 1, 33: 1, 177: 1, 412: 1 };
  var OK = { 13: 1, 23: 1, 66: 1, 32: 1 };
  var CLOSE = { 8: 1, 27: 1, 10009: 1, 461: 1 };
  var KEY = "ochtend.state", CFG_KEY = "ochtend.config";

  var TASKS = [], FROM = 450, UNTIL = 600, DAYS = [1, 2, 3, 4, 5];
  var n = 0, i = 0, isOpen = false, root = null, last = 0, lastWho = null, doneTimer = null, backWrapped = false;
  var bg = null, btnFocus = true;

  function pad(x) { return (x < 10 ? "0" : "") + x; }
  function today() { var d = new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function minutes(t, dflt) {
    var m = /^(\d{1,2})[:.](\d{2})$/.exec(String(t || "").replace(/\s/g, ""));
    if (!m) return dflt;
    var v = (+m[1]) * 60 + (+m[2]);
    return v >= 0 && v <= 24 * 60 ? v : dflt;
  }
  // Any YouTube link (youtu.be/..., youtube.com/watch?v=..., /shorts/..., with ?si= or not) becomes the one form
  // the YouTube TV app opens: https://www.youtube.com/watch?v=<id> (bridge/DEEPLINKS.md)
  function goodUrl(u) {
    if (typeof u !== "string") return "";
    u = u.replace(/^\s+|\s+$/g, "");
    var m = /^https?:\/\/(?:www\.|m\.)?youtu\.be\/([A-Za-z0-9_-]{6,20})/.exec(u) ||
      /^https?:\/\/(?:www\.|m\.|music\.)?youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|live\/|embed\/)([A-Za-z0-9_-]{6,20})/.exec(u);
    return m ? "https://www.youtube.com/watch?v=" + m[1] : "";
  }

  // ---- settings from lyam/ochtend.json (or the last copy, or DEFAULTS) ----
  function applyConfig(c) {
    if (!c || !Array.isArray(c.taken)) return false;
    var list = [];
    c.taken.forEach(function (t) {
      if (!t || typeof t.taak !== "string" || !t.taak.replace(/\s/g, "")) return;
      var video = null;
      if (typeof t.video === "string") video = goodUrl(t.video) ? { all: goodUrl(t.video) } : { none: true };
      else if (t.video && typeof t.video === "object") {
        video = {};
        for (var k in t.video) if (t.video.hasOwnProperty(k) && DAYNAMES.hasOwnProperty(k) && goodUrl(t.video[k])) video[DAYNAMES[k]] = goodUrl(t.video[k]);
      }
      list.push([String(t.plaatje || "⭐").slice(0, 8), t.taak.slice(0, 60), video]);
    });
    if (!list.length) return false;
    TASKS = list;
    n = TASKS.length;
    FROM = minutes(c.start, 450);
    UNTIL = minutes(c.einde, 600);
    if (Array.isArray(c.dagen)) {
      var d = c.dagen.map(function (x) { return DAYNAMES[String(x).toLowerCase().slice(0, 2)]; }).filter(function (x) { return x != null; });
      DAYS = d;
    }
    if (i > n) i = n;
    return true;
  }
  function videoFor(t) {
    var v = t[2];
    if (!v) return "";
    return v.all || v[new Date().getDay()] || "";
  }
  function fetchConfig() {
    try {
      var x = new XMLHttpRequest();
      x.open("GET", CONFIG_URL + "?t=" + new Date().getTime(), true);
      x.timeout = 15000;
      x.onload = function () {
        if (x.status !== 200) return;
        var c = null;
        try { c = JSON.parse(x.responseText); } catch (e) { return; }
        if (applyConfig(c)) {
          try { localStorage.setItem(CFG_KEY, x.responseText); } catch (e) {}
          if (isOpen) render(false);
          if (bg) lyamBackground(isHim(who()));
        }
      };
      x.send();
    } catch (e) {}
  }
  function loadConfig() {
    var c = null;
    try { c = JSON.parse(localStorage.getItem(CFG_KEY)); } catch (e) {}
    if (!applyConfig(c)) applyConfig(DEFAULTS);
  }

  // ---- today's progress ----
  function load() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
    if (!s || s.date !== today()) s = { date: today(), i: 0, closed: false, auto: false };
    s.i = Math.max(0, Math.min(n, s.i | 0));
    return s;
  }
  function save(patch) {
    var s = load(), k;
    for (k in patch) if (patch.hasOwnProperty(k)) s[k] = patch[k];
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
  }
  function morning() {
    var d = new Date(), m = d.getHours() * 60 + d.getMinutes();
    return DAYS.indexOf(d.getDay()) >= 0 && m >= FROM && m < UNTIL;
  }
  function who() {
    var p = null;
    try { p = window.CouchWho ? window.CouchWho() : null; } catch (e) {}
    if (p) return String(p.name || "").toLowerCase() + "|" + String(p.id || "").toLowerCase();
    try { return "|" + String(localStorage.getItem("tvhome.who") || "").toLowerCase(); } catch (e) { return ""; }
  }
  function isHim(w) { var a = w.split("|"); return a[0] === PERSON || a[1] === PERSON; }

  var CSS =
    "#ochtend{position:fixed;left:0;top:0;right:0;bottom:0;z-index:2147483000;background:#ff6b4a;color:#1b1530;" +
    "font-family:'Google Sans',Roboto,'Segoe UI',sans-serif;-webkit-transition:background .5s;transition:background .5s;" +
    "display:-webkit-flex;display:flex;-webkit-flex-direction:column;flex-direction:column;padding:3vh 5vw;box-sizing:border-box}" +
    "#ochtend .o-top{display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center}" +
    "#ochtend .o-stones{-webkit-flex:1;flex:1;text-align:center}" +
    "#ochtend .o-stone{display:inline-block;position:relative;width:5.5vmin;height:5.5vmin;line-height:5.5vmin;margin:0 .6vmin;border-radius:50%;" +
    "background:rgba(255,255,255,.35);font-size:3vmin;text-align:center;vertical-align:middle;-webkit-transition:-webkit-transform .3s;transition:transform .3s}" +
    "#ochtend .o-stone.done{background:#fff}#ochtend .o-stone.done span{opacity:.25}" +
    "#ochtend .o-stone.done:after{content:'\\2713';position:absolute;left:0;right:0;top:0;color:#1f9d55;font-weight:700}" +
    "#ochtend .o-stone.now{background:#fff;-webkit-transform:scale(1.3);transform:scale(1.3);box-shadow:0 0 0 .5vmin #1b1530}" +
    "#ochtend .o-clock{font-weight:700;font-size:4.2vmin;background:rgba(255,255,255,.35);padding:.4vmin 2.2vmin;border-radius:99px}" +
    "#ochtend .o-stage{-webkit-flex:1;flex:1;display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;-webkit-justify-content:center;justify-content:center}" +
    "#ochtend .o-card{background:#fff;border-radius:5vmin;width:100%;max-width:150vmin;padding:5vmin 6vmin;display:-webkit-flex;display:flex;" +
    "-webkit-align-items:center;align-items:center;box-shadow:0 1.2vmin 0 rgba(27,21,48,.18);box-sizing:border-box}" +
    "#ochtend .o-disc{-webkit-flex:none;flex:none;width:34vmin;height:34vmin;line-height:34vmin;border-radius:50%;text-align:center;font-size:20vmin;margin-right:6vmin}" +
    "#ochtend .o-txt{-webkit-flex:1;flex:1;min-width:0}" +
    "#ochtend .o-step{font-weight:500;color:#5a5470;font-size:3.6vmin;margin:0 0 1vmin}" +
    "#ochtend .o-name{font-weight:700;font-size:10vmin;line-height:1.02;letter-spacing:-.02em;margin:0;word-wrap:break-word}" +
    "#ochtend .o-card.done{-webkit-flex-direction:column;flex-direction:column;text-align:center}#ochtend .o-card.done .o-disc{margin:0 0 3vmin}" +
    "#ochtend .o-pop{-webkit-animation:opop .45s cubic-bezier(.2,1.4,.4,1);animation:opop .45s cubic-bezier(.2,1.4,.4,1)}" +
    "@-webkit-keyframes opop{from{-webkit-transform:scale(.85) translateY(3vh);opacity:0}to{-webkit-transform:none;opacity:1}}" +
    "@keyframes opop{from{transform:scale(.85) translateY(3vh);opacity:0}to{transform:none;opacity:1}}" +
    "#ochtend .o-foot{display:-webkit-flex;display:flex;-webkit-justify-content:space-between;justify-content:space-between;-webkit-align-items:center;align-items:center}" +
    "#ochtend .o-next{background:rgba(255,255,255,.45);border-radius:99px;padding:1.4vmin 3vmin;font-size:4vmin;font-weight:500}" +
    "#ochtend .o-next b{font-weight:700}#ochtend .o-hint{font-size:3vmin;font-weight:500;opacity:.8}" +
    "#ochtend .o-confetti{position:absolute;left:0;top:0;right:0;bottom:0;pointer-events:none;overflow:hidden}" +
    "#ochtend .o-confetti i{position:absolute;top:-4vh;width:1.4vmin;height:2.2vmin;border-radius:.4vmin;-webkit-animation:ofall linear forwards;animation:ofall linear forwards}" +
    "@-webkit-keyframes ofall{to{-webkit-transform:translateY(110vh) rotate(720deg)}}@keyframes ofall{to{transform:translateY(110vh) rotate(720deg)}}";

  // Lyam's home: no Keep watching; the big Start button; while it has the remote, the row's own focus glow is off
  var HOME_CSS =
    "html.lyam-home #shelf-section{display:none!important}" +
    "#lyam-bg{position:fixed;left:0;top:0;right:0;bottom:0;background:#7fc4f5 url(own/lyam-morning.jpg) center/cover no-repeat}" +
    "#lyam-bg .l-clock{position:absolute;left:0;right:0;top:15vh;text-align:center;color:#fff;font-weight:700;font-size:20vh;line-height:1;" +
    "letter-spacing:-.02em;text-shadow:0 .5vh 1.8vh rgba(30,60,120,.45);font-family:'Google Sans',Roboto,sans-serif}" +
    "#lyam-bg .l-start{position:absolute;left:50%;top:50vh;-webkit-transform:translate(-50%,-50%);transform:translate(-50%,-50%);" +
    "white-space:nowrap;padding:3.2vh 6vh;border-radius:99px;font-family:'Google Sans',Roboto,sans-serif;font-weight:700;font-size:6vh;" +
    "color:#1b1530;background:linear-gradient(180deg,#ffe066,#ffb52e);box-shadow:0 1vh 0 rgba(150,70,0,.35),0 2vh 5vh rgba(0,0,0,.25);" +
    "-webkit-transition:-webkit-transform .2s,box-shadow .2s;transition:transform .2s,box-shadow .2s}" +
    "#lyam-bg .l-start.on{-webkit-transform:translate(-50%,-50%) scale(1.08);transform:translate(-50%,-50%) scale(1.08);" +
    "box-shadow:0 0 0 .8vh #fff,0 1vh 0 rgba(150,70,0,.35),0 2vh 6vh rgba(0,0,0,.35)}" +
    "#lyam-bg .l-sub{position:absolute;left:0;right:0;top:61vh;text-align:center;color:#fff;font-family:'Google Sans',Roboto,sans-serif;" +
    "font-weight:500;font-size:3vh;text-shadow:0 .3vh 1vh rgba(30,60,120,.5)}" +
    "html.lyam-btn .tile.focus .face,html.lyam-btn #grid .focus,html.lyam-btn .dock .focus{box-shadow:none!important;-webkit-transform:none!important;transform:none!important;outline:none!important}" +
    "html.lyam-btn .tile.focus .face::after{opacity:0!important}";

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.appendChild(document.createTextNode(text));
    return e;
  }
  function style(text) {
    var st = document.createElement("style");
    st.appendChild(document.createTextNode(text));
    document.head.appendChild(st);
  }
  function build() {
    style(CSS);
    root = el("div");
    root.id = "ochtend";
    root.style.display = "none";
    var top = el("div", "o-top"), stage = el("div", "o-stage"), foot = el("div", "o-foot");
    top.appendChild(el("div", "o-stones"));
    top.appendChild(el("div", "o-clock"));
    stage.appendChild(el("div", "o-card"));
    foot.appendChild(el("div", "o-next"));
    foot.appendChild(el("div", "o-hint"));
    root.appendChild(top); root.appendChild(stage); root.appendChild(foot);
    root.appendChild(el("div", "o-confetti"));
    document.body.appendChild(root);
  }
  function q(c) { return root.querySelector("." + c); }
  function hhmm() { var d = new Date(); return pad(d.getHours()) + ":" + pad(d.getMinutes()); }
  function clock() { if (root) q("o-clock").textContent = hhmm(); }

  function render(anim) {
    var done = i >= n, col = done ? "#3ccf7a" : COLORS[i % COLORS.length], k;
    root.style.background = col;
    var stones = q("o-stones");
    while (stones.firstChild) stones.removeChild(stones.firstChild);
    for (k = 0; k < n; k++) {
      var s = el("div", "o-stone" + (k < i ? " done" : k === i ? " now" : ""));
      s.appendChild(el("span", "", TASKS[k][0]));
      stones.appendChild(s);
    }
    var card = q("o-card");
    while (card.firstChild) card.removeChild(card.firstChild);
    card.className = "o-card" + (done ? " done" : "");
    var disc = el("div", "o-disc", done ? "🏆" : TASKS[i][0]);
    disc.style.background = col;
    var txt = el("div", "o-txt");
    txt.appendChild(el("p", "o-step", done ? "Alles gedaan!" : "Taak " + (i + 1) + " van " + n));
    txt.appendChild(el("h1", "o-name", done ? "Goed zo Lyam, klaar voor vandaag!" : TASKS[i][1]));
    card.appendChild(disc); card.appendChild(txt);
    if (anim) { void card.offsetWidth; card.className += " o-pop"; }
    var nx = q("o-next");
    while (nx.firstChild) nx.removeChild(nx.firstChild);
    if (done) nx.appendChild(document.createTextNode("Tijd om te gaan 👋"));
    else if (i + 1 < n) { nx.appendChild(document.createTextNode("Daarna: ")); nx.appendChild(el("b", "", TASKS[i + 1][0] + " " + TASKS[i + 1][1])); }
    else nx.appendChild(document.createTextNode("Dit is de laatste!"));
    q("o-hint").textContent = done ? "OK: naar het beginscherm" : videoFor(TASKS[i]) ? "OK: start de video ▶" : "Klaar? Druk op OK";
    clock();
  }
  function confetti() {
    var c = q("o-confetti"), k;
    for (k = 0; k < 50; k++) {
      var p = document.createElement("i"), d = (2 + Math.random() * 2.5) + "s", w = (Math.random() * 0.8) + "s";
      p.style.left = (Math.random() * 100) + "vw"; p.style.background = COLORS[k % COLORS.length];
      p.style.webkitAnimationDuration = d; p.style.animationDuration = d;
      p.style.webkitAnimationDelay = w; p.style.animationDelay = w;
      c.appendChild(p);
    }
    setTimeout(function () { while (c.firstChild) c.removeChild(c.firstChild); }, 5500);
  }
  function openLink(url) {
    var ok = false;
    try { if (window.tv && typeof window.tv.openUrl === "function") ok = !!window.tv.openUrl(url); } catch (e) {}
    // the link did not open (no app took it): at least open YouTube
    if (!ok) { try { if (window.tv && typeof window.tv.launch === "function") window.tv.launch(LYAM_APPS[0]); } catch (e) {} }
  }

  // ---- Lyam's home: the picture, his clock and the big Start button, over the home's scenes ----
  function lyamBackground(on) {
    if (on && !bg) {
      bg = el("div");
      bg.id = "lyam-bg";
      bg.setAttribute("aria-hidden", "true");
      bg.clock = el("div", "l-clock");
      bg.btn = el("div", "l-start");
      bg.sub = el("div", "l-sub");
      bg.appendChild(bg.clock); bg.appendChild(bg.btn); bg.appendChild(bg.sub);
      var sc = document.getElementById("scenes");
      if (sc && sc.parentNode) sc.parentNode.insertBefore(bg, sc.nextSibling); else document.body.insertBefore(bg, document.body.firstChild);
    }
    if (!bg) return;
    bg.style.display = on ? "" : "none";
    document.documentElement.classList.toggle("lyam-btn", on && btnFocus && !isOpen);
    if (!on) return;
    // the scenes' glass clock sits under this picture: a plain clock instead, only in the look that has one
    var sc2 = document.getElementById("scenes");
    bg.clock.style.display = sc2 && window.getComputedStyle(sc2).display !== "none" ? "" : "none";
    bg.clock.textContent = hhmm();
    var s = load();
    bg.btn.textContent = s.i >= n ? "🚀 Nog een keer" : s.i > 0 ? "🚀 Verder met de ochtend" : "🚀 Start ochtendroutine";
    bg.btn.className = "l-start" + (btnFocus ? " on" : "");
    bg.sub.textContent = s.i >= n ? "Alles gedaan vandaag! 🏆" : s.i > 0 ? "Nog " + (n - s.i) + " van " + n + " taken" : n + " taken";
  }
  function setBtnFocus(on) { btnFocus = on; lyamBackground(isHim(who())); }
  function lyamHome(on) {
    document.documentElement.classList.toggle("lyam-home", on);
    if (on) btnFocus = true;
    if (window.CouchRenderHome) window.CouchRenderHome();
  }

  function wrapBack() {
    // The TV app sends the remote's Back to the page as tv.back(); while the cards are up, Back closes them.
    if (backWrapped || !window.tv || typeof window.tv.back !== "function") return;
    var orig = window.tv.back;
    window.tv.back = function () { if (isOpen) { close(); return; } return orig.apply(this, arguments); };
    backWrapped = true;
  }
  function open() {
    if (!root) build();
    wrapBack();
    i = load().i;
    isOpen = true;
    root.style.display = "";
    document.documentElement.classList.remove("lyam-btn");
    render(true);
  }
  function close() {
    isOpen = false;
    if (doneTimer) { clearTimeout(doneTimer); doneTimer = null; }
    save({ closed: true, i: i });
    if (root) root.style.display = "none";
    btnFocus = true;
    lyamBackground(isHim(who()));
  }
  function go(d) {
    var now = new Date().getTime();
    if (now - last < 450) return;
    last = now;
    if (i >= n && d > 0) { close(); return; }
    if (d > 0 && videoFor(TASKS[i])) openLink(videoFor(TASKS[i]));
    var ni = Math.max(0, Math.min(n, i + d));
    if (ni === i) return;
    i = ni;
    save({ i: i });
    render(true);
    if (i === n) { confetti(); doneTimer = setTimeout(close, 10000); }
  }
  // the big button and the quick button: reopen where he was, or from the first task if all were done
  function startByHand() {
    if (load().i >= n) save({ i: 0 });
    save({ closed: false });
    open();
  }

  // Before app.js's own key handling (this file loads first): the cards take every key while they are up;
  // on Lyam's home the big button has the remote until Down moves it to the row (Up from the row comes back).
  window.addEventListener("keydown", function (e) {
    var c = e.keyCode || e.which;
    if (isOpen) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (NEXT[c]) go(1);
      else if (PREV[c]) go(-1);
      else if (CLOSE[c] || e.key === "Escape" || e.key === "GoBack" || e.key === "BrowserBack") close();
      return;
    }
    if (!bg || bg.style.display === "none") return;
    if (btnFocus) {
      if (OK[c]) { e.preventDefault(); e.stopImmediatePropagation(); startByHand(); }
      else if (c === 40) { e.preventDefault(); e.stopImmediatePropagation(); setBtnFocus(false); }
      else if (c === 38) setBtnFocus(false);   // Up goes on to the home (the people switch, the buttons)
      else if (c === 37 || c === 39) { e.preventDefault(); e.stopImmediatePropagation(); }
    } else if (c === 38) {
      var z = "";
      try { z = window.CouchZone ? window.CouchZone() : ""; } catch (x) {}
      if (z === "grid") { e.preventDefault(); e.stopImmediatePropagation(); setBtnFocus(true); }
    } else if (c === 40) {
      var z2 = "";
      try { z2 = window.CouchZone ? window.CouchZone() : ""; } catch (x) {}
      if (z2 === "people" || z2 === "quick") { e.preventDefault(); e.stopImmediatePropagation(); setBtnFocus(true); }
    }
  }, true);
  window.addEventListener("keyup", function (e) { if (isOpen) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);

  function check() {
    clock();
    var w = who(), switched = w !== lastWho;
    lastWho = w;
    var s = load();
    // the start time on a chosen day: pick Lyam at the top, once that morning, and open his cards
    if (!isHim(w) && morning() && !s.auto && !s.closed && s.i < n) {
      save({ auto: true });
      var picked = false;
      try { picked = window.CouchPickWho ? window.CouchPickWho(PERSON) : false; } catch (e) {}
      if (picked) { w = who(); switched = true; lastWho = w; }
    }
    var him = isHim(w);
    if (switched) lyamHome(him);
    lyamBackground(him);
    if (isOpen) { if (!him) close(); return; }
    if (!him || !morning()) return;
    s = load();
    if (s.i >= n) return;                      // done for today
    if (s.closed && !switched) return;         // closed with Back: the big button, or picking Lyam again, opens it
    if (switched) save({ closed: false });
    save({ auto: true });
    open();
  }

  window.CouchOchtend = {
    open: open, close: close, check: check, start: startByHand,
    button: function () { return false; },     // the big button on his home replaces the small Ochtend button
    apps: function () { return isHim(who()) ? LYAM_APPS : null; }
  };

  function boot() {
    style(HOME_CSS);
    loadConfig();
    fetchConfig();
    setInterval(fetchConfig, 5 * 60 * 1000);
    // first look: the home as Lyam's when he is the one selected (not counted as a switch to him)
    setTimeout(function () {
      lastWho = who();
      lyamHome(isHim(lastWho));
      lyamBackground(isHim(lastWho));
      check();
      setInterval(check, 2000);
    }, 2500);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
