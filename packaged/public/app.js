"use strict";
/*
 * FitYear frontend. Static, no build step, no external assets.
 *
 * Hard rule honoured here: there is NO session library and NO plan
 * generation in this file. The interview only collects answers. The free
 * preview, the paid 52 weeks and the calendar file all come from the
 * same-origin API, and the paid weeks only arrive after the server has
 * confirmed payment. See docs/FRONTEND.md for the contract.
 *
 * Every string that arrives from the API is inserted with textContent.
 * Nothing from the API is ever put through innerHTML.
 */

/* ================= constants ================= */
var MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
var MONTH_SHORT = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
var DAY_NAMES = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"]; /* Monday is 0, as in the prototype */
var STORAGE_ORDER = "fityear_order";
var STORAGE_ANSWERS = "fityear_answers";

/* Rendering colours only. Focus names come from the server; unknown names
   fall through to the palette in the order they first appear. */
var KNOWN_COLORS = {
  "Strength": "#e4572e", "Zone 2 Running": "#2e7d5b", "Rucking and Walks": "#8a6d3b",
  "Mobility and Yoga": "#7a5ea8", "Intervals": "#c22f4e", "Cycling Base": "#2563a8",
  "Swimming": "#1f8a9e", "Dance Cardio": "#d63384", "Full Body Basics": "#e4572e",
  "Steady Base": "#2e7d5b", "Move and Breathe": "#7a5ea8"
};
var PALETTE = ["#e4572e","#2e7d5b","#7a5ea8","#2563a8","#c22f4e","#8a6d3b","#1f8a9e","#d63384"];

/* Stable screening IDs. Listed in docs/FRONTEND.md for the core agent. */
var RED_FLAGS = [
  { id: "chest_pain_or_pressure", label: "Chest pain or pressure when I exert myself" },
  { id: "fainting_or_dizziness", label: "Fainting, or dizziness that makes me lose my balance" },
  { id: "diagnosed_heart_condition", label: "A diagnosed heart condition" },
  { id: "doctor_told_not_to_exercise", label: "A doctor has told me not to exercise, or to only exercise under supervision" },
  { id: "pregnancy_or_postpartum_complications", label: "Pregnancy, or postpartum complications" },
  { id: "recent_surgery", label: "Recent surgery that I am still recovering from" },
  { id: "uncontrolled_blood_pressure", label: "Blood pressure that is not under control" }
];

/* The prototype's 9 questions, same wording and same values, then the
   start date and the safety questions. */
var STEPS = [
  { id: "pattern", kicker: "Your days", type: "single",
    title: "What do your days look like?",
    sub: "Your plan has to fit the life you already have, not the other way round.",
    options: [
      { v: "early", label: "Early bird", hint: "Up before most people, free in the mornings" },
      { v: "desk", label: "9 to 5 desk", hint: "Set hours, evenings are yours" },
      { v: "shifts", label: "Shift work", hint: "Rotating hours, no two weeks the same" },
      { v: "irregular", label: "Irregular", hint: "Freelance, caregiving, or just unpredictable" } ] },
  { id: "days", kicker: "The honest number", type: "single",
    title: "How many days a week can you really train?",
    sub: "Not the ideal week. The normal, slightly messy one.",
    options: [ { v: 2, label: "2 days" }, { v: 3, label: "3 days" },
               { v: 4, label: "4 days" }, { v: 5, label: "5 days" } ] },
  { id: "length", kicker: "Session length", type: "single",
    title: "How long is a session you will actually do?",
    sub: "Short and done beats long and skipped.",
    options: [
      { v: 20, label: "20 minutes", hint: "In, out, on with the day" },
      { v: 40, label: "40 minutes", hint: "A proper session with room to breathe" },
      { v: 60, label: "60 minutes", hint: "The full works" } ] },
  { id: "equipment", kicker: "What you have", type: "single",
    title: "What equipment can you use?",
    sub: "The plan only uses what is already within reach.",
    options: [
      { v: "none", label: "Just me", hint: "Bodyweight, a floor, a door frame" },
      { v: "home", label: "Home dumbbells", hint: "A pair of dumbbells or bands at home" },
      { v: "gym", label: "Full gym", hint: "Machines, racks, the lot" } ] },
  { id: "styles", kicker: "The fun part", type: "multi", min: 1,
    title: "Which styles do you actually enjoy?",
    sub: "Pick as many as you like. Your year rotates through these, so pick ones you would not dread.",
    options: [
      { v: "strength", label: "Strength" }, { v: "running", label: "Running" },
      { v: "walking", label: "Walking and rucking" }, { v: "yoga", label: "Yoga and mobility" },
      { v: "hiit", label: "HIIT" }, { v: "cycling", label: "Cycling" },
      { v: "swimming", label: "Swimming" }, { v: "dance", label: "Dance" } ] },
  { id: "milestones", kicker: "Your year", type: "milestones",
    title: "Any big life moments this year?",
    sub: "The plan bends around these instead of pretending they will not happen.",
    options: [
      { v: "job", label: "New job" }, { v: "wedding", label: "Wedding" },
      { v: "baby", label: "Baby on the way" }, { v: "move", label: "Big move" },
      { v: "exams", label: "Exams" }, { v: "trip", label: "Big trip" },
      { v: "none", label: "None of these" } ] },
  { id: "busy", kicker: "Busy seasons", type: "months",
    title: "Which months get busy?",
    sub: "Work peaks, family season, festive season, whatever swallows your time. Tap the months. These become lighter life weeks in your plan. No busy months is a fine answer too.",
    options: [] },
  { id: "failures", kicker: "The honest bit", type: "multi", min: 1,
    title: "Why did past attempts fall apart?",
    sub: "No judgement. Each one you pick becomes a rule built into your plan.",
    options: [
      { v: "allornothing", label: "All or nothing mindset", hint: "One missed day and the whole plan felt ruined" },
      { v: "boredom", label: "Boredom", hint: "Same routine until it felt like a chore" },
      { v: "notime", label: "No time", hint: "Sessions were too long for real life" },
      { v: "injury", label: "Injury or pain", hint: "Something started hurting and I stopped" },
      { v: "motivation", label: "Motivation dipped", hint: "Results slowed down and so did I" },
      { v: "lifebusy", label: "Life got busy", hint: "Work, family, everything at once" },
      { v: "gymshy", label: "The gym felt intimidating", hint: "Never quite comfortable walking in" } ] },
  { id: "level", kicker: "Starting point", type: "single",
    title: "Where are you starting from?",
    sub: "The first block meets you here.",
    options: [
      { v: "zero", label: "Starting from zero", hint: "It has been a while, or never really started" },
      { v: "base", label: "Some base", hint: "I move a bit, just not in a plan" },
      { v: "experienced", label: "Experienced", hint: "I train already and want structure" } ] },
  { id: "startDate", kicker: "Day one", type: "date",
    title: "When does your year start?",
    sub: "Next Monday is filled in for you. Pick another day if that suits your life better." },
  { id: "screening", kicker: "Safety first", type: "screening",
    title: "A few safety questions",
    sub: "FitYear is general fitness planning, not medical advice. These answers decide whether a general plan is right for you at all. Please answer them straight." }
];

/* ================= small helpers ================= */
function $(id){ return document.getElementById(id); }
function el(tag, className, text){
  var n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined && text !== null) n.textContent = String(text);
  return n;
}
function clear(node){ while (node.firstChild) node.removeChild(node.firstChild); }
function isArr(v){ return Array.isArray(v); }
function firstOf(obj, keys){
  if (!obj || typeof obj !== "object") return undefined;
  for (var i = 0; i < keys.length; i++) if (obj[keys[i]] !== undefined && obj[keys[i]] !== null) return obj[keys[i]];
  return undefined;
}
function asText(v){
  if (v === undefined || v === null) return "";
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return String(v);
  if (typeof v === "object") return asText(firstOf(v, ["text","message","label","name","title","sentence","description"]));
  return "";
}
function showScreen(name, focusId){
  var screens = document.querySelectorAll(".screen");
  for (var i = 0; i < screens.length; i++) screens[i].classList.remove("active");
  $("screen-" + name).classList.add("active");
  window.scrollTo(0, 0);
  if (focusId && $(focusId)) $(focusId).focus({ preventScroll: true });
}
function showMessage(id, text){
  var n = $(id);
  if (!text){ n.hidden = true; n.textContent = ""; return; }
  n.textContent = text; n.hidden = false;
}
function pad(n){ return (n < 10 ? "0" : "") + n; }
function toISODate(d){ return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
function nextMonday(){
  var d = new Date(); d.setHours(0, 0, 0, 0);
  var add = (8 - d.getDay()) % 7;      /* getDay: Sunday 0 ... Monday 1 */
  if (add === 0) add = 7;              /* on a Monday, "next Monday" is a week away */
  d.setDate(d.getDate() + add);
  return d;
}
function parseISODate(s){
  if (typeof s !== "string") return null;
  var m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return new Date(+m[1], +m[2] - 1, +m[3]);   /* local, so no timezone day shift */
}
function formatDate(s){
  var d = parseISODate(s);
  if (!d) return asText(s);
  return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}
/* Month may arrive as 0 to 11 (prototype), "2027-01", or a name. */
function monthLabel(m, short){
  if (m === undefined || m === null || m === "") return "";
  if (typeof m === "number" || /^\d+$/.test(String(m))){
    var n = +m;
    if (n === 12) n = 11;                       /* tolerate a 1 to 12 sender */
    if (n >= 0 && n <= 11) return short ? MONTH_SHORT[n] : MONTHS[n];
    return String(m);
  }
  var ym = String(m).match(/^(\d{4})-(\d{1,2})/);
  if (ym){
    var idx = Math.min(11, Math.max(0, +ym[2] - 1));
    return (short ? MONTH_SHORT[idx] : MONTHS[idx]) + " " + ym[1];
  }
  return String(m);
}
function colorFor(name, seen){
  if (KNOWN_COLORS[name]) return KNOWN_COLORS[name];
  if (!seen[name]) seen[name] = PALETTE[Object.keys(seen).length % PALETTE.length];
  return seen[name];
}
function storageGet(key){
  try { var v = window.localStorage.getItem(key); return v ? JSON.parse(v) : null; }
  catch (e) { return null; }
}
function storageSet(key, value){
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode */ }
}

/* ================= API ================= */
function apiErrorText(status, data, fallback){
  var msg = data ? asText(firstOf(data, ["message","error","detail","reason"])) : "";
  if (data && data.screening && asText(data.screening.message)) msg = asText(data.screening.message);
  if (msg) return msg;
  if (status === 503) return "Payments are not configured yet, so checkout is not open. Nothing has been charged. Please try again later.";
  if (status === 422) return "We cannot sell you this plan based on your safety answers. Please talk to a clinician first.";
  if (status === 402 || status === 403) return "This plan is not unlocked yet. If you have just paid, give it a few seconds and check again.";
  if (status === 404) return "We could not find that order. Check that you are using the full private link.";
  if (status === 429) return "Too many requests just now. Please wait a minute and try again.";
  return fallback || "Something went wrong at our end. Nothing has been charged. Please try again.";
}
function api(path, options){
  options = options || {};
  var headers = { "Accept": "application/json" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.token) headers["Authorization"] = "Bearer " + options.token;
  var controller = window.AbortController ? new AbortController() : null;
  var timer = controller ? setTimeout(function(){ controller.abort(); }, 20000) : null;
  return fetch(path, {
    method: options.method || "GET",
    headers: headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: controller ? controller.signal : undefined,
    credentials: "same-origin"
  }).then(function(res){
    if (timer) clearTimeout(timer);
    if (options.blob && res.ok) return res.blob().then(function(b){ return { ok: true, status: res.status, blob: b, headers: res.headers }; });
    return res.text().then(function(t){
      var data = null;
      try { data = t ? JSON.parse(t) : null; } catch (e) { data = null; }
      return { ok: res.ok, status: res.status, data: data, headers: res.headers };
    });
  }).catch(function(){
    if (timer) clearTimeout(timer);
    return { ok: false, status: 0, data: null,
      networkError: "We could not reach the server. Check your connection and try again." };
  });
}

/* ================= state ================= */
var answers = {};
var screening = { adult: null, redFlags: [], noneApply: false, clinicianClearance: null, painLimitations: null };
var stepIndex = 0;
var currentToken = null;      /* in memory; a fragment token is not copied into storage */
var currentOrderId = null;
var currentDownloadSig = null; /* HMAC from the emailed link; never stored */
var currentSessionId = null;   /* Stripe Checkout session from /success */
var busyRequest = false;

function payload(){
  return {
    pattern: answers.pattern,
    days: answers.days,
    length: answers.length,
    equipment: answers.equipment,
    styles: (answers.styles || []).slice(),
    milestones: (answers.milestones || []).slice(),
    milestoneMonth: (answers.milestoneMonth === undefined ? null : answers.milestoneMonth),
    busy: (answers.busy || []).slice().sort(function(a, b){ return a - b; }),
    failures: (answers.failures || []).slice(),
    level: answers.level,
    startDate: answers.startDate || toISODate(nextMonday()),
    screening: {
      adult: screening.adult === true,
      redFlags: screening.redFlags.slice(),
      /* null when the question was never asked (no red flags picked) */
      clinicianClearance: screening.redFlags.length ? screening.clinicianClearance === true : false,
      painLimitations: screening.painLimitations === true
    }
  };
}
function restoreAnswers(saved){
  if (!saved || typeof saved !== "object") return false;
  ["pattern","days","length","equipment","styles","milestones","milestoneMonth","busy","failures","level","startDate"]
    .forEach(function(k){ if (saved[k] !== undefined) answers[k] = saved[k]; });
  if (saved.screening){
    screening.adult = saved.screening.adult;
    screening.redFlags = isArr(saved.screening.redFlags) ? saved.screening.redFlags.slice() : [];
    screening.noneApply = screening.redFlags.length === 0;
    screening.clinicianClearance = saved.screening.clinicianClearance;
    screening.painLimitations = saved.screening.painLimitations;
  }
  return !!(answers.pattern && answers.days && answers.level);
}

/* ================= interview ================= */
function currentValid(){
  var step = STEPS[stepIndex], a = answers[step.id];
  if (step.type === "single") return a !== undefined && a !== null;
  if (step.type === "multi") return isArr(a) && a.length >= (step.min || 1);
  if (step.type === "milestones"){
    if (!isArr(a) || a.length < 1) return false;
    /* January is 0, so test for null rather than truthiness (a prototype bug) */
    if (a.indexOf("none") === -1 && (answers.milestoneMonth === null || answers.milestoneMonth === undefined)) return false;
    return true;
  }
  if (step.type === "months") return true;
  if (step.type === "date"){
    var d = parseISODate(answers.startDate);
    if (!d) return false;
    var today = new Date(); today.setHours(0, 0, 0, 0);
    return d >= today;
  }
  if (step.type === "screening"){
    if (screening.adult === null) return false;
    if (!screening.redFlags.length && !screening.noneApply) return false;
    if (screening.redFlags.length && screening.clinicianClearance === null) return false;
    return screening.painLimitations !== null;
  }
  return false;
}
function refreshNext(){ $("btn-next").disabled = busyRequest || !currentValid(); }

function optionButton(label, hint, selected, onClick){
  var b = el("button", "opt" + (selected ? " sel" : ""));
  b.type = "button";
  b.setAttribute("aria-pressed", selected ? "true" : "false");
  var wrap = el("span", null, label);
  if (hint) wrap.appendChild(el("span", "hint", hint));
  b.appendChild(wrap);
  var tick = el("span", "tick", selected ? "\u2713" : "");
  tick.setAttribute("aria-hidden", "true");
  b.appendChild(tick);
  b.addEventListener("click", onClick);
  return b;
}
function yesNoFieldset(legend, hint, value, yesLabel, noLabel, onPick){
  var fs = el("fieldset");
  fs.appendChild(el("legend", null, legend));
  if (hint) fs.appendChild(el("p", "hint-text", hint));
  var list = el("div", "opts");
  list.appendChild(optionButton(yesLabel, null, value === true, function(){ onPick(true); }));
  list.appendChild(optionButton(noLabel, null, value === false, function(){ onPick(false); }));
  fs.appendChild(list);
  return fs;
}

function renderScreening(body){
  body.appendChild(yesNoFieldset("Are you 18 or older?", null, screening.adult,
    "Yes, I am 18 or older", "No, I am under 18",
    function(v){ screening.adult = v; renderStep(true); }));

  var fs = el("fieldset");
  fs.appendChild(el("legend", null, "Do any of these apply to you?"));
  fs.appendChild(el("p", "hint-text", "Tick everything that applies. This is not a diagnosis, and your answers are only used to decide whether a general plan is appropriate."));
  var list = el("div", "opts");
  RED_FLAGS.forEach(function(flag){
    var label = el("label", "check");
    var input = document.createElement("input");
    input.type = "checkbox"; input.name = "redFlags"; input.value = flag.id;
    input.checked = screening.redFlags.indexOf(flag.id) !== -1;
    input.addEventListener("change", function(){
      var i = screening.redFlags.indexOf(flag.id);
      if (input.checked && i === -1) screening.redFlags.push(flag.id);
      if (!input.checked && i !== -1) screening.redFlags.splice(i, 1);
      if (screening.redFlags.length) screening.noneApply = false;
      else screening.clinicianClearance = null;
      renderStep(true);
    });
    label.appendChild(input);
    label.appendChild(el("span", null, flag.label));
    list.appendChild(label);
  });
  var noneLabel = el("label", "check");
  var noneInput = document.createElement("input");
  noneInput.type = "checkbox"; noneInput.name = "redFlagsNone";
  noneInput.checked = screening.noneApply;
  noneInput.addEventListener("change", function(){
    screening.noneApply = noneInput.checked;
    if (screening.noneApply){ screening.redFlags = []; screening.clinicianClearance = null; }
    renderStep(true);
  });
  noneLabel.appendChild(noneInput);
  noneLabel.appendChild(el("span", null, "None of these apply to me"));
  list.appendChild(noneLabel);
  fs.appendChild(list);
  body.appendChild(fs);

  if (screening.redFlags.length){
    body.appendChild(yesNoFieldset(
      "Has a clinician cleared you for general exercise?",
      "By clinician we mean a doctor or another qualified health professional who knows your situation.",
      screening.clinicianClearance,
      "Yes, I have been cleared", "No, or I am not sure",
      function(v){ screening.clinicianClearance = v; renderStep(true); }));
  }

  body.appendChild(yesNoFieldset(
    "Does pain limit how you move?",
    "For example a knee, back or shoulder that complains. This does not rule you out. It tells the plan to lean on gentler options and low impact swaps.",
    screening.painLimitations,
    "Yes, pain limits me", "No, not really",
    function(v){ screening.painLimitations = v; renderStep(true); }));
}

function renderStep(keepFocus){
  var step = STEPS[stepIndex];
  var dots = $("dots"); clear(dots);
  STEPS.forEach(function(_, i){ dots.appendChild(el("span", i <= stepIndex ? "on" : "")); });
  $("q-kicker").textContent = "Question " + (stepIndex + 1) + " of " + STEPS.length + " \u00b7 " + step.kicker;
  $("q-title").textContent = step.title;
  $("q-sub").textContent = step.sub;
  showMessage("interview-error", "");
  var body = $("q-body"); clear(body);

  if (step.type === "screening"){
    renderScreening(body);
  } else if (step.type === "date"){
    if (!answers.startDate) answers.startDate = toISODate(nextMonday());
    var field = el("div", "field");
    var label = el("label", null, "Start date"); label.htmlFor = "start-date";
    var input = document.createElement("input");
    input.type = "date"; input.id = "start-date"; input.name = "startDate";
    input.value = answers.startDate;
    input.min = toISODate(new Date());
    input.addEventListener("change", function(){ answers.startDate = input.value; refreshNext(); });
    input.addEventListener("input", function(){ answers.startDate = input.value; refreshNext(); });
    field.appendChild(label); field.appendChild(input);
    field.appendChild(el("p", "hint-text", "Your 52 weeks and your calendar file are dated from this day. Today or later, please."));
    body.appendChild(field);
  } else if (step.type === "months"){
    var grid = el("div", "months");
    MONTH_SHORT.forEach(function(m, idx){
      var sel = (answers.busy || []).indexOf(idx) !== -1;
      var b = el("button", "opt" + (sel ? " sel" : ""), m);
      b.type = "button";
      b.setAttribute("aria-pressed", sel ? "true" : "false");
      b.setAttribute("aria-label", MONTHS[idx]);
      b.addEventListener("click", function(){
        var arr = answers.busy || [], i = arr.indexOf(idx);
        if (i === -1) arr.push(idx); else arr.splice(i, 1);
        answers.busy = arr; renderStep(true);
      });
      grid.appendChild(b);
    });
    body.appendChild(grid);
  } else {
    var list = el("div", "opts");
    step.options.forEach(function(opt){
      var sel = step.type === "single"
        ? answers[step.id] === opt.v
        : (answers[step.id] || []).indexOf(opt.v) !== -1;
      list.appendChild(optionButton(opt.label, opt.hint, sel, function(){
        if (step.type === "single"){
          answers[step.id] = opt.v;
        } else if (step.id === "milestones" && opt.v === "none"){
          answers.milestones = ["none"]; answers.milestoneMonth = null;
        } else {
          var arr = (answers[step.id] || []).slice();
          var ni = arr.indexOf("none"); if (ni !== -1) arr.splice(ni, 1);
          var i = arr.indexOf(opt.v);
          if (i === -1) arr.push(opt.v); else arr.splice(i, 1);
          answers[step.id] = arr;
          if (step.id === "milestones" && !arr.length) answers.milestoneMonth = null;
        }
        renderStep(true);
      }));
    });
    body.appendChild(list);

    if (step.type === "milestones" && (answers.milestones || []).length &&
        (answers.milestones || []).indexOf("none") === -1){
      var f = el("div", "field");
      var l = el("label", null, "Which month does the biggest one land in?"); l.htmlFor = "ms-month";
      var select = document.createElement("select");
      select.id = "ms-month";
      var blank = el("option", null, "Choose a month"); blank.value = "";
      select.appendChild(blank);
      MONTHS.forEach(function(m, idx){
        var o = el("option", null, m); o.value = String(idx);
        if (answers.milestoneMonth === idx) o.selected = true;
        select.appendChild(o);
      });
      select.addEventListener("change", function(){
        answers.milestoneMonth = select.value === "" ? null : parseInt(select.value, 10);
        refreshNext();
      });
      f.appendChild(l); f.appendChild(select);
      body.appendChild(f);
    }
  }

  $("btn-back").style.visibility = stepIndex === 0 ? "hidden" : "visible";
  $("btn-next").textContent = busyRequest ? "Building your preview"
    : (stepIndex === STEPS.length - 1 ? "See my free preview" : "Continue");
  refreshNext();
  if (!keepFocus) $("q-title").focus({ preventScroll: true });
}

/* ================= shared rendering ================= */
var SVG_NS = "http://www.w3.org/2000/svg";
function svgEl(tag, attrs, text){
  var n = document.createElementNS(SVG_NS, tag);
  Object.keys(attrs || {}).forEach(function(k){ n.setAttribute(k, attrs[k]); });
  if (text !== undefined) n.textContent = String(text);
  return n;
}
function renderRibbon(container, legend, phases){
  clear(container); clear(legend);
  if (!isArr(phases) || !phases.length) return false;
  var seen = {}, legendMap = {}, segW = 100 / phases.length;
  var svg = svgEl("svg", { viewBox: "0 0 100 58", role: "img", "aria-label": "Year phase ribbon" });
  phases.forEach(function(p, i){
    var focus = asText(firstOf(p, ["focus","modality","title","name"])) || "Training";
    var month = firstOf(p, ["month","monthIndex","label","monthLabel"]);
    if (month === undefined) month = i;
    var color = colorFor(focus, seen);
    legendMap[focus] = color;
    var rect = svgEl("rect", { x: i * segW, y: 0, width: Math.max(1, segW - 0.7), height: 34, rx: 5, fill: color });
    rect.appendChild(svgEl("title", {}, monthLabel(month) + ": " + focus));
    svg.appendChild(rect);
    svg.appendChild(svgEl("text", { x: i * segW + segW / 2, y: 52, "font-size": 6.4,
      "text-anchor": "middle", fill: "#6f6255", "font-weight": 600 },
      monthLabel(month, true).split(" ")[0]));
  });
  container.appendChild(svg);
  Object.keys(legendMap).forEach(function(k){
    var s = el("span");
    var swatch = el("i"); swatch.style.background = legendMap[k];
    s.appendChild(swatch); s.appendChild(document.createTextNode(k));
    legend.appendChild(s);
  });
  return true;
}
function rhythmIndices(days){
  if (!isArr(days)) return [];
  var out = [];
  days.forEach(function(d){
    if (typeof d === "number") out.push(d >= 1 && d <= 7 && days.indexOf(0) === -1 && d === 7 ? 6 : d);
    else {
      var s = String(d).slice(0, 3).toLowerCase();
      DAY_NAMES.forEach(function(n, i){ if (n.toLowerCase() === s) out.push(i); });
    }
  });
  return out.filter(function(n){ return n >= 0 && n <= 6; });
}
function renderRhythm(container, days, minutes){
  clear(container);
  var on = rhythmIndices(days);
  if (!on.length) return false;
  var svg = svgEl("svg", { viewBox: "0 0 100 48", role: "img",
    "aria-label": "Weekly rhythm: " + on.map(function(i){ return DAY_NAMES[i]; }).join(", ") });
  DAY_NAMES.forEach(function(name, d){
    var lit = on.indexOf(d) !== -1;
    svg.appendChild(svgEl("rect", { x: d * 14.28, y: 0, width: 12.6, height: 30, rx: 6,
      fill: lit ? "#e4572e" : "#eadfd2" }));
    svg.appendChild(svgEl("text", { x: d * 14.28 + 6.3, y: 44, "font-size": 6.2,
      "text-anchor": "middle", fill: lit ? "#211c16" : "#6f6255", "font-weight": 700 }, name));
    if (lit && minutes) svg.appendChild(svgEl("text", { x: d * 14.28 + 6.3, y: 19, "font-size": 7,
      "text-anchor": "middle", fill: "#ffffff", "font-weight": 800 }, minutes + "m"));
  });
  container.appendChild(svg);
  return true;
}
function renderRules(container, rules){
  clear(container);
  if (!isArr(rules) || !rules.length) return false;
  rules.forEach(function(r){
    var div = el("div", "rule");
    div.appendChild(el("div", "rname", asText(firstOf(r, ["name","title","label"])) || asText(r)));
    var text = asText(firstOf(r, ["text","description","body","detail"]));
    if (text) div.appendChild(el("div", "rtext", text));
    container.appendChild(div);
  });
  return true;
}
function renderChips(container, items){
  clear(container);
  items.filter(Boolean).forEach(function(t){ container.appendChild(el("span", "chip", t)); });
}
function textBlock(parent, heading, value){
  if (value === undefined || value === null || value === "") return;
  if (isArr(value) && !value.length) return;
  if (heading) parent.appendChild(el("h5", null, heading));
  if (isArr(value)){
    var ul = el("ul", "plain-list");
    value.forEach(function(v){ var t = asText(v); if (t) ul.appendChild(el("li", null, t)); });
    parent.appendChild(ul);
  } else {
    parent.appendChild(el("p", null, asText(value)));
  }
}
function renderSession(s){
  var details = el("details", "session");
  var day = firstOf(s, ["day","weekday","dayName"]);
  var dayText = typeof day === "number" && DAY_NAMES[day] ? DAY_NAMES[day] : asText(day);
  var title = asText(firstOf(s, ["title","name","focus","modality"])) || "Session";
  var minutes = firstOf(s, ["minutes","durationMinutes","duration","length"]);
  var head = [dayText, title].filter(Boolean).join(" \u00b7 ");
  if (minutes) head += " \u00b7 " + minutes + " min";
  details.appendChild(el("summary", null, head));

  var body = el("div", "session-body");
  var meta = [];
  if (s.date) meta.push(formatDate(s.date));
  if (asText(s.modality) && asText(s.modality) !== title) meta.push(asText(s.modality));
  if (asText(firstOf(s, ["intensity","effort","level"])))
    meta.push("Effort: " + asText(firstOf(s, ["intensity","effort","level"])));
  if (meta.length) body.appendChild(el("p", null, meta.join(" \u00b7 ")));
  if (asText(s.note)) body.appendChild(el("p", null, asText(s.note)));

  textBlock(body, "Warmup", firstOf(s, ["warmup","warmUp","warm_up"]));

  var main = firstOf(s, ["main","exercises","mainSet","work"]);
  if (isArr(main) && main.length){
    body.appendChild(el("h5", null, "Main session"));
    main.forEach(function(ex){
      var div = el("div", "exercise");
      if (typeof ex === "string"){ div.appendChild(el("div", "ename", ex)); body.appendChild(div); return; }
      div.appendChild(el("div", "ename", asText(firstOf(ex, ["name","title","exercise"])) || "Exercise"));
      var rx = asText(firstOf(ex, ["prescription","dose","sets","detail","amount"]));
      if (rx) div.appendChild(el("div", "rx", rx));
      var cues = firstOf(ex, ["cues","cue","formCues","tips","notes"]);
      if (cues) div.appendChild(el("div", "cues", isArr(cues) ? cues.map(asText).filter(Boolean).join(" ") : asText(cues)));
      var swap = asText(firstOf(ex, ["lowImpactSwap","swap","lowImpact","alternative"]));
      if (swap) div.appendChild(el("div", "swap", "Low impact swap: " + swap));
      body.appendChild(div);
    });
  } else if (main) {
    textBlock(body, "Main session", main);
  }

  textBlock(body, "Cooldown", firstOf(s, ["cooldown","coolDown","cool_down"]));

  var stop = firstOf(s, ["stopRules","stop","safety","stopRule"]);
  if (stop && !(isArr(stop) && !stop.length)){
    body.appendChild(el("h5", null, "Stop rules"));
    var box = el("div", "stop-rules");
    textBlock(box, null, stop);
    body.appendChild(box);
  }
  details.appendChild(body);
  return details;
}
function renderWeek(wk){
  var div = el("article", "week");
  var head = el("div", "week-head");
  var n = firstOf(wk, ["n","week","weekNumber","number"]);
  head.appendChild(el("span", "wn", n !== undefined ? "Week " + n : "Week"));
  var focus = asText(firstOf(wk, ["focus","modality","title","name"]));
  if (focus) head.appendChild(el("span", "wf", focus));
  if (wk.life) head.appendChild(el("span", "flag life", "Life week"));
  if (wk.deload && !wk.life) head.appendChild(el("span", "flag", "Deload"));
  if (wk.test) head.appendChild(el("span", "flag test", "Test week"));
  div.appendChild(head);

  var meta = [];
  var start = firstOf(wk, ["startDate","start","date"]);
  if (start) meta.push("Starts " + formatDate(start));
  var sessions = isArr(wk.sessions) ? wk.sessions : [];
  if (sessions.length) meta.push(sessions.length + (sessions.length === 1 ? " session" : " sessions"));
  if (meta.length) div.appendChild(el("p", "week-meta", meta.join(" \u00b7 ")));
  if (asText(wk.note)) div.appendChild(el("p", "week-meta", asText(wk.note)));
  sessions.forEach(function(s){ div.appendChild(renderSession(s)); });
  if (!sessions.length) div.appendChild(el("p", "week-meta", "No sessions listed for this week."));
  return div;
}

/* ================= free preview ================= */
function screeningBlocked(status){
  return ["clearance_required","not_eligible","ineligible","refused","blocked","declined"]
    .indexOf(String(status || "").toLowerCase()) !== -1;
}
function reasonText(r){
  var t = asText(r);
  var known = RED_FLAGS.filter(function(f){ return f.id === t; })[0];
  if (known) return known.label;
  if (t === "under_18") return "Under 18";
  if (t === "pain_limitations") return "Pain or movement limitations";
  /* Hide leftover machine codes so a buyer never sees under_18. */
  if (/^[a-z0-9_]+$/.test(t)) return "";
  return t;
}
function showScreeningNotice(scr, fallbackMessage){
  var notice = $("screening-notice");
  $("screening-title").textContent =
    String((scr && scr.status) || "").toLowerCase() === "clearance_required"
      ? "Please get cleared first" : "Before you start";
  $("screening-message").textContent = asText(scr && scr.message) || fallbackMessage ||
    "Based on your safety answers, a general plan is not the right thing to sell you. Please talk to a clinician who knows your situation.";
  var ul = $("screening-reasons"); clear(ul);
  (isArr(scr && scr.reasons) ? scr.reasons : []).forEach(function(r){
    var t = reasonText(r); if (t) ul.appendChild(el("li", null, t));
  });
  notice.hidden = false;
}
function renderPreview(raw){
  var data = (raw && (raw.preview || raw.data)) || raw || {};
  var scr = data.screening || (raw && raw.screening) || null;
  var blocked = scr && screeningBlocked(scr.status);

  $("result-summary").textContent = blocked ? "" :
    (asText(data.summary) || "52 weeks built around your days, your busy months and the styles you enjoy.");
  var modalities = (isArr(data.modalities) ? data.modalities : []).map(asText).filter(Boolean);
  renderChips($("result-chips"), blocked ? [] : [
    answers.days ? answers.days + " days a week" : "",
    answers.length ? answers.length + " min sessions" : "",
    ({ none: "Bodyweight only", home: "Home dumbbells", gym: "Full gym" })[answers.equipment] || "",
    modalities.length ? modalities.length + " rotating styles" : "",
    answers.startDate ? "Starts " + formatDate(answers.startDate) : ""
  ]);

  $("screening-notice").hidden = true;
  /* A refused preview shows the reason and nothing sellable: no plan, no checkout. */
  $("preview-body").hidden = !!blocked;
  if (blocked){
    showScreeningNotice(scr);
    showScreen("result", "result-title");
    return;
  }
  if (scr && asText(scr.message) && isArr(scr.reasons) && scr.reasons.length){
    showScreeningNotice(scr);
  }

  var phases = firstOf(data, ["phases","ribbon","months","phaseRibbon"]);
  $("card-ribbon").hidden = !renderRibbon($("ribbon"), $("ribbon-legend"), phases);

  var rhythm = firstOf(data, ["rhythmDays","trainingDays","days"]);
  if (!isArr(rhythm) && data.rhythm) rhythm = firstOf(data.rhythm, ["days","rhythmDays"]);
  $("rhythm-note").textContent = ({
    early: "Sessions sit in the morning, before the day gets loud.",
    desk: "Sessions sit after work, same days each week so they become furniture.",
    shifts: "Anchor sessions to wake-up time, not clock time, so rotation cannot break them.",
    irregular: "Fixed days, flexible times. The day is the promise, the hour can move."
  })[answers.pattern] || "Same days each week, so the plan becomes furniture.";
  $("card-rhythm").hidden = !renderRhythm($("rhythm"), rhythm, answers.length);

  var counts = data.counts || {};
  var rows = [
    [firstOf(counts, ["weeks","totalWeeks","weekCount"]), "weeks in the year"],
    [firstOf(counts, ["lifeWeeks","life","minimumWeeks"]), "lighter life weeks"],
    [firstOf(counts, ["deloadWeeks","deload","deloads"]), "deload weeks"],
    [firstOf(counts, ["testWeeks","test","tests"]), "simple test weeks"]
  ].filter(function(r){ return r[0] !== undefined && r[0] !== null; });
  var box = $("counts"); clear(box);
  rows.forEach(function(r){
    var c = el("div", "count");
    c.appendChild(el("div", "n", r[0]));
    c.appendChild(el("div", "l", r[1]));
    box.appendChild(c);
  });
  $("card-counts").hidden = !rows.length;

  $("card-rules").hidden = !renderRules($("rules"), data.rules);

  var sample = firstOf(data, ["sampleWeeks","sample","previewWeeks"]);
  if (!isArr(sample)) sample = data.week1 ? [data.week1] : (data.sampleWeek ? [data.sampleWeek] : []);
  var sampleBox = $("sample-weeks"); clear(sampleBox);
  /* Week 1 only, even if a server ever sent more. The rest is the paid plan. */
  if (sample.length) sampleBox.appendChild(renderWeek(sample[0]));
  $("card-sample").hidden = !sample.length;

  $("card-paywall").hidden = false;
  showMessage("checkout-error", "");
  $("btn-checkout").disabled = false;
  $("btn-checkout").textContent = "Continue to checkout";
  showScreen("result", "result-title");
}
function fetchPreview(afterCancel){
  busyRequest = true; refreshNext();
  $("btn-next").textContent = "Building your preview";
  return api("/api/preview", { method: "POST", body: { answers: payload() } }).then(function(res){
    busyRequest = false;
    if (res.networkError || (!res.ok && res.status !== 422)){
      showScreen("interview");
      renderStep(true);
      showMessage("interview-error", res.networkError ||
        apiErrorText(res.status, res.data, "We could not build your preview just now. Please try again."));
      return;
    }
    storageSet(STORAGE_ANSWERS, payload());
    renderPreview(res.data || {});
    if (afterCancel && !$("preview-body").hidden){
      showMessage("checkout-error", "Checkout was cancelled and nothing was charged. Your preview is still here whenever you are ready.");
    }
  });
}

/* ================= checkout ================= */
function startCheckout(){
  var btn = $("btn-checkout");
  btn.disabled = true; btn.textContent = "Opening checkout";
  showMessage("checkout-error", "");
  storageSet(STORAGE_ANSWERS, payload());
  api("/api/checkout", { method: "POST", body: { answers: payload() } }).then(function(res){
    var data = res.data || {};
    if (res.status === 422){
      /* The server re-screens at checkout, and its answer wins. */
      $("preview-body").hidden = true;
      showScreeningNotice(data.screening || null, apiErrorText(422, data));
      window.scrollTo(0, 0);
      return;
    }
    var url = asText(firstOf(data, ["checkoutUrl","checkoutURL","url","redirectUrl"]));
    if (!res.ok || !url){
      btn.disabled = false; btn.textContent = "Continue to checkout";
      showMessage("checkout-error", res.networkError || apiErrorText(res.status, data,
        "Checkout is not open just now. Nothing has been charged. Please try again later."));
      return;
    }
    var order = {
      orderId: asText(firstOf(data, ["orderId","order_id","id"])),
      accessToken: asText(firstOf(data, ["accessToken","access_token","token"]))
    };
    if (order.orderId || order.accessToken) storageSet(STORAGE_ORDER, order);
    window.location.href = url;
  });
}

/* ================= paid plan ================= */
function statusScreen(title, message, canRetry){
  $("status-title").textContent = title;
  $("status-message").textContent = message;
  $("btn-status-retry").hidden = !canRetry;
  showScreen("status", "status-title");
}
function renderPlan(raw){
  var data = (raw && (raw.plan || raw.data)) || raw || {};
  var weeks = isArr(data.weeks) ? data.weeks : [];
  var start = firstOf(data, ["startDate","start"]);
  $("plan-summary").textContent = asText(data.summary) ||
    (weeks.length + " weeks" + (start ? ", starting " + formatDate(start) : "") +
     ". Open any session for the warmup, the main work, the low impact swaps and the stop rules.");
  var modalities = (isArr(data.modalities) ? data.modalities : []).map(asText).filter(Boolean);
  renderChips($("plan-chips"), modalities.concat(start ? ["Starts " + formatDate(start)] : []));

  var rhythm = firstOf(data, ["rhythmDays","trainingDays"]);
  if (!isArr(rhythm) && data.rhythm) rhythm = firstOf(data.rhythm, ["days","rhythmDays"]);
  $("card-plan-rhythm").hidden = !renderRhythm($("plan-rhythm"), rhythm, null);
  $("card-plan-rules").hidden = !renderRules($("plan-rules"), data.rules);

  /* Group by month in plan order, starting a new group whenever the month
     changes, so a year that ends in its starting month is not merged. */
  var container = $("plan-weeks"); clear(container);
  var group = null, groupKey = null;
  weeks.forEach(function(wk){
    var month = firstOf(wk, ["month","monthIndex","monthLabel"]);
    if (month === undefined){
      var d = parseISODate(firstOf(wk, ["startDate","start","date"]));
      month = d ? d.getFullYear() + "-" + pad(d.getMonth() + 1) : "Your plan";
    }
    if (!group || String(month) !== groupKey){
      groupKey = String(month);
      group = el("section", "month-group");
      group.appendChild(el("h3", null, monthLabel(month) || "Your plan"));
      container.appendChild(group);
    }
    group.appendChild(renderWeek(wk));
  });
  if (!weeks.length){
    var card = el("div", "card");
    card.appendChild(el("h3", null, "No weeks came back"));
    card.appendChild(el("p", null, "The server accepted your link but sent an empty plan. Please try again in a minute, and contact Eve Count using the details on your payment receipt if it stays empty."));
    container.appendChild(card);
  }
  showMessage("plan-message", "");
  showScreen("plan", "plan-title");
}
function signedQuery(orderId, sig){
  return "orderId=" + encodeURIComponent(orderId) + "&sig=" + encodeURIComponent(sig);
}
function fetchPlan(token){
  currentToken = token;
  currentDownloadSig = null;
  statusScreen("One moment.", "Loading your plan.", false);
  return api("/api/plan", { token: token }).then(function(res){
    if (res.ok && res.data){ renderPlan(res.data); return true; }
    statusScreen("We could not open that plan.",
      res.networkError || apiErrorText(res.status, res.data), true);
    return false;
  });
}
function fetchSuccessPlan(sessionId){
  currentSessionId = sessionId;
  currentToken = null;
  currentDownloadSig = null;
  statusScreen("One moment.", "Confirming your payment and opening your plan.", false);
  return api("/api/success?session_id=" + encodeURIComponent(sessionId)).then(function(res){
    if (res.ok && res.data){ renderPlan(res.data); return true; }
    statusScreen("We could not open that plan.",
      res.networkError || apiErrorText(res.status, res.data), true);
    return false;
  });
}
function fetchSignedPlan(orderId, sig){
  currentOrderId = orderId;
  currentDownloadSig = sig;
  currentToken = null;
  statusScreen("One moment.", "Opening your plan from the download link.", false);
  return api("/api/download/plan?" + signedQuery(orderId, sig)).then(function(res){
    if (res.ok && res.data){ renderPlan(res.data); return true; }
    statusScreen("We could not open that plan.",
      res.networkError || apiErrorText(res.status, res.data), true);
    return false;
  });
}
var PAID = ["paid","complete","completed","fulfilled","ready","succeeded","success","active"];
var DEAD = ["failed","cancelled","canceled","expired","refunded","void"];
function pollOrder(orderId, token, attempt){
  attempt = attempt || 0;
  currentOrderId = orderId; currentToken = token;
  if (!token){
    statusScreen("We need your private link.",
      "This browser does not have the access token for that order, so we cannot check it or open the plan. Open the download link from your email, or use the browser you checked out in.", false);
    return;
  }
  statusScreen("One moment.", attempt ? "Still confirming your payment. This can take a few seconds."
                                      : "Confirming your payment.", false);
  var path = "/api/order-status" + (orderId ? "?orderId=" + encodeURIComponent(orderId) : "");
  api(path, { token: token }).then(function(res){
    var status = String(asText(firstOf(res.data || {}, ["status","state","paymentStatus"])) || "").toLowerCase();
    if (res.ok && PAID.indexOf(status) !== -1){ fetchPlan(token); return; }
    if (res.ok && DEAD.indexOf(status) !== -1){
      statusScreen("That payment did not go through.",
        "The order is marked " + status + ", so no plan was unlocked. You can start again from the beginning, and nothing in your preview has changed.", false);
      return;
    }
    if (attempt < 14 && (res.ok || res.status === 0 || res.status >= 500)){
      setTimeout(function(){ pollOrder(orderId, token, attempt + 1); }, 2000);
      return;
    }
    if (!res.ok && res.status !== 0 && res.status < 500){
      statusScreen("We could not check that order.", apiErrorText(res.status, res.data), true);
      return;
    }
    statusScreen("Still confirming.",
      "Your payment may have gone through, but the server has not confirmed it yet. Wait a minute and check again. Please do not pay a second time.", true);
  });
}
function downloadBlob(path, fallbackName, okMessage){
  return api(path, { token: currentToken || undefined, blob: true }).then(function(res){
    if (!res.ok || !res.blob){
      showMessage("plan-message", res.networkError || apiErrorText(res.status, res.data,
        "The download could not be completed just now. Please try again."));
      return;
    }
    var name = fallbackName;
    var disposition = res.headers && res.headers.get ? res.headers.get("content-disposition") : null;
    var m = disposition && disposition.match(/filename="?([^";]+)"?/);
    if (m) name = m[1].replace(/[^\w.\- ]/g, "_");
    var url = URL.createObjectURL(res.blob);
    var a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function(){ URL.revokeObjectURL(url); }, 4000);
    showMessage("plan-message", okMessage);
  });
}
function downloadPdf(){
  if (!currentToken && !(currentOrderId && currentDownloadSig) && !currentSessionId){
    showMessage("plan-message", "Open your plan from your private link first."); return;
  }
  var btn = $("btn-pdf"); btn.disabled = true;
  var path = currentToken
    ? "/api/plan.pdf"
    : currentSessionId
      ? "/api/success/plan.pdf?session_id=" + encodeURIComponent(currentSessionId)
      : "/api/download/plan.pdf?" + signedQuery(currentOrderId, currentDownloadSig);
  downloadBlob(path, "fityear-plan.pdf", "PDF downloaded. Keep it somewhere private.").then(function(){
    btn.disabled = false;
  });
}
function downloadIcs(){
  if (!currentToken && !(currentOrderId && currentDownloadSig) && !currentSessionId){
    showMessage("plan-message", "Open your plan from your private link first."); return;
  }
  var btn = $("btn-ics"); btn.disabled = true;
  var req = currentToken
    ? api("/api/plan.ics", { token: currentToken, blob: true })
    : currentSessionId
      ? api("/api/success/plan.ics?session_id=" + encodeURIComponent(currentSessionId), { blob: true })
      : api("/api/download?" + signedQuery(currentOrderId, currentDownloadSig), { blob: true });
  req.then(function(res){
    btn.disabled = false;
    if (!res.ok || !res.blob){
      showMessage("plan-message", res.networkError || apiErrorText(res.status, res.data,
        "The calendar file could not be downloaded just now. Please try again."));
      return;
    }
    var name = "fityear-plan.ics";
    var disposition = res.headers && res.headers.get ? res.headers.get("content-disposition") : null;
    var m = disposition && disposition.match(/filename="?([^";]+)"?/);
    if (m) name = m[1].replace(/[^\w.\- ]/g, "_");
    var url = URL.createObjectURL(res.blob);
    var a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function(){ URL.revokeObjectURL(url); }, 4000);
    showMessage("plan-message", "Calendar file downloaded. Import it into your calendar app and your sessions will be waiting for you.");
  });
}
function privateLink(){
  if (currentOrderId && currentDownloadSig){
    return window.location.origin + window.location.pathname + "?" + signedQuery(currentOrderId, currentDownloadSig);
  }
  /* The token rides in the fragment, which browsers do not send to servers
     or write into server logs. It is still a key, so the page says so. */
  return window.location.origin + window.location.pathname + "#token=" + encodeURIComponent(currentToken);
}
function copyLink(){
  if (!currentToken && !(currentOrderId && currentDownloadSig)){
    showMessage("plan-message", "Open your plan from your private link first."); return;
  }
  var link = privateLink();
  var done = function(){
    showMessage("plan-message", "Private link copied. Anyone with this link can open your plan, so keep it somewhere only you can see.");
  };
  var fallback = function(){
    var ta = document.createElement("textarea");
    ta.value = link; ta.setAttribute("readonly", "");
    ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    if (ok) done();
    else showMessage("plan-message", "Copying did not work in this browser. Your private link is: " + link);
  };
  if (navigator.clipboard && navigator.clipboard.writeText)
    navigator.clipboard.writeText(link).then(done, fallback);
  else fallback();
}

/* ================= disclaimer, terms, refunds ================= */
/* Draft copy, needs Gwen's approval before launch. See docs/FRONTEND.md.
   No entity details beyond "Eve Count" are claimed here. */
var LEGAL = {
  disclaimer: { title: "Disclaimer", body: [
    "FitYear, by Eve Count, is general fitness planning for adults aged 18 and over. It is not medical advice, not a diagnosis or treatment, and not personal coaching. No clinician or coach reviews your answers, watches you train, or adjusts your plan.",
    "The interview asks a short set of safety questions. That is a screening step, not a medical assessment, and passing it does not mean exercise is safe for you. If you have a medical condition, are pregnant, are recovering from surgery or injury, or have any doubt at all, talk to a clinician who knows your situation before you start.",
    "Stop a session and get medical help if you have chest pain or pressure, severe breathlessness, dizziness, fainting, or pain that feels sharp, sudden, or wrong. You are responsible for how you use the plan, including the weights you choose, the space you train in, and the decision to skip or change a session.",
    "Results vary from person to person. No result is promised, including weight loss, strength gains, or any change to your health." ] },
  terms: { title: "Terms", body: [
    "FitYear is sold by Eve Count as a single digital plan. One payment buys one personalised 52 week plan, delivered on this site with a calendar file and a printable copy. There is no subscription and nothing renews.",
    "The price is US$19 one-time. The checkout page shows that price before you pay, and that is the price you are charged.",
    "Your plan is for your own personal use. Please do not resell it, publish it, or share your private re-download link or emailed download link. Anyone with that link can open your plan, so keep it private. After payment we email a signed download link to the address collected by Stripe.",
    "The plan is generated from the answers you give. If your answers change, or your life does, the plan does not update itself. Check the free preview, including week 1 in full, before you pay.",
    "We may refuse to sell a plan where the safety answers say a general plan is not appropriate. That refusal is not a medical judgement about you. It is us staying inside what a general plan can safely do." ] },
  refunds: { title: "Refunds", body: [
    "Digital downloads are non-refundable once delivered, except in cases of technical error or duplicate charge—email gwen@evecount.com and we'll make it right." ] }
};
function openLegal(key){
  var item = LEGAL[key]; if (!item) return;
  $("legal-title").textContent = item.title;
  var body = $("legal-body"); clear(body);
  item.body.forEach(function(p){ body.appendChild(el("p", null, p)); });
  var dialog = $("legal-dialog");
  if (typeof dialog.showModal === "function") dialog.showModal();
  else dialog.setAttribute("open", "");
}

/* ================= routing ================= */
function parseLocation(){
  var search = new URLSearchParams(window.location.search);
  var hash = window.location.hash || "";
  var hashParams = new URLSearchParams(hash.replace(/^#\/?(success|cancel|plan)?\??/, ""));
  var flag = String(search.get("checkout") || search.get("status") || search.get("result") || "").toLowerCase();
  return {
    token: hashParams.get("token") || hashParams.get("accessToken") || null,
    orderId: search.get("orderId") || search.get("order_id") || hashParams.get("orderId") || null,
    sig: search.get("sig") || hashParams.get("sig") || null,
    sessionId: search.get("session_id") || null,
    success: /^#\/?success/.test(hash) || ["success","paid","complete","completed"].indexOf(flag) !== -1,
    cancel: /^#\/?cancel/.test(hash) || ["cancel","cancelled","canceled"].indexOf(flag) !== -1
  };
}
function route(){
  var here = parseLocation();
  var stored = storageGet(STORAGE_ORDER) || {};

  if (here.cancel){
    if (restoreAnswers(storageGet(STORAGE_ANSWERS))){ fetchPreview(true); return; }
    showScreen("hero");
    return;
  }
  if (here.token && !here.success && !here.orderId){
    fetchPlan(here.token);              /* a private re-download link */
    return;
  }
  if (here.orderId && here.sig){
    fetchSignedPlan(here.orderId, here.sig); /* emailed HMAC download link */
    return;
  }
  if (here.sessionId){
    fetchSuccessPlan(here.sessionId);
    return;
  }
  if (here.success || here.orderId){
    pollOrder(here.orderId || stored.orderId || null, here.token || stored.accessToken || null, 0);
    return;
  }
  showScreen("hero");
}

/* ================= wiring ================= */
$("btn-start").addEventListener("click", function(){
  stepIndex = 0; showScreen("interview"); renderStep();
});
$("btn-back").addEventListener("click", function(){
  if (stepIndex > 0){ stepIndex--; renderStep(); }
});
$("btn-next").addEventListener("click", function(){
  if (!currentValid() || busyRequest) return;
  if (stepIndex === STEPS.length - 1) fetchPreview(false);
  else { stepIndex++; renderStep(); }
});
$("btn-edit").addEventListener("click", function(){
  stepIndex = 0; showScreen("interview"); renderStep();
});
$("btn-restart").addEventListener("click", function(){
  answers = {};
  screening = { adult: null, redFlags: [], noneApply: false, clinicianClearance: null, painLimitations: null };
  stepIndex = 0; showScreen("hero");
});
$("btn-checkout").addEventListener("click", startCheckout);
$("btn-ics").addEventListener("click", downloadIcs);
$("btn-pdf").addEventListener("click", downloadPdf);
$("btn-copy-link").addEventListener("click", copyLink);
$("btn-status-home").addEventListener("click", function(){ showScreen("hero"); });
$("btn-status-retry").addEventListener("click", function(){
  var stored = storageGet(STORAGE_ORDER) || {};
  var token = currentToken || stored.accessToken;
  if (currentOrderId && currentDownloadSig) fetchSignedPlan(currentOrderId, currentDownloadSig);
  else if (currentOrderId || stored.orderId) pollOrder(currentOrderId || stored.orderId, token, 0);
  else if (token) fetchPlan(token);
});
document.querySelectorAll("[data-legal]").forEach(function(b){
  b.addEventListener("click", function(){ openLegal(b.getAttribute("data-legal")); });
});
$("btn-legal-close").addEventListener("click", function(){
  var d = $("legal-dialog");
  if (typeof d.close === "function") d.close(); else d.removeAttribute("open");
});

/* Printing needs every session open, then the screen goes back as it was. */
var openedForPrint = [];
function openAllSessions(){
  /* No reset here: the print button opens them, then beforeprint fires again. */
  document.querySelectorAll("#screen-plan details.session").forEach(function(d){
    if (!d.open){ d.open = true; openedForPrint.push(d); }
  });
}
function closePrintedSessions(){
  openedForPrint.forEach(function(d){ d.open = false; });
  openedForPrint = [];
}
$("btn-print").addEventListener("click", function(){ openAllSessions(); window.print(); });
window.addEventListener("beforeprint", openAllSessions);
window.addEventListener("afterprint", closePrintedSessions);

route();
