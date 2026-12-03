(function (global) {
  "use strict";

  const Physics = global.NebulaForge.Physics;
  const AudioMod = global.NebulaForge.Audio;

  const canvas = document.getElementById("cosmosCanvas");
  const ctx = canvas.getContext("2d");

  const statBodies = document.getElementById("statBodies");
  const statFps = document.getElementById("statFps");
  const statZoom = document.getElementById("statZoom");
  const btnPause = document.getElementById("btnPause");
  const btnResetView = document.getElementById("btnResetView");
  const btnClear = document.getElementById("btnClear");
  const btnSnapshot = document.getElementById("btnSnapshot");
  const btnExportJson = document.getElementById("btnExportJson");
  const fileImportJson = document.getElementById("fileImportJson");
  const btnTogglePanel = document.getElementById("btnTogglePanel");
  const sidebar = document.querySelector(".hud-sidebar");

  const rangeSpeed = document.getElementById("rangeSpeed");
  const valSpeed = document.getElementById("valSpeed");
  const rangeGravity = document.getElementById("rangeGravity");
  const valGravity = document.getElementById("valGravity");
  const rangeTrail = document.getElementById("rangeTrail");
  const valTrail = document.getElementById("valTrail");
  const selectCollision = document.getElementById("selectCollision");
  const chkGrid = document.getElementById("chkGrid");
  const chkVectors = document.getElementById("chkVectors");
  const chkAudio = document.getElementById("chkAudio");

  const inspectorCard = document.getElementById("inspectorCard");
  const inspectorName = document.getElementById("inspectorName");
  const inspectorMeta = document.getElementById("inspectorMeta");
  const btnFollowBody = document.getElementById("btnFollowBody");
  const btnDeleteBody = document.getElementById("btnDeleteBody");
  const btnCloseInspector = document.getElementById("btnCloseInspector");

  const audioEngine = AudioMod.createAudioEngine();

  const state = {
    bodies: Physics.createPreset("blackhole"),
    sparks: [],
    paused: false,
    tool: "planet",
    speedScale: 1.0,
    gravityScale: 1.0,
    trailLength: 70,
    collisionMode: "merge",
    showGrid: true,
    showVectors: false,
    camera: { x: 0, y: 0, zoom: 1.0 },
    selectedId: null,
    followId: null,
    drag: null,
    panDrag: null,
    spacePressed: false,
    spaceUsedForPan: false,
    fpsSmooth: 60,
    lastFrameMs: performance.now(),
  };

  // Deterministic parallax background starfield
  const backdropStars = Array.from({ length: 190 }, function (_, i) {
    const s1 = Math.sin(i * 12.9898) * 43758.5453;
    const s2 = Math.sin(i * 78.233) * 19341.123;
    const frac = function (n) {
      return n - Math.floor(n);
    };
    return {
      rx: frac(s1),
      ry: frac(s2),
      size: 0.6 + frac(s1 + s2) * 1.6,
      alpha: 0.2 + frac(s2 * 1.7) * 0.6,
      twinkleSpeed: 0.7 + frac(s1 * 2.3) * 2.2,
    };
  });

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = w + "px";
    canvas.style.height = h + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function screenToWorld(sx, sy) {
    const hw = window.innerWidth * 0.5;
    const hh = window.innerHeight * 0.5;
    return {
      x: (sx - hw) / state.camera.zoom + state.camera.x,
      y: (sy - hh) / state.camera.zoom + state.camera.y,
    };
  }

  function worldToScreen(wx, wy) {
    const hw = window.innerWidth * 0.5;
    const hh = window.innerHeight * 0.5;
    return {
      x: (wx - state.camera.x) * state.camera.zoom + hw,
      y: (wy - state.camera.y) * state.camera.zoom + hh,
    };
  }

  function findBodyAtWorld(wx, wy) {
    for (let i = state.bodies.length - 1; i >= 0; i--) {
      const b = state.bodies[i];
      const hitR = Math.max(b.radius + 6 / state.camera.zoom, 10 / state.camera.zoom);
      const dx = b.x - wx;
      const dy = b.y - wy;
      if (dx * dx + dy * dy <= hitR * hitR) {
        return b;
      }
    }
    return null;
  }

  function spawnSparks(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const spd = 25 + Math.random() * 95;
      state.sparks.push({
        x: x,
        y: y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        life: 1.0,
        decay: 1.4 + Math.random() * 1.1,
        color: color,
        size: 1.4 + Math.random() * 2.2,
      });
    }
    if (state.sparks.length > 260) {
      state.sparks.splice(0, state.sparks.length - 260);
    }
  }

  function updateInspector() {
    if (state.selectedId === null) {
      inspectorCard.classList.add("hidden");
      return;
    }
    const body = state.bodies.find(function (b) {
      return b.id === state.selectedId;
    });
    if (!body) {
      state.selectedId = null;
      state.followId = null;
      inspectorCard.classList.add("hidden");
      return;
    }
    const speed = Math.hypot(body.vx, body.vy);
    inspectorCard.classList.remove("hidden");
    inspectorName.textContent = body.name;
    inspectorMeta.innerHTML =
      "Type: " +
      body.kind +
      "<br>Mass: " +
      body.mass.toFixed(1) +
      "<br>Speed: " +
      speed.toFixed(1) +
      " u/s<br>Pos: (" +
      body.x.toFixed(0) +
      ", " +
      body.y.toFixed(0) +
      ")";
    btnFollowBody.textContent =
      state.followId === body.id ? "Unfollow" : "Follow Camera";
  }

  function drawStarfield(timeSec) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (let i = 0; i < backdropStars.length; i++) {
      const s = backdropStars[i];
      const px = ((s.rx * w - state.camera.x * 0.04) % w + w) % w;
      const py = ((s.ry * h - state.camera.y * 0.04) % h + h) % h;
      const twinkle = 0.65 + 0.35 * Math.sin(timeSec * s.twinkleSpeed + i);
      ctx.fillStyle = "rgba(210, 228, 255, " + (s.alpha * twinkle).toFixed(3) + ")";
      ctx.beginPath();
      ctx.arc(px, py, s.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function warpPoint(wx, wy, heavyBodies) {
    let dxSum = 0;
    let dySum = 0;
    for (let i = 0; i < heavyBodies.length; i++) {
      const b = heavyBodies[i];
      const dx = b.x - wx;
      const dy = b.y - wy;
      const distSq = dx * dx + dy * dy + 2200;
      const pull = Math.min(0.65, (b.mass * 0.42 * state.gravityScale) / distSq);
      dxSum += dx * pull;
      dySum += dy * pull;
    }
    return { x: wx + dxSum, y: wy + dySum };
  }

  function drawSpacetimeGrid() {
    if (!state.showGrid) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const heavy = state.bodies
      .filter(function (b) {
        return b.mass >= 25;
      })
      .slice(0, 24);

    const stepWorld = 70;
    const topLeft = screenToWorld(0, 0);
    const botRight = screenToWorld(w, h);
    const minX = Math.floor(topLeft.x / stepWorld) * stepWorld - stepWorld;
    const maxX = Math.ceil(botRight.x / stepWorld) * stepWorld + stepWorld;
    const minY = Math.floor(topLeft.y / stepWorld) * stepWorld - stepWorld;
    const maxY = Math.ceil(botRight.y / stepWorld) * stepWorld + stepWorld;

    if ((maxX - minX) / stepWorld > 65) {
      return; // Skip fine grid when zoomed far out
    }

    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(92, 134, 235, 0.14)";

    for (let x = minX; x <= maxX; x += stepWorld) {
      ctx.beginPath();
      for (let y = minY; y <= maxY; y += stepWorld * 0.5) {
        const wp = warpPoint(x, y, heavy);
        const sp = worldToScreen(wp.x, wp.y);
        if (y === minY) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      }
      ctx.stroke();
    }

    for (let y = minY; y <= maxY; y += stepWorld) {
      ctx.beginPath();
      for (let x = minX; x <= maxX; x += stepWorld * 0.5) {
        const wp = warpPoint(x, y, heavy);
        const sp = worldToScreen(wp.x, wp.y);
        if (x === minX) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      }
      ctx.stroke();
    }
  }

  function drawBody(body, timeSec) {
    const sp = worldToScreen(body.x, body.y);
    const r = Math.max(1.5, body.radius * state.camera.zoom);

    // Trail rendered in 3 opacity bands for smooth 60fps performance
    if (body.trail.length > 1) {
      const len = body.trail.length;
      const bands = [
        { start: 0, end: Math.floor(len * 0.4), alpha: 0.14 },
        { start: Math.max(0, Math.floor(len * 0.4) - 1), end: Math.floor(len * 0.75), alpha: 0.3 },
        { start: Math.max(0, Math.floor(len * 0.75) - 1), end: len, alpha: 0.52 },
      ];
      ctx.lineWidth = Math.max(1, Math.min(2.6, r * 0.28));
      ctx.strokeStyle = body.color;
      for (let bIdx = 0; bIdx < bands.length; bIdx++) {
        const band = bands[bIdx];
        if (band.end - band.start < 2) continue;
        ctx.globalAlpha = band.alpha;
        ctx.beginPath();
        for (let i = band.start; i < band.end; i++) {
          const pt = worldToScreen(body.trail[i].x, body.trail[i].y);
          if (i === band.start) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    if (body.isBlackHole) {
      const pulse = 1 + 0.07 * Math.sin(timeSec * 3.1 + body.id);
      const halo = ctx.createRadialGradient(sp.x, sp.y, r * 0.7, sp.x, sp.y, r * 3.1 * pulse);
      halo.addColorStop(0, "rgba(181, 123, 255, 0.85)");
      halo.addColorStop(0.35, "rgba(255, 130, 92, 0.35)");
      halo.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r * 3.1 * pulse, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#03020a";
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "rgba(218, 175, 255, 0.85)";
      ctx.lineWidth = Math.max(1.2, r * 0.11);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r * 1.04, 0, Math.PI * 2);
      ctx.stroke();
    } else if (body.isStar) {
      const glow = ctx.createRadialGradient(sp.x, sp.y, r * 0.2, sp.x, sp.y, r * 3.0);
      glow.addColorStop(0, "#ffffff");
      glow.addColorStop(0.28, body.color);
      glow.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r * 3.0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = body.color;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const grad = ctx.createRadialGradient(
        sp.x - r * 0.3,
        sp.y - r * 0.3,
        r * 0.1,
        sp.x,
        sp.y,
        r
      );
      grad.addColorStop(0, "#ffffff");
      grad.addColorStop(0.35, body.color);
      grad.addColorStop(1, "#0b1224");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (body.id === state.selectedId) {
      ctx.strokeStyle = "#59c3ff";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (state.showVectors) {
      ctx.strokeStyle = "rgba(110, 245, 192, 0.72)";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(sp.x, sp.y);
      ctx.lineTo(
        sp.x + body.vx * 0.25 * state.camera.zoom,
        sp.y + body.vy * 0.25 * state.camera.zoom
      );
      ctx.stroke();
    }
  }

  function drawSlingshotPreview() {
    if (!state.drag) return;
    const startW = screenToWorld(state.drag.startX, state.drag.startY);
    const currW = screenToWorld(state.drag.currX, state.drag.currY);
    const vx = (startW.x - currW.x) * 1.7;
    const vy = (startW.y - currW.y) * 1.7;

    const path = Physics.predictTrajectory(
      state.bodies,
      { x: startW.x, y: startW.y, vx: vx, vy: vy },
      state.gravityScale,
      115,
      0.032
    );

    ctx.strokeStyle = "rgba(89, 195, 255, 0.85)";
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    for (let i = 0; i < path.length; i++) {
      const sp = worldToScreen(path[i].x, path[i].y);
      if (i === 0) ctx.moveTo(sp.x, sp.y);
      else ctx.lineTo(sp.x, sp.y);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    const originSp = { x: state.drag.startX, y: state.drag.startY };
    ctx.strokeStyle = "rgba(255, 210, 110, 0.9)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(originSp.x, originSp.y);
    ctx.lineTo(state.drag.currX, state.drag.currY);
    ctx.stroke();

    const spec = Physics.BODY_ARCHETYPES[state.tool] || Physics.BODY_ARCHETYPES.planet;
    ctx.fillStyle = spec.colors[0];
    ctx.beginPath();
    ctx.arc(originSp.x, originSp.y, spec.radius * state.camera.zoom, 0, Math.PI * 2);
    ctx.fill();
  }

  function renderFrame(nowMs) {
    const rawDt = Math.min(0.05, Math.max(0.001, (nowMs - state.lastFrameMs) / 1000));
    state.lastFrameMs = nowMs;
    const instFps = 1 / rawDt;
    state.fpsSmooth = state.fpsSmooth * 0.9 + instFps * 0.1;

    if (!state.paused) {
      const simDt = rawDt * state.speedScale;
      const result = Physics.stepSimulation(
        state.bodies,
        {
          gravityScale: state.gravityScale,
          trailLength: state.trailLength,
          collisionMode: state.collisionMode,
        },
        simDt
      );
      state.bodies = result.bodies;

      for (let i = 0; i < result.events.length; i++) {
        const ev = result.events[i];
        spawnSparks(ev.x, ev.y, ev.color, ev.type === "merge" ? 14 : 6);
        audioEngine.playChime(ev.intensity, ev.x + ev.y);
        if (state.selectedId === ev.absorbedId && ev.survivorId) {
          state.selectedId = ev.survivorId;
        }
        if (state.followId === ev.absorbedId && ev.survivorId) {
          state.followId = ev.survivorId;
        }
      }
    }

    if (state.followId !== null) {
      const target = state.bodies.find(function (b) {
        return b.id === state.followId;
      });
      if (target) {
        state.camera.x = target.x;
        state.camera.y = target.y;
      } else {
        state.followId = null;
      }
    }

    for (let i = state.sparks.length - 1; i >= 0; i--) {
      const s = state.sparks[i];
      s.x += s.vx * rawDt;
      s.y += s.vy * rawDt;
      s.life -= s.decay * rawDt;
      if (s.life <= 0) {
        state.sparks.splice(i, 1);
      }
    }

    const w = window.innerWidth;
    const h = window.innerHeight;
    ctx.fillStyle = "#040711";
    ctx.fillRect(0, 0, w, h);

    const timeSec = nowMs * 0.001;
    drawStarfield(timeSec);
    drawSpacetimeGrid();

    for (let i = 0; i < state.bodies.length; i++) {
      drawBody(state.bodies[i], timeSec);
    }

    for (let i = 0; i < state.sparks.length; i++) {
      const spk = state.sparks[i];
      const pos = worldToScreen(spk.x, spk.y);
      ctx.globalAlpha = Math.max(0, spk.life);
      ctx.fillStyle = spk.color;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, spk.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    drawSlingshotPreview();

    statBodies.textContent = state.bodies.length + (state.bodies.length === 1 ? " body" : " bodies");
    statFps.textContent = Math.round(state.fpsSmooth) + " fps";
    statZoom.textContent = state.camera.zoom.toFixed(2).replace(/\.00$/, ".0") + "x";
    if (state.selectedId !== null) {
      updateInspector();
    }

    requestAnimationFrame(renderFrame);
  }

  function loadPreset(presetName) {
    state.bodies = Physics.createPreset(presetName);
    state.sparks = [];
    state.selectedId = null;
    state.followId = null;
    state.camera = { x: 0, y: 0, zoom: 1.0 };
    updateInspector();
    document.querySelectorAll(".pill-btn").forEach(function (btn) {
      btn.classList.toggle("active", btn.dataset.preset === presetName);
    });
  }

  function togglePause() {
    state.paused = !state.paused;
    btnPause.textContent = state.paused ? "Resume" : "Pause";
  }

  // Preset buttons
  document.querySelectorAll(".pill-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      loadPreset(btn.dataset.preset);
    });
  });

  // Tool selector
  document.querySelectorAll(".tool-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      state.tool = btn.dataset.tool;
      document.querySelectorAll(".tool-btn").forEach(function (el) {
        el.classList.toggle("active", el === btn);
      });
      canvas.style.cursor = state.tool === "pan" ? "grab" : "crosshair";
    });
  });

  btnPause.addEventListener("click", togglePause);
  btnResetView.addEventListener("click", function () {
    state.followId = null;
    state.camera = { x: 0, y: 0, zoom: 1.0 };
    updateInspector();
  });
  btnClear.addEventListener("click", function () {
    state.bodies = [];
    state.sparks = [];
    state.selectedId = null;
    state.followId = null;
    updateInspector();
  });

  rangeSpeed.addEventListener("input", function () {
    state.speedScale = parseFloat(rangeSpeed.value);
    valSpeed.textContent = state.speedScale.toFixed(1) + "x";
  });
  rangeGravity.addEventListener("input", function () {
    state.gravityScale = parseFloat(rangeGravity.value);
    valGravity.textContent = state.gravityScale.toFixed(1) + "x";
  });
  rangeTrail.addEventListener("input", function () {
    state.trailLength = parseInt(rangeTrail.value, 10);
    valTrail.textContent = String(state.trailLength);
  });
  selectCollision.addEventListener("change", function () {
    state.collisionMode = selectCollision.value;
  });
  chkGrid.addEventListener("change", function () {
    state.showGrid = chkGrid.checked;
  });
  chkVectors.addEventListener("change", function () {
    state.showVectors = chkVectors.checked;
  });
  chkAudio.addEventListener("change", function () {
    chkAudio.checked = audioEngine.setEnabled(chkAudio.checked);
  });

  btnTogglePanel.addEventListener("click", function () {
    const collapsed = sidebar.classList.toggle("collapsed");
    btnTogglePanel.textContent = collapsed ? "Show Panel" : "Hide Panel";
  });

  btnFollowBody.addEventListener("click", function () {
    if (state.selectedId === null) return;
    state.followId = state.followId === state.selectedId ? null : state.selectedId;
    updateInspector();
  });
  btnDeleteBody.addEventListener("click", function () {
    if (state.selectedId === null) return;
    state.bodies = state.bodies.filter(function (b) {
      return b.id !== state.selectedId;
    });
    if (state.followId === state.selectedId) state.followId = null;
    state.selectedId = null;
    updateInspector();
  });
  btnCloseInspector.addEventListener("click", function () {
    state.selectedId = null;
    updateInspector();
  });

  // Export & Download features
  btnSnapshot.addEventListener("click", function () {
    const link = document.createElement("a");
    link.download = "nebulaforge-cosmos-" + Date.now() + ".png";
    link.href = canvas.toDataURL("image/png");
    link.click();
  });

  btnExportJson.addEventListener("click", function () {
    const jsonStr = Physics.serializeUniverse(state.bodies, {
      speedScale: state.speedScale,
      gravityScale: state.gravityScale,
      collisionMode: state.collisionMode,
    });
    const blob = new Blob([jsonStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.download = "nebulaforge-universe.json";
    link.href = url;
    link.click();
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  });

  fileImportJson.addEventListener("change", function () {
    const file = fileImportJson.files && fileImportJson.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      try {
        const loaded = Physics.deserializeUniverse(String(reader.result));
        state.bodies = loaded.bodies;
        state.sparks = [];
        state.selectedId = null;
        state.followId = null;
        if (typeof loaded.settings.gravityScale === "number") {
          state.gravityScale = loaded.settings.gravityScale;
          rangeGravity.value = String(state.gravityScale);
          valGravity.textContent = state.gravityScale.toFixed(1) + "x";
        }
        updateInspector();
      } catch (err) {
        alert(err.message || "Could not parse universe JSON.");
      } finally {
        fileImportJson.value = "";
      }
    };
    reader.readAsText(file);
  });

  // Canvas interactions
  canvas.addEventListener("contextmenu", function (e) {
    e.preventDefault();
  });

  canvas.addEventListener("mousedown", function (e) {
    if (e.button === 2 || state.spacePressed || state.tool === "pan") {
      if (state.spacePressed) {
        state.spaceUsedForPan = true;
      }
      const worldPt = screenToWorld(e.clientX, e.clientY);
      const hit = findBodyAtWorld(worldPt.x, worldPt.y);
      if (state.tool === "pan" && e.button === 0 && hit) {
        state.selectedId = hit.id;
        updateInspector();
      }
      state.panDrag = {
        lastX: e.clientX,
        lastY: e.clientY,
      };
      return;
    }

    if (e.button === 0) {
      state.drag = {
        startX: e.clientX,
        startY: e.clientY,
        currX: e.clientX,
        currY: e.clientY,
      };
    }
  });

  window.addEventListener("mousemove", function (e) {
    if (state.panDrag) {
      const dx = e.clientX - state.panDrag.lastX;
      const dy = e.clientY - state.panDrag.lastY;
      state.followId = null;
      state.camera.x -= dx / state.camera.zoom;
      state.camera.y -= dy / state.camera.zoom;
      state.panDrag.lastX = e.clientX;
      state.panDrag.lastY = e.clientY;
    }
    if (state.drag) {
      state.drag.currX = e.clientX;
      state.drag.currY = e.clientY;
    }
  });

  window.addEventListener("mouseup", function () {
    state.panDrag = null;
    if (!state.drag) return;

    const startW = screenToWorld(state.drag.startX, state.drag.startY);
    const currW = screenToWorld(state.drag.currX, state.drag.currY);
    const dragDist = Math.hypot(
      state.drag.currX - state.drag.startX,
      state.drag.currY - state.drag.startY
    );

    if (dragDist < 5) {
      const hit = findBodyAtWorld(startW.x, startW.y);
      if (hit) {
        state.selectedId = hit.id;
        updateInspector();
        state.drag = null;
        return;
      }
    }

    const vx = (startW.x - currW.x) * 1.7;
    const vy = (startW.y - currW.y) * 1.7;
    const body = Physics.createBody(state.tool, startW.x, startW.y, vx, vy);
    state.bodies.push(body);
    state.selectedId = body.id;
    updateInspector();
    audioEngine.playChime(1.1, body.id);
    state.drag = null;
  });

  canvas.addEventListener("dblclick", function (e) {
    const worldPt = screenToWorld(e.clientX, e.clientY);
    const hit = findBodyAtWorld(worldPt.x, worldPt.y);
    if (hit) {
      state.selectedId = hit.id;
      state.followId = hit.id;
      updateInspector();
    }
  });

  canvas.addEventListener(
    "wheel",
    function (e) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      const nextZoom = Math.min(5.0, Math.max(0.18, state.camera.zoom * factor));
      state.camera.zoom = nextZoom;
    },
    { passive: false }
  );

  window.addEventListener("keydown", function (e) {
    if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "SELECT")) {
      return;
    }
    if (e.code === "Space") {
      if (!e.repeat) {
        state.spacePressed = true;
        state.spaceUsedForPan = false;
      }
      e.preventDefault();
    } else if (e.key === "p" || e.key === "P") {
      togglePause();
    } else if (e.key === "g" || e.key === "G") {
      chkGrid.checked = !chkGrid.checked;
      state.showGrid = chkGrid.checked;
    } else if (e.key === "v" || e.key === "V") {
      chkVectors.checked = !chkVectors.checked;
      state.showVectors = chkVectors.checked;
    } else if (e.key === "m" || e.key === "M") {
      chkAudio.checked = audioEngine.setEnabled(!chkAudio.checked);
    } else if (e.key === "c" || e.key === "C") {
      btnClear.click();
    }
  });

  window.addEventListener("keyup", function (e) {
    if (e.code === "Space") {
      if (state.spacePressed && !state.spaceUsedForPan) {
        togglePause();
      }
      state.spacePressed = false;
      state.spaceUsedForPan = false;
    }
  });

  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();
  requestAnimationFrame(renderFrame);
})(window);
