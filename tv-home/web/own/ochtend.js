// Ochtendroutine: Lyam's morning screen. One big picture card at a time over the home; OK on the remote
// ticks the task off and shows the next one. It opens by itself on weekday mornings when Lyam is the
// person on the couch (People switch), and again whenever someone switches to Lyam in the morning.
// The Ochtend quick button (app.js, only while Lyam is selected) starts it by hand at any time.
// Back closes it for today and the normal home is underneath. Plain ES5: old TV WebViews run it too.
(function () {
  "use strict";

  // ===== Settings: change the tasks, their order and the times here =====
  var PERSON = "lyam";                 // the person's name or id in Couch TV's People (any case)
  var FROM = 6 * 60, UNTIL = 10 * 60;  // opens by itself: minutes after midnight, 06:00 to 10:00
  var DAYS = [1, 2, 3, 4, 5];          // 0 Sunday ... 6 Saturday: Monday to Friday
  // Any other time: the Ochtend button at the top of the home (shown while Lyam is selected) starts it.
  var TASKS = [
    ["☀️", "Opstaan"],
    ["🚽", "Naar de wc"],
    ["👕", "Aankleden"],
    ["🥣", "Ontbijten"],
    ["🪥", "Tanden poetsen"],
    ["💇", "Haren kammen"],
    ["🎒", "Tas pakken"],
    ["👟", "Schoenen aan"],
    ["🧥", "Jas aan"]
  ];
  // ======================================================================

  var COLORS = ["#ff6b4a", "#ffc233", "#3ccf7a", "#4da3ff", "#b58cff", "#ff7ab8", "#2ec4c4", "#ff9f43"];
  var NEXT = { 13: 1, 23: 1, 66: 1, 32: 1, 39: 1, 40: 1, 34: 1, 176: 1, 179: 1, 415: 1 };
  var PREV = { 37: 1, 38: 1, 33: 1, 177: 1, 412: 1 };
  var CLOSE = { 8: 1, 27: 1, 10009: 1, 461: 1 };
  var KEY = "ochtend.state";
  var n = TASKS.length, i = 0, isOpen = false, root = null, last = 0, lastWho = null, doneTimer = null, backWrapped = false;

  function pad(x) { return (x < 10 ? "0" : "") + x; }
  function today() { var d = new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function load() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
    if (!s || s.date !== today()) s = { date: today(), i: 0, closed: false };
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

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.appendChild(document.createTextNode(text));
    return e;
  }
  function build() {
    var st = document.createElement("style");
    st.appendChild(document.createTextNode(CSS));
    document.head.appendChild(st);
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
  function clock() { if (root) { var d = new Date(); q("o-clock").textContent = pad(d.getHours()) + ":" + pad(d.getMinutes()); } }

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
    q("o-hint").textContent = done ? "OK: naar het beginscherm" : "Klaar? Druk op OK";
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

  function wrapBack() {
    // The TV app sends the remote's Back to the page as tv.back(); while the card is up, Back closes it.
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
    render(true);
  }
  function close() {
    isOpen = false;
    if (doneTimer) { clearTimeout(doneTimer); doneTimer = null; }
    save({ closed: true, i: i });
    if (root) root.style.display = "none";
  }
  function go(d) {
    var now = new Date().getTime();
    if (now - last < 450) return;
    last = now;
    if (i >= n && d > 0) { close(); return; }
    var ni = Math.max(0, Math.min(n, i + d));
    if (ni === i) return;
    i = ni;
    save({ i: i });
    render(true);
    if (i === n) { confetti(); doneTimer = setTimeout(close, 10000); }
  }

  // Before app.js's own key handling (this file loads first): while the card is up, it takes every key.
  window.addEventListener("keydown", function (e) {
    if (!isOpen) return;
    var c = e.keyCode || e.which;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (NEXT[c]) go(1);
    else if (PREV[c]) go(-1);
    else if (CLOSE[c] || e.key === "Escape" || e.key === "GoBack" || e.key === "BrowserBack") close();
  }, true);
  window.addEventListener("keyup", function (e) { if (isOpen) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);

  function check() {
    clock();
    var w = who(), switched = w !== lastWho;
    lastWho = w;
    if (switched && window.CouchRenderQuick) window.CouchRenderQuick();
    if (isOpen) { if (!isHim(w)) close(); return; }
    if (!isHim(w) || !morning()) return;
    var s = load();
    if (s.i >= n) return;                      // done for today
    if (s.closed && !switched) return;         // closed with Back: switching to Lyam again opens it
    if (switched) save({ closed: false });
    open();
  }

  // By hand (the Ochtend button): reopen where he was, or from the first task if all were done.
  function startByHand() {
    if (load().i >= n) save({ i: 0 });
    save({ closed: false });
    open();
  }
  window.CouchOchtend = { open: open, close: close, check: check, start: startByHand, button: function () { return isHim(who()); } };

  function boot() { setTimeout(function () { lastWho = who(); check(); setInterval(check, 2000); }, 2500); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
