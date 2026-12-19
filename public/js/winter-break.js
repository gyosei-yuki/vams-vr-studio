// ==========================================================
// VAMS WINTER BREAK（1000発連射・雪だるま育成 ＆ スクショタイム）
// ==========================================================
(function () {
  const CONFIG = {
    totalDuration: 60, // 全体60秒
    snowballStartSec: 4, // 4秒後から雪玉連射解禁
    photoStartSec: 48, // 48秒後から撮影カウントダウン開始
    photoSnapSec: 55, // 55秒時点でシャッターフラッシュ
    targetHits: 2500, // 2500発ヒットで純白の巨大雪だるま完成！
    snowmanPos: { x: 0, y: 0, z: -1.8 }, // アリーナ中央ややステージ寄り
  };

  let isRunning = false;
  let elapsed = 0;
  let hitCount = 0;
  let timerId = null;
  let rapidFireId = null;
  let snowParticles = [];
  let activeSnowballs = [];
  let photoTaken = false;
  let audioCtx = null;
  let lastSoundTime = 0;

  // ----------------------------------------------------------
  // Web Audio API 簡易効果音（連射時の音割れ防止クールダウン付き）
  // ----------------------------------------------------------
  function playSe(type) {
    try {
      if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      }
      if (audioCtx.state === "suspended") audioCtx.resume();
      const now = audioCtx.currentTime;

      if (type === "throw") {
        if (now - lastSoundTime < 0.06) return;
        lastSoundTime = now;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.type = "triangle";
        osc.frequency.setValueAtTime(340 + Math.random() * 80, now);
        osc.frequency.exponentialRampToValueAtTime(140, now + 0.09);
        gain.gain.setValueAtTime(0.05, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.start(now);
        osc.stop(now + 0.09);
      } else if (type === "hit") {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.type = "sine";
        // ヒット数に応じて音程が少しずつ上がる
        const baseFreq = 480 + Math.min(hitCount, 1000) * 0.4;
        osc.frequency.setValueAtTime(baseFreq, now);
        osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.35, now + 0.08);
        gain.gain.setValueAtTime(0.07, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
        osc.start(now);
        osc.stop(now + 0.08);
      } else if (type === "milestone") {
        [587.33, 880].forEach((freq, i) => {
          const osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          osc.connect(gain);
          gain.connect(audioCtx.destination);
          osc.type = "triangle";
          osc.frequency.setValueAtTime(freq, now + i * 0.07);
          gain.gain.setValueAtTime(0.11, now + i * 0.07);
          gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.25);
          osc.start(now + i * 0.07);
          osc.stop(now + i * 0.07 + 0.25);
        });
      } else if (type === "complete") {
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((freq, i) => {
          const osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          osc.connect(gain);
          gain.connect(audioCtx.destination);
          osc.type = "triangle";
          osc.frequency.setValueAtTime(freq, now + i * 0.08);
          gain.gain.setValueAtTime(0.12, now + i * 0.08);
          gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.45);
          osc.start(now + i * 0.08);
          osc.stop(now + i * 0.08 + 0.45);
        });
      } else if (type === "shutter") {
        const bufferSize = audioCtx.sampleRate * 0.15;
        const buffer = audioCtx.createBuffer(
          1,
          bufferSize,
          audioCtx.sampleRate,
        );
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
        const noise = audioCtx.createBufferSource();
        noise.buffer = buffer;
        const gain = audioCtx.createGain();
        noise.connect(gain);
        gain.connect(audioCtx.destination);
        gain.gain.setValueAtTime(0.22, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
        noise.start(now);
      }
    } catch (e) {}
  }

  // ----------------------------------------------------------
  // HTML オーバーレイUI（案内バナー・カウントダウン・フラッシュ）
  // ----------------------------------------------------------
  function createOverlayUI() {
    if (document.getElementById("winter-hud-banner")) return;

    const banner = document.createElement("div");
    banner.id = "winter-hud-banner";
    Object.assign(banner.style, {
      position: "fixed",
      top: "16px",
      left: "50%",
      transform: "translateX(-50%)",
      zIndex: "10005",
      background: "rgba(11, 18, 36, 0.92)",
      border: "2px solid #66e0ff",
      borderRadius: "30px",
      padding: "10px 24px",
      color: "#fff",
      fontFamily: "sans-serif",
      fontSize: "15px",
      fontWeight: "bold",
      textAlign: "center",
      boxShadow: "0 0 24px rgba(102, 224, 255, 0.5)",
      display: "none",
      pointerEvents: "none",
      whiteSpace: "nowrap",
    });
    document.body.appendChild(banner);

    const countdown = document.createElement("div");
    countdown.id = "winter-photo-countdown";
    Object.assign(countdown.style, {
      position: "fixed",
      top: "22%",
      left: "50%",
      transform: "translate(-50%, -50%)",
      zIndex: "10006",
      color: "#fff",
      fontFamily: "sans-serif",
      fontSize: "56px",
      fontWeight: "bold",
      textShadow: "0 0 20px #00ccff, 0 4px 12px rgba(0,0,0,0.85)",
      display: "none",
      pointerEvents: "none",
      textAlign: "center",
    });
    document.body.appendChild(countdown);

    const flash = document.createElement("div");
    flash.id = "winter-flash-overlay";
    Object.assign(flash.style, {
      position: "fixed",
      inset: "0",
      zIndex: "25000",
      background: "#ffffff",
      opacity: "0",
      pointerEvents: "none",
      transition: "opacity 0.6s ease-out",
    });
    document.body.appendChild(flash);
  }

  function updateBannerText() {
    const banner = document.getElementById("winter-hud-banner");
    if (!banner || !isRunning) return;
    const isZh = typeof currentLang !== "undefined" && currentLang === "zh";

    if (elapsed < CONFIG.snowballStartSec) {
      banner.textContent = isZh
        ? "❄️ WINTER BREAK 開始！屋頂正在打開，銀白世界降臨..."
        : "❄️ WINTER BREAK スタート！天井オープン＆銀世界へ...";
    } else if (elapsed < CONFIG.photoStartSec) {
      if (hitCount >= CONFIG.targetHits) {
        banner.textContent = isZh
          ? `🎉 任務達成！巨大雪人完成了！(${hitCount} / ${CONFIG.targetHits})`
          : `🎉 ミッション達成！巨大雪だるま完成！(${hitCount} / ${CONFIG.targetHits})`;
      } else {
        banner.textContent = isZh
          ? `⛄ 大家一起協力堆出巨大雪人！長按／空白鍵連射雪球 (${hitCount} / ${CONFIG.targetHits})`
          : `⛄ みんなで協力して巨大雪だるまを完成させろ！長押し／Spaceで連射 (${hitCount} / ${CONFIG.targetHits})`;
      }
    } else {
      banner.textContent = isZh
        ? "📸 記念合照時間！快聚集到雪人旁邊，歡迎自由截圖留念！"
        : "📸 記念スクショタイム！雪だるまの周りに集合＆よかったらスクショしてね！";
    }
  }

  // ----------------------------------------------------------
  // 視界の右下に「雪を拾って構える手元ボール」を生成
  // ----------------------------------------------------------
  function attachHandSnowball() {
    const head = document.getElementById("head");
    if (!head || document.getElementById("hand-snowball")) return;

    const hand = document.createElement("a-sphere");
    hand.id = "hand-snowball";
    hand.setAttribute("radius", "0.11");
    hand.setAttribute("position", "0.34 -0.32 -0.52");
    hand.setAttribute(
      "material",
      "color: #ffffff; emissive: #cceeff; emissiveIntensity: 0.55; shader: flat",
    );
    head.appendChild(hand);
  }

  function removeHandSnowball() {
    const hand = document.getElementById("hand-snowball");
    if (hand) hand.remove();
  }

  function triggerHandScoopAnim() {
    const hand = document.getElementById("hand-snowball");
    if (!hand) return;
    // 足元からサッと雪を拾い上げて前へ押し出すモーション
    hand.setAttribute("animation__scoop", {
      property: "position",
      from: "0.34 -0.52 -0.42",
      to: "0.34 -0.28 -0.55",
      dur: 90,
      easing: "easeOutQuad",
    });
  }

  // ----------------------------------------------------------
  // 3Dオブジェクト生成（銀世界フロア・降雪・真っ白な雪だるま）
  // ----------------------------------------------------------
  function buildWinterScene() {
    const root = document.getElementById("winter-break-root");
    if (!root) return;
    root.innerHTML = "";
    snowParticles = [];

    // 1. 夜空＆天井オープン演出
    const scene = document.querySelector("a-scene");
    if (scene) scene.setAttribute("background", "color: #102347");

    const ceiling = document.getElementById("studio-ceiling");
    if (ceiling) {
      ceiling.removeAttribute("animation__close");
      ceiling.removeAttribute("animation__open");
      setTimeout(() => {
        ceiling.setAttribute("animation__open", {
          property: "position",
          from: "0 12 0",
          to: "0 12 -28",
          dur: 2800,
          easing: "easeInOutQuad",
        });
      }, 50);
    }

    // 2. アリーナ床の銀世界雪原カーペット（y=0.015 に真っ白な雪床を敷く）
    const snowFloor = document.createElement("a-plane");
    snowFloor.setAttribute("rotation", "-90 0 0");
    snowFloor.setAttribute("position", "0 0.015 0");
    snowFloor.setAttribute("width", "27.5");
    snowFloor.setAttribute("height", "27.5");
    snowFloor.setAttribute(
      "material",
      "color: #eef6ff; emissive: #b8d8ff; emissiveIntensity: 0.25; roughness: 0.9",
    );
    root.appendChild(snowFloor);

    // 3. 降雪パーティクル（110粒でボリュームアップ）
    for (let i = 0; i < 110; i++) {
      const flake = document.createElement("a-sphere");
      const r = 0.045 + Math.random() * 0.055;
      flake.setAttribute("radius", r);
      flake.setAttribute("material", {
        color: "#ffffff",
        emissive: "#e6f5ff",
        emissiveIntensity: 0.85,
        shader: "flat",
      });
      const x = (Math.random() - 0.5) * 25;
      const y = 1 + Math.random() * 14;
      const z = (Math.random() - 0.5) * 25;
      flake.object3D.position.set(x, y, z);
      root.appendChild(flake);

      snowParticles.push({
        el: flake,
        x,
        y,
        z,
        speedY: 0.03 + Math.random() * 0.035,
        driftPhase: Math.random() * Math.PI * 2,
      });
    }

    // 4. 雪だるま専用の明るいスポットライト（透明・薄暗さ解消）
    const spotLight = document.createElement("a-light");
    spotLight.setAttribute("type", "point");
    spotLight.setAttribute(
      "position",
      `${CONFIG.snowmanPos.x} 5.5 ${CONFIG.snowmanPos.z + 2.5}`,
    );
    spotLight.setAttribute("color", "#ffffff");
    spotLight.setAttribute("intensity", "1.4");
    spotLight.setAttribute("distance", "18");
    root.appendChild(spotLight);

    // 5. 中央の雪だるま本体（初期スケール 0.45 → 最大 1.85 まで成長）
    const snowman = document.createElement("a-entity");
    snowman.id = "vams-snowman";
    snowman.setAttribute(
      "position",
      `${CONFIG.snowmanPos.x} ${CONFIG.snowmanPos.y} ${CONFIG.snowmanPos.z}`,
    );
    snowman.setAttribute("scale", "0.45 0.45 0.45");

    // 足元の雪山マウンド
    const mound = document.createElement("a-cone");
    mound.setAttribute("position", "0 0.15 0");
    mound.setAttribute("radius-bottom", "1.35");
    mound.setAttribute("radius-top", "0.65");
    mound.setAttribute("height", "0.3");
    mound.setAttribute(
      "material",
      "color: #ffffff; emissive: #d8ecff; emissiveIntensity: 0.45; roughness: 0.7",
    );
    snowman.appendChild(mound);

    // 胴体（下玉）：発光＋純白マテリアルで透け感ゼロのモコモコ質感に
    const body = document.createElement("a-sphere");
    body.id = "snowman-body";
    body.setAttribute("position", "0 0.85 0");
    body.setAttribute("radius", "0.88");
    body.setAttribute(
      "material",
      "color: #ffffff; emissive: #dceeff; emissiveIntensity: 0.45; roughness: 0.5",
    );
    snowman.appendChild(body);

    // 頭部（上玉）
    const head = document.createElement("a-sphere");
    head.id = "snowman-head";
    head.setAttribute("position", "0 1.98 0");
    head.setAttribute("radius", "0.62");
    head.setAttribute(
      "material",
      "color: #ffffff; emissive: #dceeff; emissiveIntensity: 0.45; roughness: 0.5",
    );
    snowman.appendChild(head);

    // 目（左右）
    [-0.19, 0.19].forEach((ex) => {
      const eye = document.createElement("a-sphere");
      eye.setAttribute("position", `${ex} 2.12 0.55`);
      eye.setAttribute("radius", "0.065");
      eye.setAttribute("material", "color: #111118; shader: flat");
      snowman.appendChild(eye);
    });

    // ニンジンの鼻
    const nose = document.createElement("a-cone");
    nose.setAttribute("position", "0 1.98 0.7");
    nose.setAttribute("rotation", "90 0 0");
    nose.setAttribute("radius-bottom", "0.075");
    nose.setAttribute("radius-top", "0.01");
    nose.setAttribute("height", "0.35");
    nose.setAttribute(
      "material",
      "color: #ff6600; emissive: #ff4400; emissiveIntensity: 0.3",
    );
    snowman.appendChild(nose);

    // 赤いマフラー
    const scarf = document.createElement("a-torus");
    scarf.setAttribute("position", "0 1.52 0");
    scarf.setAttribute("rotation", "90 0 0");
    scarf.setAttribute("radius", "0.54");
    scarf.setAttribute("radius-tubular", "0.095");
    scarf.setAttribute(
      "material",
      "color: #ff2a55; emissive: #cc1133; emissiveIntensity: 0.35",
    );
    snowman.appendChild(scarf);

    // 完成時（1000発達成）に出現する豪華パーツ群
    const decoGroup = document.createElement("a-entity");
    decoGroup.id = "snowman-complete-deco";
    decoGroup.setAttribute("visible", "false");

    // 赤いバケツ帽子
    const hat = document.createElement("a-cylinder");
    hat.setAttribute("position", "0 2.68 0");
    hat.setAttribute("radius", "0.36");
    hat.setAttribute("height", "0.45");
    hat.setAttribute(
      "material",
      "color: #ff3b5c; emissive: #ff1e42; emissiveIntensity: 0.4",
    );
    decoGroup.appendChild(hat);

    // 木の枝の両腕
    [-0.95, 0.95].forEach((ax, idx) => {
      const arm = document.createElement("a-cylinder");
      arm.setAttribute("position", `${ax} 1.25 0`);
      arm.setAttribute("rotation", `0 0 ${idx === 0 ? 55 : -55}`);
      arm.setAttribute("radius", "0.045");
      arm.setAttribute("height", "0.95");
      arm.setAttribute("color", "#6b4226");
      decoGroup.appendChild(arm);
    });

    // 胴体の黒いボタン（2個）
    [1.05, 0.72].forEach((by) => {
      const btn = document.createElement("a-sphere");
      btn.setAttribute("position", `0 ${by} 0.85`);
      btn.setAttribute("radius", "0.06");
      btn.setAttribute("material", "color: #111118; shader: flat");
      decoGroup.appendChild(btn);
    });

    // 頭上の黄金ハローリング
    const halo = document.createElement("a-torus");
    halo.setAttribute("position", "0 3.15 0");
    halo.setAttribute("rotation", "90 0 0");
    halo.setAttribute("radius", "0.48");
    halo.setAttribute("radius-tubular", "0.03");
    halo.setAttribute(
      "material",
      "color: #ffd166; emissive: #ffaa00; emissiveIntensity: 1.5; shader: flat",
    );
    decoGroup.appendChild(halo);

    snowman.appendChild(decoGroup);

    // 足元の氷のネオンリング
    const baseRing = document.createElement("a-ring");
    baseRing.setAttribute("rotation", "-90 0 0");
    baseRing.setAttribute("position", "0 0.03 0");
    baseRing.setAttribute("radius-inner", "1.32");
    baseRing.setAttribute("radius-outer", "1.52");
    baseRing.setAttribute(
      "material",
      "color: #66e0ff; emissive: #66e0ff; emissiveIntensity: 1.4; shader: flat",
    );
    snowman.appendChild(baseRing);

    root.appendChild(snowman);
    attachHandSnowball();
  }

  // ----------------------------------------------------------
  // 雪だるまの成長＆純白発光反映
  // ----------------------------------------------------------
  function applySnowmanGrowth(newCount, playSound = true) {
    const prevCount = hitCount;
    hitCount = Math.min(newCount, CONFIG.targetHits);

    const snowman = document.getElementById("vams-snowman");
    if (snowman) {
      const ratio = hitCount / CONFIG.targetHits;
      // スケール 0.45 → 1.85 までダイナミックに成長
      const s = 0.45 + ratio * 1.4;
      snowman.object3D.scale.set(s, s, s);

      // 成長するほど純白の輝きが増す
      const body = document.getElementById("snowman-body");
      const head = document.getElementById("snowman-head");
      const glow = 0.45 + ratio * 0.35; // 最大 0.80 で真っ白に輝く
      if (body)
        body.setAttribute(
          "material",
          `color: #ffffff; emissive: #ffffff; emissiveIntensity: ${glow}; roughness: 0.4`,
        );
      if (head)
        head.setAttribute(
          "material",
          `color: #ffffff; emissive: #ffffff; emissiveIntensity: ${glow}; roughness: 0.4`,
        );

      if (hitCount >= CONFIG.targetHits) {
        const deco = document.getElementById("snowman-complete-deco");
        if (deco) deco.setAttribute("visible", "true");
        if (prevCount < CONFIG.targetHits && playSound) {
          playSe("complete");
        }
      } else if (
        playSound &&
        Math.floor(hitCount / 250) > Math.floor(prevCount / 250)
      ) {
        playSe("milestone");
      } else if (playSound) {
        playSe("hit");
      }
    }
    updateBannerText();
  }

  // ----------------------------------------------------------
  // 雪玉を1発投げる処理（手元から拾い上げて発射）
  // ----------------------------------------------------------
  function throwSnowball() {
    if (!isRunning) return;
    if (elapsed < CONFIG.snowballStartSec || elapsed >= CONFIG.photoStartSec)
      return;

    const head = document.getElementById("head");
    const root = document.getElementById("winter-break-root");
    if (!head || !root) return;

    playSe("throw");
    triggerHandScoopAnim();

    const startPos = new THREE.Vector3();
    const dir = new THREE.Vector3();
    head.object3D.getWorldPosition(startPos);
    head.object3D.getWorldDirection(dir);
    dir.negate().normalize();

    // 少し散らばりを持たせて連射の気持ちよさを演出
    dir.x += (Math.random() - 0.5) * 0.04;
    dir.y += (Math.random() - 0.5) * 0.03 + 0.04;
    dir.normalize();

    const ball = document.createElement("a-sphere");
    ball.setAttribute("radius", "0.14");
    ball.setAttribute(
      "material",
      "color: #ffffff; emissive: #cceeff; emissiveIntensity: 0.7; shader: flat",
    );
    ball.object3D.position.copy(startPos).addScaledVector(dir, 0.7);
    root.appendChild(ball);

    activeSnowballs.push({
      el: ball,
      vel: dir.multiplyScalar(0.62), // 弾速アップ
      life: 0,
    });
  }

  // 長押し連射の開始・停止
  function startRapidFire() {
    if (rapidFireId) return;
    throwSnowball();
    rapidFireId = setInterval(() => {
      if (!isRunning) {
        stopRapidFire();
        return;
      }
      throwSnowball();
    }, 45); // 毎秒約22連射
  }

  function stopRapidFire() {
    if (rapidFireId) {
      clearInterval(rapidFireId);
      rapidFireId = null;
    }
  }

  // ----------------------------------------------------------
  // 毎フレーム更新ループ（雪の落下 ＆ 雪玉の当たり判定）
  // ----------------------------------------------------------
  function animationLoop() {
    if (!isRunning) return;

    // 1. 雪パーティクル落下
    for (const f of snowParticles) {
      f.y -= f.speedY;
      f.driftPhase += 0.025;
      if (f.y < 0.1) f.y = 14;
      f.el.object3D.position.set(
        f.x + Math.sin(f.driftPhase) * 0.25,
        f.y,
        f.z + Math.cos(f.driftPhase) * 0.25,
      );
    }

    // 2. 飛翔中の雪玉と雪だるまの当たり判定
    const snowman = document.getElementById("vams-snowman");
    const currentScale = snowman ? snowman.object3D.scale.x : 0.5;
    const targetPos = new THREE.Vector3(
      CONFIG.snowmanPos.x,
      1.3 * currentScale,
      CONFIG.snowmanPos.z,
    );
    const hitRadius = 1.2 * currentScale + 0.45;

    for (let i = activeSnowballs.length - 1; i >= 0; i--) {
      const b = activeSnowballs[i];
      b.life++;
      b.vel.y -= 0.006; // ゆるやかな放物線
      b.el.object3D.position.add(b.vel);

      const dist = b.el.object3D.position.distanceTo(targetPos);
      if (dist < hitRadius) {
        b.el.remove();
        activeSnowballs.splice(i, 1);

        const nextCount = hitCount + 1;
        applySnowmanGrowth(nextCount, true);

        if (window.NAF && NAF.connection && NAF.connection.isConnected()) {
          NAF.connection.broadcastData("winter-hit", { count: nextCount });
        }
        continue;
      }

      if (b.life > 80 || b.el.object3D.position.y < 0) {
        b.el.remove();
        activeSnowballs.splice(i, 1);
      }
    }

    requestAnimationFrame(animationLoop);
  }

  // ----------------------------------------------------------
  // イベント開始・進行・終了管理
  // ----------------------------------------------------------
  window.startWinterBreak = function (broadcast = true) {
    if (isRunning) return;
    isRunning = true;
    elapsed = 0;
    hitCount = 0;
    photoTaken = false;

    createOverlayUI();
    buildWinterScene();

    const banner = document.getElementById("winter-hud-banner");
    if (banner) banner.style.display = "block";
    updateBannerText();

    if (
      broadcast &&
      window.NAF &&
      NAF.connection &&
      NAF.connection.isConnected()
    ) {
      NAF.connection.broadcastData("winter-start", { ts: Date.now() });
    }

    requestAnimationFrame(animationLoop);

    timerId = setInterval(() => {
      elapsed++;
      updateBannerText();

      const cdEl = document.getElementById("winter-photo-countdown");
      if (elapsed >= CONFIG.photoStartSec && elapsed < CONFIG.photoSnapSec) {
        stopRapidFire();
        removeHandSnowball();
        const remain = CONFIG.photoSnapSec - elapsed;
        if (cdEl) {
          cdEl.style.display = "block";
          cdEl.textContent = `📸 ${remain}`;
        }
      } else if (elapsed === CONFIG.photoSnapSec && !photoTaken) {
        photoTaken = true;
        if (cdEl) {
          cdEl.textContent = "✨ CHEESE! ✨";
          setTimeout(() => {
            cdEl.style.display = "none";
          }, 1500);
        }
        playSe("shutter");
        const flash = document.getElementById("winter-flash-overlay");
        if (flash) {
          flash.style.opacity = "0.95";
          setTimeout(() => {
            flash.style.opacity = "0";
          }, 80);
        }
      }

      if (elapsed >= CONFIG.totalDuration) {
        stopWinterBreak();
      }
    }, 1000);
  };

  window.stopWinterBreak = function () {
    isRunning = false;
    stopRapidFire();
    removeHandSnowball();
    if (timerId) clearInterval(timerId);

    const banner = document.getElementById("winter-hud-banner");
    const cdEl = document.getElementById("winter-photo-countdown");
    if (banner) banner.style.display = "none";
    if (cdEl) cdEl.style.display = "none";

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

    const root = document.getElementById("winter-break-root");
    if (root) root.innerHTML = "";
    snowParticles = [];
    activeSnowballs = [];
  };

  // ----------------------------------------------------------
  // 操作バインド（クリック・長押し連射・Space連射・NAF同期）
  // ----------------------------------------------------------
  window.addEventListener("DOMContentLoaded", () => {
    document.addEventListener("pointerdown", (e) => {
      if (!isRunning) return;
      if (e.target.closest("button, input, a, #live-chat-box, #timeline-ui"))
        return;
      startRapidFire();
    });

    document.addEventListener("pointerup", stopRapidFire);
    document.addEventListener("pointercancel", stopRapidFire);

    window.addEventListener("keydown", (e) => {
      if (document.activeElement && document.activeElement.tagName === "INPUT")
        return;
      if (e.code === "Space" && isRunning) {
        e.preventDefault();
        if (!e.repeat) startRapidFire();
      }
    });

    window.addEventListener("keyup", (e) => {
      if (e.code === "Space") stopRapidFire();
    });

    // 管理人HUD（?admin=1）に「⛄ 冬季演出」ボタンを追加
    const hud = document.getElementById("radio-hud");
    if (hud) {
      const btn = document.createElement("button");
      btn.textContent = "⛄ 冬季演出";
      Object.assign(btn.style, {
        background: "#38bdf8",
        color: "#0b0d17",
        border: "none",
        borderRadius: "4px",
        padding: "6px 10px",
        fontWeight: "bold",
        cursor: "pointer",
      });
      btn.onclick = () => window.startWinterBreak(true);
      hud.insertBefore(btn, hud.lastElementChild);
    }

    // NAFデータチャネル登録（他プレイヤーとの同期）
    const registerWinterChannels = () => {
      NAF.connection.subscribeToDataChannel("winter-start", () => {
        window.startWinterBreak(false);
      });
      NAF.connection.subscribeToDataChannel(
        "winter-hit",
        (senderId, type, data) => {
          if (data && typeof data.count === "number") {
            applySnowmanGrowth(data.count, true);
          }
        },
      );
    };

    if (window.NAF && NAF.connection && NAF.connection.isConnected()) {
      registerWinterChannels();
    } else {
      document.body.addEventListener("connected", registerWinterChannels);
    }
  });
})();
