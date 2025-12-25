/*
  Korean Basics PWA - Final
  - Premium UI
  - Bilingual help (FR+EN) with toggle
  - Hangul tap-to-speak + syllable builder
  - Practice quizzes (Hangul + syllables + words)
  - Review queue (simple SRS) stored locally
  - Offline via service worker
*/

const $main = document.getElementById("main");
const $subtitle = document.getElementById("subtitle");
const $tabs = Array.from(document.querySelectorAll(".tab"));
const $btnSettings = document.getElementById("btnSettings");
const $modalBackdrop = document.getElementById("modalBackdrop");
const $modal = document.getElementById("modal");

const STORE = "kb_final_v1";
const DEFAULTS = {
  langMode: "both", // both | fr | en
  dailyTarget: 12,
  ttsRate: 0.9,
  progress: {
    // itemId -> {ease, intervalDays, dueTs, lastGrade}
  }
};

let data = null;
let state = {
  tab: "home",
  langMode: "both",
  dailyTarget: 12,
  ttsRate: 0.9,
  chosen: { L: null, V: null },
  sessionDone: 0
};

function loadStore(){
  try {
    const raw = JSON.parse(localStorage.getItem(STORE) || "{}");
    return { ...DEFAULTS, ...raw, progress: { ...(DEFAULTS.progress), ...(raw.progress||{}) } };
  } catch {
    return structuredClone(DEFAULTS);
  }
}
function saveStore(store){ localStorage.setItem(STORE, JSON.stringify(store)); }

let store = loadStore();

function h(tag, attrs={}, ...children){
  const el = document.createElement(tag);
  for(const [k,v] of Object.entries(attrs)){
    if(k==="class") el.className = v;
    else if(k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if(v!=null) el.setAttribute(k, v);
  }
  for(const c of children){
    if(c==null) continue;
    el.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
  }
  return el;
}

function toast(msg){
  const t = h("div",{class:"toast"}, msg);
  document.body.appendChild(t);
  setTimeout(()=>t.remove(), 1600);
}

function now(){ return Date.now(); }

/* ---- TTS ---- */
function speak(text){
  if(!("speechSynthesis" in window)) { toast("TTS not supported."); return; }
  const u = new SpeechSynthesisUtterance(text);
  u.lang = data?.meta?.tts_lang || "ko-KR";
  u.rate = state.ttsRate || 0.9;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(u);
}

/* ---- Minimal SRS (SM-2 inspired) ----
   grade: 0 (again) / 3 (ok) / 5 (easy)
*/
function getItem(itemId){
  return store.progress[itemId] || { ease: 2.2, intervalDays: 0, dueTs: 0, lastGrade: 0 };
}
function isDue(itemId){
  const it = getItem(itemId);
  return !it.dueTs || it.dueTs <= now();
}
function schedule(itemId, grade){
  const it = getItem(itemId);
  let ease = it.ease;
  let interval = it.intervalDays;

  if(grade < 3){
    interval = 0.5; // 12 hours
    // keep ease
  }else{
    // update ease
    ease = Math.max(1.3, ease + (0.1 - (5-grade)*(0.08 + (5-grade)*0.02)));
    if(interval < 1) interval = 1;
    else if(interval < 3) interval = 3;
    else interval = Math.round(interval * ease);
  }

  it.ease = ease;
  it.intervalDays = interval;
  it.lastGrade = grade;
  it.dueTs = now() + interval*24*60*60*1000;

  store.progress[itemId] = it;
  saveStore(store);
}

/* ---- Hangul composition (CV only; batchim later) ---- */
const CHOSEONG = ["ㄱ","ㄲ","ㄴ","ㄷ","ㄸ","ㄹ","ㅁ","ㅂ","ㅃ","ㅅ","ㅆ","ㅇ","ㅈ","ㅉ","ㅊ","ㅋ","ㅌ","ㅍ","ㅎ"];
const JUNGSEONG = ["ㅏ","ㅐ","ㅑ","ㅒ","ㅓ","ㅔ","ㅕ","ㅖ","ㅗ","ㅘ","ㅙ","ㅚ","ㅛ","ㅜ","ㅝ","ㅞ","ㅟ","ㅠ","ㅡ","ㅢ","ㅣ"];
function syllable(L, V){
  const LIndex = CHOSEONG.indexOf(L);
  const VIndex = JUNGSEONG.indexOf(V);
  if(LIndex<0 || VIndex<0) return "";
  const code = 0xAC00 + (LIndex*21 + VIndex)*28;
  return String.fromCharCode(code);
}

/* ---- Language lines ---- */
function langLines(obj){
  const lines = [];
  if(state.langMode==="both" || state.langMode==="fr"){
    if(obj.fr) lines.push(h("div",{class:"small"}, "FR: " + obj.fr));
  }
  if(state.langMode==="both" || state.langMode==="en"){
    if(obj.en) lines.push(h("div",{class:"small"}, "EN: " + obj.en));
  }
  return lines;
}

/* ---- UI: Cards ---- */
function card(title, meta, ...children){
  return h("div",{class:"card"},
    h("div",{class:"cardHeader"},
      h("div",{},
        h("div",{class:"hTitle"}, title),
        meta ? h("div",{class:"hMeta"}, meta) : null
      )
    ),
    ...children
  );
}
function badge(text){ return h("span",{class:"badge"}, text); }

function progressRing(done, target){
  const pct = target<=0 ? 0 : Math.max(0, Math.min(1, done/target));
  const deg = Math.round(pct*360);
  const outer = h("div",{class:"progressRing", style:`--deg:${deg}deg`},
    h("div",{class:"progressInner"}, `${Math.round(pct*100)}%`)
  );
  return outer;
}

/* ---- Tabs ---- */
function setTab(tab){
  state.tab = tab;
  $tabs.forEach(t=>t.classList.toggle("active", t.dataset.tab===tab));
  render();
}

/* ---- Modal (settings) ---- */
function openModal(title, ...body){
  $modal.innerHTML = "";
  $modal.appendChild(h("div",{class:"row", style:"justify-content:space-between"},
    h("div",{class:"hTitle"}, title),
    h("button",{class:"btn secondary", onClick:closeModal},"Close")
  ));
  $modal.appendChild(h("div",{class:"divider"}));
  body.forEach(b=> $modal.appendChild(b));
  $modalBackdrop.classList.remove("hidden");
  $modal.classList.remove("hidden");
}
function closeModal(){
  $modalBackdrop.classList.add("hidden");
  $modal.classList.add("hidden");
}
$modalBackdrop.addEventListener("click", closeModal);

/* ---- Screens ---- */
function render(){
  $main.innerHTML = "";

  if(state.tab==="home") renderHome();
  if(state.tab==="learn") renderLearn();
  if(state.tab==="practice") renderPractice();
  if(state.tab==="review") renderReview();
}

function renderHome(){
  const dueCount = countDueItems();
  const done = state.sessionDone;
  const target = state.dailyTarget;

  $main.appendChild(card(
    "Today",
    "A short daily routine (10–15 min)",
    h("div",{class:"row", style:"justify-content:space-between"},
      h("div",{},
        h("div",{class:"bigKo"}, "오늘"),
        h("div",{class:"small"}, state.langMode==="fr" ? "FR: aujourd’hui" : "EN: today")
      ),
      progressRing(done, target)
    ),
    h("div",{class:"divider"}),
    h("div",{class:"row"},
      badge(`Due: ${dueCount}`),
      badge(`Done: ${done}/${target}`),
      h("button",{class:"btn secondary", onClick:()=>setTab("review")}, "Go to Review")
    )
  ));

  $main.appendChild(card(
    "Start",
    "Tap-to-speak + first Hangul steps",
    h("div",{class:"row"},
      h("button",{class:"btn", onClick:()=>{ setTab("learn"); scrollToSection("hangul"); }}, "Hangul (Letters)"),
      h("button",{class:"btn secondary", onClick:()=>{ setTab("learn"); scrollToSection("compose"); }}, "Build Syllables"),
      h("button",{class:"btn secondary", onClick:()=>{ setTab("learn"); scrollToSection("words"); }}, "Words"),
      h("button",{class:"btn secondary", onClick:()=>{ setTab("learn"); scrollToSection("phrases"); }}, "Phrases")
    ),
    h("div",{class:"small"},
      "Tip: iPhone Safari → Share → Add to Home Screen (install like an app)."
    )
  ));

  $main.appendChild(card(
    "Quick Practice",
    "3-min mini test",
    h("div",{class:"row"},
      h("button",{class:"btn good", onClick:()=>startQuiz("hangul")}, "Hangul Quiz"),
      h("button",{class:"btn good", onClick:()=>startQuiz("syllable")}, "Syllable Quiz"),
      h("button",{class:"btn good", onClick:()=>startQuiz("word")}, "Word Quiz")
    ),
    h("div",{class:"small"},
      "Quizzes adapt using your local review schedule (SRS)."
    )
  ));
}

function scrollToSection(id){
  setTimeout(()=>{
    const el = document.getElementById(id);
    if(el) el.scrollIntoView({behavior:"smooth", block:"start"});
  }, 50);
}

function renderLearn(){
  // Curriculum overview
  $main.appendChild(card(
    "Curriculum",
    "Follow week by week. Keep it simple.",
    ...data.curriculum.map(week=>{
      return h("div",{class:"card", style:"margin:10px 0; box-shadow:none; background:rgba(15,23,48,.35)"},
        h("div",{class:"row", style:"justify-content:space-between"},
          h("div",{class:"hTitle"}, titleByLang(week.title)),
          badge(week.id.toUpperCase())
        ),
        h("div",{class:"small"}, "Lessons: " + week.lessons.length),
        h("div",{class:"divider"}),
        ...week.lessons.map(ls=>{
          return h("div",{class:"row", style:"justify-content:space-between; margin:6px 0"},
            h("div",{},
              h("div",{style:"font-weight:800"}, titleByLang(ls.title)),
              h("div",{class:"small"}, titleByLang(ls.targets))
            ),
            h("button",{class:"btn secondary", onClick:()=>jumpLesson(ls.type)}, "Open")
          );
        })
      );
    })
  ));

  // Hangul
  $main.appendChild(h("div",{id:"hangul"}));
  $main.appendChild(card(
    "Hangul: Core Consonants",
    "Tap a letter to hear it",
    h("div",{class:"grid"},
      ...data.hangul.consonants_core.map(c=>{
        return h("button",{class:"kbtn", onClick:()=>{ speak(c.k); touchDone("h:"+c.k); openLetterInfo(c); }},
          h("div",{style:"font-size:28px;font-weight:900"}, c.k),
          h("div",{class:"small"}, c.r)
        );
      })
    ),
    h("div",{class:"small"},"Repeat: listen → say it → tap again.")
  ));

  $main.appendChild(card(
    "Hangul: Core Vowels",
    "Tap a vowel to hear it",
    h("div",{class:"grid"},
      ...data.hangul.vowels_core.map(v=>{
        return h("button",{class:"kbtn", onClick:()=>{ speak(v.k); touchDone("h:"+v.k); openLetterInfo(v); }},
          h("div",{style:"font-size:28px;font-weight:900"}, v.k),
          h("div",{class:"small"}, v.r)
        );
      })
    )
  ));

  // Compose
  $main.appendChild(h("div",{id:"compose"}));
  $main.appendChild(card(
    "Build a Syllable (CV)",
    "Choose consonant + vowel → tap Play",
    h("div",{class:"row"},
      badge("Consonant"),
      selectEl(data.hangul.consonants_core.map(x=>x.k), state.chosen.L, (v)=>{ state.chosen.L=v; render(); }),
      badge("Vowel"),
      selectEl(data.hangul.vowels_core.map(x=>x.k), state.chosen.V, (v)=>{ state.chosen.V=v; render(); }),
      h("button",{class:"btn", onClick:()=>{ const s = syllable(state.chosen.L, state.chosen.V); if(s){ speak(s); touchDone("s:"+s); } }}, "Play")
    ),
    h("div",{class:"divider"}),
    h("div",{class:"row", style:"justify-content:space-between"},
      h("div",{class:"bigKo"}, syllable(state.chosen.L, state.chosen.V) || "—"),
      h("button",{class:"btn secondary", onClick:()=>{ randomSyllable(); }}, "Random")
    ),
    h("div",{class:"small"},
      state.langMode==="fr"
      ? "FR: Objectif = lire 20 syllabes simples (가/나/다…)."
      : "EN: Goal = read 20 simple syllables (가/나/다…)."
    )
  ));

  // Words
  $main.appendChild(h("div",{id:"words"}));
  $main.appendChild(card(
    "Words (Starter Pack)",
    "Tap Play to hear the word",
    ...data.study.words.map(w=> wordCard(w))
  ));

  // Phrases + Patterns
  $main.appendChild(h("div",{id:"phrases"}));
  $main.appendChild(card(
    "Phrases (Survival)",
    "Memorize 5 and reuse daily",
    ...data.study.phrases.map(p=> phraseCard(p))
  ));

  // Pronunciation rules
  if(data.pronunciation && Array.isArray(data.pronunciation)){
    $main.appendChild(card(
      "Pronunciation Rules",
      "Read this slowly and replay the examples",
      ...data.pronunciation.map(r=>{
        return h("div",{class:"card", style:"margin:10px 0; box-shadow:none; background:rgba(15,23,48,.35)"},
          h("div",{class:"row", style:"justify-content:space-between"},
            h("div",{},
              h("div",{style:"font-weight:900; font-size:18px"}, titleByLang(r.title)),
              h("div",{class:"small"}, state.langMode==="fr" ? ("FR: " + (r.fr||"")) : ("EN: " + (r.en||""))
            ),
            h("div",{class:"row"},
              ...(r.examples||[]).slice(0,3).map(ex=>h("button",{class:"btn secondary", onClick:()=>speak(ex)}, ex))
            )
          ),
          h("div",{class:"divider"}),
          ...langLines(r)
        );
      })
    ));
  }

  // Batchim (final consonant) practice
  if(data.batchim && data.batchim.sets){
    $main.appendChild(card(
      "Batchim (받침)",
      "Tap examples to hear final sounds",
      h("div",{class:"small"}, (state.langMode==="fr" ? ("FR: " + (data.batchim.notes_fr||"")) : ("EN: " + (data.batchim.notes_en||"")))),
      h("div",{class:"divider"}),
      ...data.batchim.sets.map(s=>{
        return h("div",{class:"card", style:"margin:10px 0; box-shadow:none; background:rgba(15,23,48,.35)"},
          h("div",{class:"row", style:"justify-content:space-between"},
            h("div",{style:"font-weight:900"}, titleByLang(s.name)),
            badge((s.items||[]).length + " items")
          ),
          h("div",{class:"divider"}),
          h("div",{class:"grid"},
            ...(s.items||[]).map(it=>{
              return h("button",{class:"kbtn", onClick:()=>{ speak(it.ko); touchDone("b:"+it.ko); }},
                h("div",{style:"font-size:26px;font-weight:900"}, it.ko)
              );
            })
          )
        );
      })
    ));
  }



  $main.appendChild(card(
    "Sentence Patterns",
    "Swap ___ to create many sentences",
    ...data.study.patterns.map(pt=> patternCard(pt))
  ));
}

function titleByLang(obj){
  if(!obj) return "";
  if(state.langMode==="fr") return obj.fr || obj.en || "";
  if(state.langMode==="en") return obj.en || obj.fr || "";
  // both: show EN by default
  return obj.en || obj.fr || "";
}

function jumpLesson(type){
  if(type==="hangul") scrollToSection("hangul");
  else if(type==="compose") scrollToSection("compose");
  else if(type==="words") scrollToSection("words");
  else if(type==="phrases") scrollToSection("phrases");
  else if(type==="batchim") { /* rendered after phrases; scroll near phrases */ scrollToSection("phrases"); }
  else if(type==="rules") { scrollToSection("phrases"); }
  else if(type==="practice") { setTab("practice"); }
  else scrollToSection("hangul");
}

function selectEl(options, selected, onChange){
  const sel = h("select",{onChange:(e)=>onChange(e.target.value)});
  sel.appendChild(h("option",{value:""}, "-"));
  options.forEach(o=>{
    sel.appendChild(h("option",{value:o, selected: selected===o ? "selected":null}, o));
  });
  return sel;
}

function openLetterInfo(item){
  // item has k, r, fr/en
  openModal(
    item.k + " • " + (item.r || ""),
    h("div",{class:"small"},"Tap again to replay audio."),
    h("div",{class:"divider"}),
    ...langLines(item),
    h("div",{class:"divider"}),
    h("div",{class:"row"},
      h("button",{class:"btn", onClick:()=>speak(item.k)},"Play"),
      h("button",{class:"btn secondary", onClick:closeModal},"OK")
    )
  );
}

function wordCard(w){
  const id = "w:"+w.id;
  const due = isDue(id);
  return h("div",{class:"card", style:"margin:10px 0; box-shadow:none; background:rgba(15,23,48,.35)"},
    h("div",{class:"row", style:"justify-content:space-between"},
      h("div",{},
        h("div",{class:"bigKo"}, w.ko),
        h("div",{class:"small"}, w.ro)
      ),
      h("div",{class:"row"},
        badge(due ? "Due" : "Later"),
        h("button",{class:"btn secondary", onClick:()=>speak(w.ko)},"Play")
      )
    ),
    ...langLines(w),
    h("div",{class:"divider"}),
    h("div",{class:"small"},"KO: " + w.ex_ko),
    ...(state.langMode==="both" || state.langMode==="fr" ? [h("div",{class:"small"},"FR: " + w.ex_fr)] : []),
    ...(state.langMode==="both" || state.langMode==="en" ? [h("div",{class:"small"},"EN: " + w.ex_en)] : []),
    h("div",{class:"divider"}),
    srsButtons(id, w.ko)
  );
}

function phraseCard(p){
  const id = "p:"+p.id;
  const due = isDue(id);
  const sample = p.ko.includes("___") ? p.ko.replace("___","물") : p.ko;
  return h("div",{class:"card", style:"margin:10px 0; box-shadow:none; background:rgba(15,23,48,.35)"},
    h("div",{class:"row", style:"justify-content:space-between"},
      h("div",{},
        h("div",{style:"font-weight:900; font-size:20px"}, p.ko),
        h("div",{class:"small"}, due ? "Due now" : "Not due")
      ),
      h("button",{class:"btn secondary", onClick:()=>{ speak(sample); touchDone(id); }},"Play")
    ),
    ...langLines(p),
    ...(p.hint_fr && (state.langMode==="both" || state.langMode==="fr") ? [h("div",{class:"small"},"FR Hint: " + p.hint_fr)] : []),
    ...(p.hint_en && (state.langMode==="both" || state.langMode==="en") ? [h("div",{class:"small"},"EN Hint: " + p.hint_en)] : []),
    h("div",{class:"divider"}),
    srsButtons(id, sample)
  );
}

function patternCard(pt){
  return h("div",{class:"card", style:"margin:10px 0; box-shadow:none; background:rgba(15,23,48,.35)"},
    h("div",{class:"row", style:"justify-content:space-between"},
      h("div",{},
        h("div",{style:"font-weight:900; font-size:20px"}, pt.pattern),
        h("div",{class:"small"},"Tap to hear an example.")
      ),
      h("button",{class:"btn secondary", onClick:()=>speak(pt.pattern.replace("___","학생"))},"Play")
    ),
    ...langLines(pt),
    h("div",{class:"divider"}),
    h("div",{class:"small"},"Examples:"),
    ...pt.examples.map(ex=>{
      return h("div",{class:"card", style:"margin:8px 0; box-shadow:none; background:rgba(10,14,30,.55)"},
        h("div",{class:"row", style:"justify-content:space-between"},
          h("div",{style:"font-weight:900"}, ex.ko),
          h("button",{class:"btn secondary", onClick:()=>speak(ex.ko)},"Play")
        ),
        ...(state.langMode==="both" || state.langMode==="fr" ? [h("div",{class:"small"},"FR: " + ex.fr)] : []),
        ...(state.langMode==="both" || state.langMode==="en" ? [h("div",{class:"small"},"EN: " + ex.en)] : [])
      );
    })
  );
}

function srsButtons(itemId, speakText){
  return h("div",{class:"row"},
    h("button",{class:"btn danger", onClick:()=>{ schedule(itemId,0); touchDone(itemId); toast("Scheduled: again"); }}, state.langMode==="fr" ? "Encore" : "Again"),
    h("button",{class:"btn warn", onClick:()=>{ schedule(itemId,3); touchDone(itemId); toast("Scheduled: ok"); }}, "OK"),
    h("button",{class:"btn good", onClick:()=>{ schedule(itemId,5); touchDone(itemId); toast("Scheduled: easy"); }}, state.langMode==="fr" ? "Facile" : "Easy"),
    h("button",{class:"btn secondary", onClick:()=>speak(speakText)},"Play")
  );
}

function randomSyllable(){
  const L = data.hangul.consonants_core[Math.floor(Math.random()*data.hangul.consonants_core.length)].k;
  const V = data.hangul.vowels_core[Math.floor(Math.random()*data.hangul.vowels_core.length)].k;
  state.chosen.L = L; state.chosen.V = V;
  render();
}

/* ---- Practice / Quizzes ---- */
let activeQuiz = null;

function renderPractice(){
  $main.appendChild(card(
    "Practice",
    "Short quizzes. Keep them frequent.",
    h("div",{class:"row"},
      h("button",{class:"btn good", onClick:()=>startQuiz("hangul")}, "Hangul Quiz"),
      h("button",{class:"btn good", onClick:()=>startQuiz("syllable")}, "Syllable Quiz"),
      h("button",{class:"btn good", onClick:()=>startQuiz("word")}, "Word Quiz")
    ),
    h("div",{class:"small"},
      state.langMode==="fr" ? "FR: Fais 5 questions par jour." : "EN: Do 5 questions per day."
    )
  ));

  if(activeQuiz){
    $main.appendChild(renderQuizCard());
  }else{
    $main.appendChild(card(
      "How to practice",
      "Simple routine",
      h("div",{class:"small"},
        state.langMode==="fr"
        ? "1) Écoute 10 lettres • 2) Lis 10 syllabes • 3) Apprends 5 mots • 4) Fais un mini quiz."
        : "1) Listen to 10 letters • 2) Read 10 syllables • 3) Learn 5 words • 4) Take a mini quiz."
      )
    ));
  }
}

function startQuiz(type){
  activeQuiz = makeQuiz(type);
  setTab("practice");
}

function makeQuiz(type){
  // Choose items with due priority
  const q = { type, idx:0, score:0, total:5, current:null, choices:[] };
  q.next = () => {
    q.current = makeQuestion(type);
    q.idx++;
    return q.current;
  };
  q.next();
  return q;
}

function pickN(arr, n){
  const a = arr.slice();
  for(let i=a.length-1;i>0;i--){
    const j = Math.floor(Math.random()*(i+1));
    [a[i],a[j]] = [a[j],a[i]];
  }
  return a.slice(0,n);
}

function makeQuestion(type){
  if(type==="hangul"){
    // Show a letter, ask to pick romanization
    const pool = [...data.hangul.consonants_core, ...data.hangul.vowels_core];
    const item = pool[Math.floor(Math.random()*pool.length)];
    const correct = item.r || item.k;
    const wrongs = pickN(pool.filter(x=>x.k!==item.k).map(x=>x.r||x.k), 3);
    const choices = pickN([correct, ...wrongs], 4);
    return { prompt:item.k, speakText:item.k, correct, choices, itemId:"h:"+item.k, explain:item };
  }

  if(type==="syllable"){
    // Build random syllable; ask which syllable matches
    const L = data.hangul.consonants_core[Math.floor(Math.random()*data.hangul.consonants_core.length)].k;
    const V = data.hangul.vowels_core[Math.floor(Math.random()*data.hangul.vowels_core.length)].k;
    const s = syllable(L,V);
    const distractors = [];
    while(distractors.length<3){
      const L2 = data.hangul.consonants_core[Math.floor(Math.random()*data.hangul.consonants_core.length)].k;
      const V2 = data.hangul.vowels_core[Math.floor(Math.random()*data.hangul.vowels_core.length)].k;
      const d = syllable(L2,V2);
      if(d && d!==s && !distractors.includes(d)) distractors.push(d);
    }
    const choices = pickN([s, ...distractors], 4);
    // prompt: show "L + V" and ask to pick syllable
    return { prompt:`${L} + ${V}`, speakText:s, correct:s, choices, itemId:"s:"+s, explain:{en:"Choose the correct syllable.", fr:"Choisis la syllabe correcte."} };
  }

  // word
  const pool = data.study.words;
  // prioritize due
  const duePool = pool.filter(w=>isDue("w:"+w.id));
  const item = (duePool.length ? duePool : pool)[Math.floor(Math.random()* (duePool.length ? duePool.length : pool.length))];
  const correct = item.en || item.fr;
  // choices from meanings (EN)
  const choicesPool = pool.filter(x=>x.id!==item.id).map(x=>x.en || x.fr);
  const choices = pickN([correct, ...pickN(choicesPool, 3)], 4);
  return { prompt:item.ko, speakText:item.ko, correct, choices, itemId:"w:"+item.id, explain:item };
}

function renderQuizCard(){
  const q = activeQuiz;
  const cur = q.current;

  const header = h("div",{class:"row", style:"justify-content:space-between"},
    h("div",{},
      h("div",{class:"hTitle"}, `${q.type.toUpperCase()} Quiz`),
      h("div",{class:"hMeta"}, `Q ${q.idx}/${q.total} • Score ${q.score}`)
    ),
    h("button",{class:"btn secondary", onClick:()=>{ activeQuiz=null; render(); }},"End")
  );

  const prompt = h("div",{class:"row", style:"justify-content:space-between; align-items:flex-end"},
    h("div",{},
      h("div",{class:"bigKo"}, cur.prompt),
      h("div",{class:"small"}, state.langMode==="fr" ? "FR: touche Play pour écouter" : "EN: tap Play to listen")
    ),
    h("button",{class:"btn secondary", onClick:()=>speak(cur.speakText)},"Play")
  );

  const choices = h("div",{class:"grid"},
    ...cur.choices.map(ch=>{
      return h("button",{class:"kbtn", onClick:()=>answerQuiz(ch)},
        h("div",{style:"font-weight:900"}, ch)
      );
    })
  );

  return h("div",{class:"card"},
    header,
    h("div",{class:"divider"}),
    prompt,
    h("div",{class:"divider"}),
    choices
  );
}

function answerQuiz(choice){
  const q = activeQuiz;
  const cur = q.current;
  const ok = choice === cur.correct;
  if(ok){
    q.score++;
    schedule(cur.itemId, 5);
    touchDone(cur.itemId);
    toast("Correct ✓");
  }else{
    schedule(cur.itemId, 0);
    touchDone(cur.itemId);
    toast("Incorrect");
  }

  if(q.idx >= q.total){
    const score = q.score;
    activeQuiz = null;
    openModal(
      "Quiz Result",
      h("div",{class:"small"}, `Score: ${score} / ${q.total}`),
      h("div",{class:"divider"}),
      h("button",{class:"btn", onClick:()=>{ closeModal(); render(); }}, "Done")
    );
    return;
  }

  q.next();
  render();
}

/* ---- Review Queue ---- */
function collectDue(){
  const due = [];
  // Hangul letters
  for(const c of data.hangul.consonants_core){
    const id = "h:"+c.k;
    if(isDue(id)) due.push({id, type:"letter", ko:c.k, speakText:c.k, fr:c.fr, en:c.en});
  }
  for(const v of data.hangul.vowels_core){
    const id = "h:"+v.k;
    if(isDue(id)) due.push({id, type:"letter", ko:v.k, speakText:v.k, fr:v.fr, en:v.en});
  }
  // Words
  for(const w of data.study.words){
    const id = "w:"+w.id;
    if(isDue(id)) due.push({id, type:"word", ko:w.ko, speakText:w.ko, fr:w.fr, en:w.en, ro:w.ro});
  }
  // Phrases
  for(const p of data.study.phrases){
    const id = "p:"+p.id;
    if(isDue(id)) due.push({id, type:"phrase", ko:p.ko, speakText: p.ko.includes("___") ? p.ko.replace("___","물") : p.ko, fr:p.fr, en:p.en});
  }

  // Shuffle, but prioritize things never seen (no dueTs)
  due.sort((a,b)=>{
    const aa = getItem(a.id).dueTs ? 1 : 0;
    const bb = getItem(b.id).dueTs ? 1 : 0;
    return aa - bb;
  });

  return due;
}

function countDueItems(){
  return collectDue().length;
}

function renderReview(){
  const due = collectDue();

  $main.appendChild(card(
    "Review",
    "Tap Play, then grade it",
    h("div",{class:"row", style:"justify-content:space-between"},
      h("div",{},
        h("div",{class:"hTitle"}, `Due now: ${due.length}`),
        h("div",{class:"small"},
          state.langMode==="fr" ? "FR: 8–12 éléments par jour suffisent." : "EN: 8–12 items/day is enough."
        )
      ),
      h("button",{class:"btn secondary", onClick:()=>{ resetToday(); render(); }},"Reset Today")
    )
  ));

  if(due.length===0){
    $main.appendChild(card(
      "All done",
      null,
      h("div",{class:"small"}, state.langMode==="fr" ? "FR: Rien à revoir. Reviens demain." : "EN: Nothing due. Come back tomorrow.")
    ));
    return;
  }

  const batch = due.slice(0, Math.min(8, due.length));
  batch.forEach(item=>{
    $main.appendChild(reviewCard(item));
  });
}

function reviewCard(item){
  return h("div",{class:"card", style:"margin:10px 0; box-shadow:none; background:rgba(15,23,48,.35)"},
    h("div",{class:"row", style:"justify-content:space-between"},
      h("div",{},
        h("div",{class:"bigKo"}, item.ko),
        item.ro ? h("div",{class:"small"}, item.ro) : null
      ),
      h("button",{class:"btn secondary", onClick:()=>speak(item.speakText)},"Play")
    ),
    ...langLines(item),
    h("div",{class:"divider"}),
    h("div",{class:"row"},
      h("button",{class:"btn danger", onClick:()=>{ schedule(item.id,0); touchDone(item.id); render(); }} , state.langMode==="fr" ? "Encore" : "Again"),
      h("button",{class:"btn warn", onClick:()=>{ schedule(item.id,3); touchDone(item.id); render(); }} , "OK"),
      h("button",{class:"btn good", onClick:()=>{ schedule(item.id,5); touchDone(item.id); render(); }} , state.langMode==="fr" ? "Facile" : "Easy")
    )
  );
}

/* ---- Daily counter ---- */
function touchDone(itemId){
  // Count unique actions in the session; lightweight heuristic
  state.sessionDone = Math.min(state.dailyTarget, state.sessionDone + 1);
}
function resetToday(){
  state.sessionDone = 0;
}

/* ---- Settings ---- */
function openSettings(){
  const langBtn = (mode, label) => h("button",{
    class: "btn " + (state.langMode===mode ? "" : "secondary"),
    onClick:()=>{ state.langMode=mode; store.langMode=mode; saveStore(store); $subtitle.textContent = subtitleText(); render(); }
  }, label);

  const rate = h("input",{type:"range", min:"0.7", max:"1.1", step:"0.05", value:String(state.ttsRate)});
  rate.addEventListener("input", ()=>{
    state.ttsRate = parseFloat(rate.value);
    store.ttsRate = state.ttsRate; saveStore(store);
  });

  const target = h("input",{type:"number", min:"6", max:"24", value:String(state.dailyTarget)});
  target.addEventListener("change", ()=>{
    const v = Math.max(6, Math.min(24, parseInt(target.value||"12",10)));
    state.dailyTarget = v;
    store.dailyTarget = v; saveStore(store);
    render();
  });

  openModal(
    "Settings",
    h("div",{class:"small"},"Language help"),
    h("div",{class:"row"}, langBtn("both","FR+EN"), langBtn("fr","FR only"), langBtn("en","EN only")),
    h("div",{class:"divider"}),
    h("div",{class:"small"},"Daily target (items)"),
    target,
    h("div",{class:"divider"}),
    h("div",{class:"small"},"TTS speed"),
    rate,
    h("div",{class:"divider"}),
    cardInstallHelp()
  );
}

function cardInstallHelp(){
  return h("div",{},
    h("div",{class:"hTitle"},"Install & Share"),
    h("div",{class:"small"},
      "iPhone: Safari → Share → Add to Home Screen.\n\n" +
      "Share with your friend by hosting this folder on GitHub Pages and sending the URL."
    )
  );
}

/* ---- Init ---- */
async function init(){
  const res = await fetch("./data/content.json");
  data = await res.json();

  state.langMode = store.langMode || data.meta.default_lang_mode || "both";
  state.dailyTarget = store.dailyTarget || 12;
  state.ttsRate = store.ttsRate || 0.9;
  $subtitle.textContent = subtitleText();

  render();
}

function subtitleText(){
  if(state.langMode==="fr") return "Beginner • FR";
  if(state.langMode==="en") return "Beginner • EN";
  return "Beginner • FR+EN";
}

/* Events */
$tabs.forEach(t=> t.addEventListener("click", ()=> setTab(t.dataset.tab)));
$btnSettings.addEventListener("click", openSettings);

/* Service worker */
if("serviceWorker" in navigator){
  window.addEventListener("load", ()=> navigator.serviceWorker.register("./sw.js").catch(()=>{}));
}

init();
