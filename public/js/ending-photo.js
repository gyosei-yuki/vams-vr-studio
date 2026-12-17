// ==========================================================
// VAMS ENDING PHOTO（照明ダウン ＆ スクリーン前・記念撮影演出）
// ==========================================================
(function () {
  const CONFIG = {
    dimDurationMs: 2500, // 照明をスッと落とす時間（2.5秒）
    gatherWaitSec: 12, // 集合を待つ時間（12秒後からカウントダウン）
    countdownSec: 5, // 撮影カウントダウン（5秒）
    autoRestoreSec: 45, // 45秒経過で自動的に元の明るさへ戻す（0なら手動復帰のみ）
    // 暗転後の明るさ（アバターがシルエットになりすぎない程度に残す）
    dimAmbient: 0.32,
    dimCenterPoint: 0.18,
    dimPortalPoint: 0.45,
  };

  let isRunning = false;
  let elapsed = 0;
  let timerId = null;
  let fadeRafId = null;
  let photoTaken = false;
  let savedLights = [];
  let audioCtx = null;

  // ----------------------------------------------------------
  // Web Audio API 効果音（カウントダウンピッ＆シャッター音）
  // ----------------------------------------------------------
  function ensureAudio() {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === "suspended") audioCtx.resume();
  }

  function playBeep(freq = 660) {
    try {
      ensureAudio();
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.13);
    } catch (e) {}
  }

  function playShutterSe() {
    try {
      ensureAudio();
      const now = audioCtx.currentTime;
      const bufSize = Math.floor(audioCtx.sampleRate * 0.16);
      const buf = audioCtx.createBuffer(1, bufSize, audioCtx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufSize, 1.4);
      }
      const noise = audioCtx.createBufferSource();
      noise.buffer = buf;
      const gain = audioCtx.createGain();
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      noise.connect(gain);
      gain.connect(audioCtx.destination);
      noise.start(now);
    } catch (e) {}
  }

  // ----------------------------------------------------------
  // HTML オーバーレイUI（案内バナー・カウントダウン・フラッシュ）
  // ----------------------------------------------------------
  function createOverlayUI() {
    if (!document.getElementById("ed-photo-banner")) {
      const banner = document.createElement("div");
      banner.id = "ed-photo-banner";
      Object.assign(banner.style, {
        position: "fixed",
        top: "16px",
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: "10005",
        background: "rgba(11, 13, 28, 0.92)",
        border: "2px solid #c084fc",
        borderRadius: "30px",
        padding: "10px 24px",
        color: "#fff",
        fontFamily: "sans-serif",
        fontSize: "15px",
        fontWeight: "bold",
        textAlign: "center",
        boxShadow: "0 0 24px rgba(192, 132, 252, 0.45)",
        display: "none",
        pointerEvents: "none",
        whiteSpace: "nowrap",
      });
      document.body.appendChild(banner);
    }

    if (!document.getElementById("ed-photo-countdown")) {
      const cd = document.createElement("div");
      cd.id = "ed-photo-countdown";
      Object.assign(cd.style, {
        position: "fixed",
        top: "24%",
        left: "50%",
        transform: "translate(-50%, -50%)",
        zIndex: "10006",
        color: "#fff",
        fontFamily: "sans-serif",
        fontSize: "64px",
        fontWeight: "bold",
        textShadow: "0 0 22px #c084fc, 0 4px 12px rgba(0,0,0,0.9)",
        display: "none",
        pointerEvents: "none",
        textAlign: "center",
      });
      document.body.appendChild(cd);
    }

    if (!document.getElementById("ed-flash-overlay")) {
      const flash = document.createElement("div");
      flash.id = "ed-flash-overlay";
      Object.assign(flash.style, {
        position: "fixed",
        inset: "0",
        zIndex: "25000",
        background: "#ffffff",
        opacity: "0",
        pointerEvents: "none",
        transition: "opacity 0.65s ease-out",
      });
      document.body.appendChild(flash);
    }
  }

  function updateBannerText() {
    const banner = document.getElementById("ed-photo-banner");
    if (!banner || !isRunning) return;
    const isZh = typeof currentLang !== "undefined" && currentLang === "zh";

    if (elapsed < CONFIG.gatherWaitSec) {
      banner.textContent = isZh
        ? "📸 ENDING 記念合照！請大家往舞台大螢幕前集合～"
        : "📸 エンディング記念撮影！ステージのスクリーン前に集合してね〜";
    } else if (elapsed < CONFIG.gatherWaitSec + CONFIG.countdownSec) {
      banner.textContent = isZh
        ? "✨ 準備好囉！3、2、1... 記得按下截圖鍵！"
        : "✨ 撮影カウントダウン！そのまま画面を見てハイチーズ！";
    } else {
      banner.textContent = isZh
        ? "💜 謝謝大家的參與！歡迎自由截圖留念！"
        : "💜 今日はありがとう！スクショは後ほど共有します！";
    }
  }

  // ----------------------------------------------------------
  // 照明の滑らかなフェード（暗転・復帰）
  // ----------------------------------------------------------
  function captureOriginalLights() {
    const lights = document.querySelectorAll("a-scene > a-light");
    savedLights = [];
    lights.forEach((el) => {
      const type = el.getAttribute("type") || "point";
      const rawIntensity = parseFloat(el.getAttribute("intensity"));
      const orig = Number.isFinite(rawIntensity) ? rawIntensity : 1.0;
      const color = (el.getAttribute("color") || "").toLowerCase();

      let target = CONFIG.dimCenterPoint;
      if (type === "ambient") {
        target = CONFIG.dimAmbient;
      } else if (color.includes("ff5500")) {
        target = CONFIG.dimPortalPoint;
      }

      savedLights.push({ el, orig, target });
    });
  }

  function fadeLights(toDim, durationMs) {
    if (fadeRafId) cancelAnimationFrame(fadeRafId);
    const startTime = performance.now();
    const starts = savedLights.map((item) => {
      const v = parseFloat(item.el.getAttribute("intensity"));
      return Number.isFinite(v) ? v : item.orig;
    });

    const step = (now) => {
      const t = Math.min((now - startTime) / durationMs, 1);
      // easeInOutQuad
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

      savedLights.forEach((item, idx) => {
        const dest = toDim ? item.target : item.orig;
        const val = starts[idx] + (dest - starts[idx]) * eased;
        item.el.setAttribute("intensity", val.toFixed(3));
      });

      if (t < 1) {
        fadeRafId = requestAnimationFrame(step);
      } else {
        fadeRafId = null;
      }
    };

    fadeRafId = requestAnimationFrame(step);
  }

  // ステージ前の撮影エリアを明るく照らすライト＆床リングを生成
  function addPhotoSpotlight() {
    removePhotoSpotlight();
    const scene = document.querySelector("a-scene");
    if (!scene) return;

    const root = document.createElement("a-entity");
    root.id = "ed-photo-spotlight-root";

    // 上からステージ前を照らす強い白色ライト（アバターを明るくする）
    const light = document.createElement("a-light");
    light.setAttribute("type", "point");
    light.setAttribute("position", "0 7 -4.5");
    light.setAttribute("color", "#fff8e7");
    light.setAttribute("intensity", "2.6");
    light.setAttribute("distance", "22");
    root.appendChild(light);

    // 床にうっすら光る撮影ステージ（スポットが当たっている感）
    const glowFloor = document.createElement("a-circle");
    glowFloor.setAttribute("rotation", "-90 0 0");
    glowFloor.setAttribute("position", "0 0.02 -5.5");
    glowFloor.setAttribute("radius", "5.5");
    glowFloor.setAttribute(
      "material",
      "color: #fff8e7; emissive: #ffe8a3; emissiveIntensity: 0.45; transparent: true; opacity: 0.28; shader: flat",
    );
    root.appendChild(glowFloor);

    // 集合場所の目印リング（外周）
    const ring = document.createElement("a-ring");
    ring.setAttribute("rotation", "-90 0 0");
    ring.setAttribute("position", "0 0.03 -5.5");
    ring.setAttribute("radius-inner", "5.3");
    ring.setAttribute("radius-outer", "5.55");
    ring.setAttribute(
      "material",
      "color: #ffd166; emissive: #ffd166; emissiveIntensity: 1.8; shader: flat",
    );
    root.appendChild(ring);

    scene.appendChild(root);
  }

  function removePhotoSpotlight() {
    const root = document.getElementById("ed-photo-spotlight-root");
    if (root) root.remove();
  }

  // ----------------------------------------------------------
  // 管理人ボタンの見た目更新
  // ----------------------------------------------------------
  function updateAdminButton() {
    const btn = document.getElementById("btn-ed-photo");
    if (!btn) return;
    if (isRunning) {
      btn.textContent = "💡 照明戻す";
      btn.style.background = "#e2e8f0";
      btn.style.color = "#0b0d17";
    } else {
      btn.textContent = "📸 ED撮影";
      btn.style.background = "#c084fc";
      btn.style.color = "#0b0d17";
    }
  }

  // ----------------------------------------------------------
  // ED撮影 開始・停止
  // ----------------------------------------------------------
  window.startEndingPhoto = function (broadcast = true) {
    if (isRunning) return;
    isRunning = true;
    elapsed = 0;
    photoTaken = false;

    createOverlayUI();
    captureOriginalLights();

    const scene = document.querySelector("a-scene");
    if (scene) scene.setAttribute("background", "color: #05060c");

    fadeLights(true, CONFIG.dimDurationMs);
    addPhotoSpotlight();

    const banner = document.getElementById("ed-photo-banner");
    if (banner) banner.style.display = "block";
    updateBannerText();
    updateAdminButton();

    if (
      broadcast &&
      window.NAF &&
      NAF.connection &&
      NAF.connection.isConnected()
    ) {
      NAF.connection.broadcastData("ed-photo-start", { ts: Date.now() });
    }

    timerId = setInterval(() => {
      elapsed++;
      updateBannerText();

      const cdEl = document.getElementById("ed-photo-countdown");
      const snapSec = CONFIG.gatherWaitSec + CONFIG.countdownSec;

      if (elapsed >= CONFIG.gatherWaitSec && elapsed < snapSec) {
        const remain = snapSec - elapsed;
        if (cdEl) {
          cdEl.style.display = "block";
          cdEl.textContent = `📸 ${remain}`;
        }
        playBeep(remain === 1 ? 880 : 660);
      } else if (elapsed === snapSec && !photoTaken) {
        photoTaken = true;
        if (cdEl) {
          cdEl.textContent = "✨ CHEESE! ✨";
          setTimeout(() => {
            cdEl.style.display = "none";
          }, 1600);
        }
        playShutterSe();
        const flash = document.getElementById("ed-flash-overlay");
        if (flash) {
          flash.style.opacity = "0.9";
          setTimeout(() => {
            flash.style.opacity = "0";
          }, 80);
        }
      }

      if (CONFIG.autoRestoreSec > 0 && elapsed >= CONFIG.autoRestoreSec) {
        window.stopEndingPhoto(false);
      }
    }, 1000);
  };

  window.stopEndingPhoto = function (broadcast = true) {
    if (!isRunning) return;
    isRunning = false;

    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }

    const banner = document.getElementById("ed-photo-banner");
    const cdEl = document.getElementById("ed-photo-countdown");
    if (banner) banner.style.display = "none";
    if (cdEl) cdEl.style.display = "none";

    const scene = document.querySelector("a-scene");
    if (scene) scene.setAttribute("background", "color: #0b0d17");

    fadeLights(false, 2000);
    removePhotoSpotlight();
    updateAdminButton();

    if (
      broadcast &&
      window.NAF &&
      NAF.connection &&
      NAF.connection.isConnected()
    ) {
      NAF.connection.broadcastData("ed-photo-stop", { ts: Date.now() });
    }
  };

  // ----------------------------------------------------------
  // 管理人HUDボタン追加 ＆ NAF同期チャネル登録
  // ----------------------------------------------------------
  window.addEventListener("DOMContentLoaded", () => {
    const hud = document.getElementById("radio-hud");
    if (hud) {
      const btn = document.createElement("button");
      btn.id = "btn-ed-photo";
      btn.textContent = "📸 ED撮影";
      Object.assign(btn.style, {
        background: "#c084fc",
        color: "#0b0d17",
        border: "none",
        borderRadius: "4px",
        padding: "6px 10px",
        fontWeight: "bold",
        cursor: "pointer",
      });
      btn.onclick = () => {
        if (isRunning) {
          window.stopEndingPhoto(true);
        } else {
          window.startEndingPhoto(true);
        }
      };
      hud.insertBefore(btn, hud.lastElementChild);
    }

    const registerEdChannels = () => {
      NAF.connection.subscribeToDataChannel("ed-photo-start", () => {
        window.startEndingPhoto(false);
      });
      NAF.connection.subscribeToDataChannel("ed-photo-stop", () => {
        window.stopEndingPhoto(false);
      });
    };

    if (window.NAF && NAF.connection && NAF.connection.isConnected()) {
      registerEdChannels();
    } else {
      document.body.addEventListener("connected", registerEdChannels);
    }
  });
})();
