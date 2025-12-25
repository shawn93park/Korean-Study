// ===== 기본 상태 =====
const app = document.getElementById("app");

// GitHub Pages에서 fetch 실패 시 앱이 죽지 않게 방어
async function loadContent() {
  try {
    const res = await fetch("./data/content.json");
    if (!res.ok) throw new Error("content.json not found");
    return await res.json();
  } catch (e) {
    console.error(e);
    return null;
  }
}

function renderHome() {
  app.innerHTML = `
    <div class="container">
      <h1>Korean Basics</h1>
      <p>Tap a letter to hear the sound</p>

      <div class="letters">
        <button onclick="speak('가')">가</button>
        <button onclick="speak('나')">나</button>
        <button onclick="speak('다')">다</button>
      </div>
    </div>
  `;
}

// ===== 음성 =====
function speak(text) {
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "ko-KR";
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(u);
}

// ===== 초기화 =====
(async function init() {
  const content = await loadContent();

  if (!content) {
    app.innerHTML = `
      <div class="container">
        <h1>Error</h1>
        <p>content.json could not be loaded.</p>
      </div>
    `;
    return;
  }

  renderHome();
})();
