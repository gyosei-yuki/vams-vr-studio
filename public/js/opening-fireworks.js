// ==========================================================
// VAMS OPENING FIREWORKS（天井オープン ＆ 花火打ち上げ演出）
// ==========================================================
(function () {
  const CONFIG = {
    totalDuration: 28, // 全体28秒
    fireworksStartSec: 2.5, // 天井が開き始めた2.5秒後から打ち上げ開始
    starmineStartSec: 17, // ★追加：17秒から終盤スターマイン（連射）突入！
    fireworksEndSec: 23, // 23秒まで打ち上げ、その後余韻で天井クローズ
    launchIntervalMs: 800, // 1100 → 800msにしてテンポアップ
    sparksPerBurst: 64, // 38 → 64粒で1発をかなり豪華に
  };

  const PALETTE = [
    ["#ff3b5c", "#ffd166"], // 紅×金
    ["#00ffcc", "#66e0ff"], // ミント×シアン
    ["#ff8844", "#ffffff"], // オレンジ×白
    ["#c084fc", "#f472b6"], // パープル×ピンク
    ["#ffd166", "#ffffff"], // ゴールド×白
  ];

  let isRunning = false;
  let elapsed = 0;
  let timerId = null;
  let launchTimerId = null;
  let rockets = [];
  let sparks = [];
  let flashes = [];
  let stars = [];
  let audioCtx = null;

  // ----------------------------------------------------------
  // Web Audio API 花火効果音（打ち上げヒュー＋爆発ドン）
  // ----------------------------------------------------------
  function ensureAudio() {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === "suspended") audioCtx.resume();
  }

  function playLaunchSe() {
    try {
      ensureAudio();
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.55);
      gain.gain.setValueAtTime(0.03, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.58);
    } catch (e) {}
  }

  function playBurstSe() {
    try {
      ensureAudio();
      const now = audioCtx.currentTime;

      // 低音の「ドン」
      const osc = audioCtx.createOscillator();
      const oscGain = audioCtx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(120 + Math.random() * 25, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.45);
      oscGain.gain.setValueAtTime(0.22, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
      osc.connect(oscGain);
      oscGain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.52);

      // パチパチ弾けるノイズ
      const bufSize = Math.floor(audioCtx.sampleRate * 0.45);
      const buf = audioCtx.createBuffer(1, bufSize, audioCtx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufSize, 1.8);
      }
      const noise = audioCtx.createBufferSource();
      noise.buffer = buf;

      const filter = audioCtx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(1800, now);
      filter.frequency.exponentialRampToValueAtTime(400, now + 0.45);

      const nGain = audioCtx.createGain();
      nGain.gain.setValueAtTime(0.14, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(audioCtx.destination);
      noise.start(now);
    } catch (e) {}
  }

  // ----------------------------------------------------------
  // ルート要素・バナーUI生成
  // ----------------------------------------------------------
  function getOrCreateRoot() {
    let root = document.getElementById("opening-fireworks-root");
    if (!root) {
      const scene = document.querySelector("a-scene");
      if (!scene) return null;
      root = document.createElement("a-entity");
      root.id = "opening-fireworks-root";
      scene.appendChild(root);
    }
    return root;
  }

  function createBanner() {
    if (document.getElementById("op-fireworks-banner")) return;
    const banner = document.createElement("div");
    banner.id = "op-fireworks-banner";
    Object.assign(banner.style, {
      position: "fixed",
      top: "16px",
      left: "50%",
      transform: "translateX(-50%)",
      zIndex: "10005",
      background: "rgba(11, 13, 28, 0.9)",
      border: "2px solid #ffd166",
      borderRadius: "30px",
      padding: "10px 24px",
      color: "#fff",
      fontFamily: "sans-serif",
      fontSize: "15px",
      fontWeight: "bold",
      textAlign: "center",
      boxShadow: "0 0 24px rgba(255, 209, 102, 0.45)",
      display: "none",
      pointerEvents: "none",
      whiteSpace: "nowrap",
    });
    document.body.appendChild(banner);
  }

  function updateBanner() {
    const banner = document.getElementById("op-fireworks-banner");
    if (!banner || !isRunning) return;
    const isZh = typeof currentLang !== "undefined" && currentLang === "zh";

    if (elapsed < CONFIG.fireworksStartSec) {
      banner.textContent = isZh
        ? "✨ VAMS 開幕！屋頂正在打開，請抬頭看看天空..."
        : "✨ VAMS オープニング！天井オープン、上を見上げてね...";
    } else if (elapsed < CONFIG.fireworksEndSec) {
      banner.textContent = isZh
        ? "🎆 WELCOME TO VR AI MUSIC STATION! 歡迎來到音樂空間！"
        : "🎆 WELCOME TO VR AI MUSIC STATION! 開幕花火スタート！";
    } else {
      banner.textContent = isZh
        ? "🎶 節目即將開始，敬請期待！"
        : "🎶 まもなく本編スタート！お楽しみください！";
    }
  }

  // ----------------------------------------------------------
  // 夜空・星空の生成
  // ----------------------------------------------------------
  function buildNightSky(root) {
    stars = [];
    for (let i = 0; i < 90; i++) {
      const star = document.createElement("a-sphere");
      const x = (Math.random() - 0.5) * 60;
      const y = 20 + Math.random() * 20;
      const z = -35 + Math.random() * 55;
      star.setAttribute("position", `${x} ${y} ${z}`);
      star.setAttribute("radius", 0.08 + Math.random() * 0.08);
      star.setAttribute(
        "material",
        "color: #ffffff; emissive: #cceeff; emissiveIntensity: 1.2; shader: flat",
      );
      root.appendChild(star);
      stars.push({
        el: star,
        phase: Math.random() * Math.PI * 2,
        speed: 0.04 + Math.random() * 0.05,
      });
    }
  }

  // ----------------------------------------------------------
  // 花火1発を打ち上げ
  // ----------------------------------------------------------
  function launchRocket() {
    const root = getOrCreateRoot();
    if (!root || !isRunning) return;

    playLaunchSe();

    const colors = PALETTE[Math.floor(Math.random() * PALETTE.length)];
    // ステージ〜アリーナ上空（天井が開いた吹き抜けから見やすい位置）
    // ステージ〜アリーナ上空（少し低めにして迫力アップ）
    const x = (Math.random() - 0.5) * 20;
    const z = -13 + Math.random() * 14;
    const targetY = 15.0 + Math.random() * 5.0; // 16.5〜23.0 → 15.0〜20.0

    const rocket = document.createElement("a-sphere");
    rocket.setAttribute("radius", "0.2"); // 0.14 → 0.2
    rocket.setAttribute(
      "material",
      `color: ${colors[1]}; emissive: ${colors[1]}; emissiveIntensity: 1.6; shader: flat`,
    );
    rocket.object3D.position.set(x, 12.2, z);
    root.appendChild(rocket);

    rockets.push({
      el: rocket,
      x,
      y: 12.2,
      z,
      vy: 0.28 + Math.random() * 0.08,
      targetY,
      colors,
    });
  }

  // ----------------------------------------------------------
  // 花火の爆発（2色球形バースト＋瞬間フラッシュライト）
  // ----------------------------------------------------------
  function explodeFirework(x, y, z, colors) {
    const root = getOrCreateRoot();
    if (!root) return;

    playBurstSe();

    // 周囲を照らす瞬間ライト
    const light = document.createElement("a-light");
    light.setAttribute("type", "point");
    light.setAttribute("position", `${x} ${y} ${z}`);
    light.setAttribute("color", colors[0]);
    light.setAttribute("intensity", "2.6");
    light.setAttribute("distance", "45");
    root.appendChild(light);
    flashes.push({ el: light, life: 0, maxLife: 24 });

    // 火花パーティクル（外側リング＋内側コアの2色構成）
    const count = CONFIG.sparksPerBurst;
    for (let i = 0; i < count; i++) {
      const isCore = i % 3 === 0;
      const col = isCore ? colors[1] : colors[0];

      const spark = document.createElement("a-sphere");
      // 粒を大きくしてクッキリ見せる（0.09/0.12 → 0.16/0.22）
      spark.setAttribute("radius", isCore ? "0.16" : "0.22");
      spark.setAttribute(
        "material",
        `color: ${col}; emissive: ${col}; emissiveIntensity: 2.0; transparent: true; opacity: 1; shader: flat`,
      );
      spark.object3D.position.set(x, y, z);
      root.appendChild(spark);

      // 球面上に均等に散らす方向ベクトル（広がり幅を約1.4倍に）
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = (isCore ? 0.21 : 0.34) + Math.random() * 0.08;

      sparks.push({
        el: spark,
        vx: Math.sin(phi) * Math.cos(theta) * speed,
        vy: Math.cos(phi) * speed,
        vz: Math.sin(phi) * Math.sin(theta) * speed,
        life: 0,
        maxLife: 65 + Math.floor(Math.random() * 25), // 余韻を長めに（55 → 65）
      });
    }
  }

  // ----------------------------------------------------------
  // 毎フレーム更新ループ
  // ----------------------------------------------------------
  function animationLoop() {
    if (!isRunning) return;

    // 星空のきらめき
    for (const st of stars) {
      st.phase += st.speed;
      const s = 0.75 + Math.sin(st.phase) * 0.35;
      st.el.object3D.scale.set(s, s, s);
    }

    // 打ち上げ中のロケット
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.y += r.vy;
      r.el.object3D.position.set(r.x, r.y, r.z);

      if (r.y >= r.targetY) {
        r.el.remove();
        rockets.splice(i, 1);
        explodeFirework(r.x, r.y, r.z, r.colors);
      }
    }

    // 爆発後の火花
    for (let i = sparks.length - 1; i >= 0; i--) {
      const sp = sparks[i];
      sp.life++;
      sp.vx *= 0.96;
      sp.vz *= 0.96;
      sp.vy = sp.vy * 0.96 - 0.0055; // 空気抵抗＋ゆるやかな落下

      sp.el.object3D.position.x += sp.vx;
      sp.el.object3D.position.y += sp.vy;
      sp.el.object3D.position.z += sp.vz;

      const t = sp.life / sp.maxLife;
      const mesh = sp.el.getObject3D("mesh");
      if (mesh && mesh.material) {
        mesh.material.opacity = Math.max(0, 1 - t * t);
      }

      if (sp.life >= sp.maxLife) {
        sp.el.remove();
        sparks.splice(i, 1);
      }
    }

    // 瞬間フラッシュライトの減衰
    for (let i = flashes.length - 1; i >= 0; i--) {
      const fl = flashes[i];
      fl.life++;
      const t = fl.life / fl.maxLife;
      fl.el.setAttribute("intensity", String(Math.max(0, 2.6 * (1 - t))));
      if (fl.life >= fl.maxLife) {
        fl.el.remove();
        flashes.splice(i, 1);
      }
    }

    requestAnimationFrame(animationLoop);
  }

  // ----------------------------------------------------------
  // OP演出 開始・停止
  // ----------------------------------------------------------
  window.startOpeningFireworks = function (broadcast = true) {
    if (isRunning) return;
    isRunning = true;
    elapsed = 0;

    const root = getOrCreateRoot();
    if (!root) {
      isRunning = false;
      return;
    }
    root.innerHTML = "";
    rockets = [];
    sparks = [];
    flashes = [];

    createBanner();
    const banner = document.getElementById("op-fireworks-banner");
    if (banner) banner.style.display = "block";
    updateBanner();

    // 夜空カラーへ変更 ＆ 天井スライドオープン
    const scene = document.querySelector("a-scene");
    if (scene) scene.setAttribute("background", "color: #091326");

    const ceiling = document.getElementById("studio-ceiling");
    if (ceiling) {
      ceiling.removeAttribute("animation__close");
      ceiling.removeAttribute("animation__open");
      setTimeout(() => {
        ceiling.setAttribute("animation__open", {
          property: "position",
          to: "0 12 -28",
          dur: 2800,
          easing: "easeInOutQuad",
        });
      }, 20);
    }

    buildNightSky(root);

    if (
      broadcast &&
      window.NAF &&
      NAF.connection &&
      NAF.connection.isConnected()
    ) {
      NAF.connection.broadcastData("op-fireworks-start", { ts: Date.now() });
    }

    requestAnimationFrame(animationLoop);

    timerId = setInterval(() => {
      elapsed += 0.5;
      updateBanner();

      // 打ち上げ開始
      if (elapsed === CONFIG.fireworksStartSec && !launchTimerId) {
        launchRocket();
        launchTimerId = setInterval(() => {
          if (elapsed < CONFIG.fireworksEndSec) {
            launchRocket();
            // たまに2発同時打ち上げでフィナーレ感を出す
            if (Math.random() < 0.35) {
              setTimeout(launchRocket, 240);
            }
          }
        }, CONFIG.launchIntervalMs);
      }

      // 打ち上げ終了
      if (elapsed >= CONFIG.fireworksEndSec && launchTimerId) {
        clearInterval(launchTimerId);
        launchTimerId = null;
      }

      // 全体終了（天井クローズ）
      if (elapsed >= CONFIG.totalDuration) {
        window.stopOpeningFireworks();
      }
    }, 500);
  };

  window.stopOpeningFireworks = function () {
    isRunning = false;
    if (launchTimerId) {
      clearInterval(launchTimerId);
      launchTimerId = null;
    }
    // 打ち上げ開始
    if (elapsed === CONFIG.fireworksStartSec && !launchTimerId) {
      launchRocket();
      launchTimerId = setInterval(() => {
        if (elapsed < CONFIG.fireworksEndSec) {
          if (elapsed >= CONFIG.starmineStartSec) {
            // 終盤スターマイン：5〜6発を時間差でドドドドン！
            const burstCount = 5 + (Math.random() < 0.5 ? 1 : 0); // 5発 or 6発
            for (let b = 0; b < burstCount; b++) {
              setTimeout(launchRocket, b * 110); // 0.11秒ずつズラして連射
            }
          } else {
            // 通常パート
            launchRocket();
            if (Math.random() < 0.45) {
              setTimeout(launchRocket, 220);
            }
          }
        }
      }, CONFIG.launchIntervalMs);
    }

    const banner = document.getElementById("op-fireworks-banner");
    if (banner) banner.style.display = "none";

    const scene = document.querySelector("a-scene");
    if (scene) scene.setAttribute("background", "color: #0b0d17");

    const ceiling = document.getElementById("studio-ceiling");
    if (ceiling) {
      ceiling.removeAttribute("animation__open");
      ceiling.removeAttribute("animation__close");
      setTimeout(() => {
        ceiling.setAttribute("animation__close", {
          property: "position",
          to: "0 12 0",
          dur: 3000,
          easing: "easeInOutQuad",
        });
      }, 20);
    }

    const root = document.getElementById("opening-fireworks-root");
    if (root) root.innerHTML = "";
    rockets = [];
    sparks = [];
    flashes = [];
    stars = [];
  };

  // ----------------------------------------------------------
  // 管理人HUDボタン追加 ＆ NAF同期チャネル登録
  // ----------------------------------------------------------
  window.addEventListener("DOMContentLoaded", () => {
    const hud = document.getElementById("radio-hud");
    if (hud) {
      const btn = document.createElement("button");
      btn.textContent = "🎆 OP花火";
      Object.assign(btn.style, {
        background: "#ffd166",
        color: "#0b0d17",
        border: "none",
        borderRadius: "4px",
        padding: "6px 10px",
        fontWeight: "bold",
        cursor: "pointer",
      });
      btn.onclick = () => window.startOpeningFireworks(true);
      hud.insertBefore(btn, hud.lastElementChild);
    }

    const registerOpChannels = () => {
      NAF.connection.subscribeToDataChannel("op-fireworks-start", () => {
        window.startOpeningFireworks(false);
      });
    };

    if (window.NAF && NAF.connection && NAF.connection.isConnected()) {
      registerOpChannels();
    } else {
      document.body.addEventListener("connected", registerOpChannels);
    }
  });
})();
