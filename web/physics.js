(function (global) {
  "use strict";

  const BASE_G = 120;
  const SOFTENING_SQ = 36;
  const MAX_TRAIL_CAP = 180;

  const BODY_ARCHETYPES = {
    asteroid: {
      label: "Asteroid",
      mass: 1.5,
      radius: 3.4,
      colors: ["#9be7ff", "#c5d8ff", "#7ee8fa"],
      isStar: false,
      isBlackHole: false,
    },
    planet: {
      label: "Planet",
      mass: 18,
      radius: 7.5,
      colors: ["#4e9cff", "#42e3b5", "#f776a9", "#69b7ff"],
      isStar: false,
      isBlackHole: false,
    },
    giant: {
      label: "Gas Giant",
      mass: 75,
      radius: 12.5,
      colors: ["#ff9d5c", "#f4b96a", "#d97cff"],
      isStar: false,
      isBlackHole: false,
    },
    star: {
      label: "Star",
      mass: 2200,
      radius: 20,
      colors: ["#ffd86b", "#ffb347", "#99d6ff"],
      isStar: true,
      isBlackHole: false,
    },
    blackhole: {
      label: "Black Hole",
      mass: 9500,
      radius: 16,
      colors: ["#b57bff"],
      isStar: false,
      isBlackHole: true,
    },
  };

  let nextId = 1;

  function pickColor(palette, indexSeed) {
    const idx = Math.abs(Math.floor(indexSeed)) % palette.length;
    return palette[idx];
  }

  function createBody(kind, x, y, vx, vy, overrides) {
    const spec = BODY_ARCHETYPES[kind] || BODY_ARCHETYPES.planet;
    const extra = overrides || {};
    const id = extra.id || nextId++;
    if (id >= nextId) {
      nextId = id + 1;
    }
    return {
      id: id,
      kind: kind in BODY_ARCHETYPES ? kind : "planet",
      name: extra.name || spec.label + " #" + id,
      x: x,
      y: y,
      vx: vx || 0,
      vy: vy || 0,
      ax: 0,
      ay: 0,
      mass: typeof extra.mass === "number" ? extra.mass : spec.mass,
      radius: typeof extra.radius === "number" ? extra.radius : spec.radius,
      color: extra.color || pickColor(spec.colors, id),
      isStar: typeof extra.isStar === "boolean" ? extra.isStar : spec.isStar,
      isBlackHole:
        typeof extra.isBlackHole === "boolean" ? extra.isBlackHole : spec.isBlackHole,
      trail: Array.isArray(extra.trail) ? extra.trail.slice(-MAX_TRAIL_CAP) : [],
    };
  }

  function circularSpeed(centralMass, radius, gravityScale) {
    const g = BASE_G * (gravityScale || 1);
    const r2 = radius * radius;
    const denom = Math.pow(r2 + SOFTENING_SQ, 1.5);
    return Math.sqrt((g * centralMass * r2) / Math.max(denom, 1e-6));
  }

  function computeAccelerations(bodies, gConst) {
    const n = bodies.length;
    for (let i = 0; i < n; i++) {
      bodies[i].ax = 0;
      bodies[i].ay = 0;
    }

    for (let i = 0; i < n; i++) {
      const a = bodies[i];
      for (let j = i + 1; j < n; j++) {
        const b = bodies[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distSq = dx * dx + dy * dy + SOFTENING_SQ;
        const invDist = 1 / Math.sqrt(distSq);
        const factor = gConst * invDist * invDist * invDist;

        const fx = dx * factor;
        const fy = dy * factor;
        a.ax += fx * b.mass;
        a.ay += fy * b.mass;
        b.ax -= fx * a.mass;
        b.ay -= fy * a.mass;
      }
    }
  }

  function resolveCollisions(bodies, mode) {
    const events = [];
    if (mode === "pass" || bodies.length < 2) {
      return { bodies: bodies, events: events };
    }

    if (mode === "bounce") {
      for (let i = 0; i < bodies.length; i++) {
        const a = bodies[i];
        for (let j = i + 1; j < bodies.length; j++) {
          const b = bodies[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const minDist = a.radius + b.radius;
          const distSq = dx * dx + dy * dy;
          if (distSq >= minDist * minDist || distSq < 1e-8) {
            continue;
          }
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = minDist - dist;
          const totalMass = a.mass + b.mass;

          a.x -= nx * overlap * (b.mass / totalMass);
          a.y -= ny * overlap * (b.mass / totalMass);
          b.x += nx * overlap * (a.mass / totalMass);
          b.y += ny * overlap * (a.mass / totalMass);

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const velAlongNormal = rvx * nx + rvy * ny;
          if (velAlongNormal > 0) {
            continue;
          }

          const restitution = 0.88;
          const impulse =
            (-(1 + restitution) * velAlongNormal) / (1 / a.mass + 1 / b.mass);
          a.vx -= (impulse / a.mass) * nx;
          a.vy -= (impulse / a.mass) * ny;
          b.vx += (impulse / b.mass) * nx;
          b.vy += (impulse / b.mass) * ny;

          events.push({
            type: "bounce",
            x: (a.x + b.x) * 0.5,
            y: (a.y + b.y) * 0.5,
            color: a.mass >= b.mass ? b.color : a.color,
            intensity: Math.min(2.5, Math.abs(velAlongNormal) * 0.015),
          });
        }
      }
      return { bodies: bodies, events: events };
    }

    // Default: momentum-conserving merge
    const removed = new Set();
    for (let i = 0; i < bodies.length; i++) {
      if (removed.has(i)) continue;
      const a = bodies[i];
      for (let j = i + 1; j < bodies.length; j++) {
        if (removed.has(j)) continue;
        const b = bodies[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const triggerDist = (a.radius + b.radius) * 0.85;
        if (dx * dx + dy * dy > triggerDist * triggerDist) {
          continue;
        }

        const winner = a.mass >= b.mass ? a : b;
        const loser = winner === a ? b : a;
        const loserIndex = winner === a ? j : i;
        const totalMass = winner.mass + loser.mass;

        winner.x = (winner.x * winner.mass + loser.x * loser.mass) / totalMass;
        winner.y = (winner.y * winner.mass + loser.y * loser.mass) / totalMass;
        winner.vx = (winner.vx * winner.mass + loser.vx * loser.mass) / totalMass;
        winner.vy = (winner.vy * winner.mass + loser.vy * loser.mass) / totalMass;
        winner.mass = totalMass;

        if (!winner.isBlackHole) {
          const mergedArea =
            winner.radius * winner.radius + loser.radius * loser.radius * 0.7;
          winner.radius = Math.min(42, Math.sqrt(mergedArea));
        } else {
          winner.radius = Math.min(34, winner.radius + loser.radius * 0.08);
        }

        if (loser.isBlackHole) {
          winner.isBlackHole = true;
          winner.isStar = false;
          winner.kind = "blackhole";
          winner.color = "#b57bff";
        } else if (winner.mass >= 1600 && !winner.isBlackHole) {
          winner.isStar = true;
          winner.kind = "star";
        }

        events.push({
          type: "merge",
          x: loser.x,
          y: loser.y,
          color: loser.color,
          intensity: Math.min(3, Math.log10(Math.max(10, loser.mass)) + 0.5),
          survivorId: winner.id,
          absorbedId: loser.id,
        });

        removed.add(loserIndex);
        if (loserIndex === i) break;
      }
    }

    if (removed.size === 0) {
      return { bodies: bodies, events: events };
    }
    const nextBodies = bodies.filter(function (_, idx) {
      return !removed.has(idx);
    });
    return { bodies: nextBodies, events: events };
  }

  function stepSimulation(bodies, options, dt) {
    const opts = options || {};
    const gravityScale = typeof opts.gravityScale === "number" ? opts.gravityScale : 1;
    const trailLength =
      typeof opts.trailLength === "number" ? Math.min(MAX_TRAIL_CAP, opts.trailLength) : 70;
    const collisionMode = opts.collisionMode || "merge";
    const substeps = 4;
    const subDt = dt / substeps;
    const gConst = BASE_G * gravityScale;

    let current = bodies;
    const allEvents = [];

    for (let s = 0; s < substeps; s++) {
      computeAccelerations(current, gConst);
      for (let i = 0; i < current.length; i++) {
        const b = current[i];
        b.vx += 0.5 * b.ax * subDt;
        b.vy += 0.5 * b.ay * subDt;
        b.x += b.vx * subDt;
        b.y += b.vy * subDt;
      }
      computeAccelerations(current, gConst);
      for (let i = 0; i < current.length; i++) {
        const b = current[i];
        b.vx += 0.5 * b.ax * subDt;
        b.vy += 0.5 * b.ay * subDt;
      }
      const res = resolveCollisions(current, collisionMode);
      current = res.bodies;
      for (let e = 0; e < res.events.length; e++) {
        allEvents.push(res.events[e]);
      }
    }

    for (let i = 0; i < current.length; i++) {
      const b = current[i];
      if (trailLength <= 0) {
        b.trail.length = 0;
      } else {
        b.trail.push({ x: b.x, y: b.y });
        if (b.trail.length > trailLength) {
          b.trail.splice(0, b.trail.length - trailLength);
        }
      }
    }

    return { bodies: current, events: allEvents };
  }

  function predictTrajectory(bodies, candidate, gravityScale, steps, dt) {
    const gConst = BASE_G * (gravityScale || 1);
    const totalSteps = steps || 110;
    const stepDt = dt || 0.032;
    const attractors = bodies
      .slice()
      .sort(function (a, b) {
        return b.mass - a.mass;
      })
      .slice(0, 48);

    let px = candidate.x;
    let py = candidate.y;
    let pvx = candidate.vx;
    let pvy = candidate.vy;
    const path = [{ x: px, y: py }];

    for (let step = 0; step < totalSteps; step++) {
      let ax = 0;
      let ay = 0;
      for (let i = 0; i < attractors.length; i++) {
        const m = attractors[i];
        const dx = m.x - px;
        const dy = m.y - py;
        const distSq = dx * dx + dy * dy + SOFTENING_SQ;
        const invDist = 1 / Math.sqrt(distSq);
        const factor = gConst * m.mass * invDist * invDist * invDist;
        ax += dx * factor;
        ay += dy * factor;
      }
      pvx += ax * stepDt;
      pvy += ay * stepDt;
      px += pvx * stepDt;
      py += pvy * stepDt;
      path.push({ x: px, y: py });
    }
    return path;
  }

  function buildOrbitRing(centerX, centerY, centralMass, count, minR, maxR, kind, cwSign) {
    const list = [];
    const sign = cwSign || 1;
    for (let i = 0; i < count; i++) {
      const t = i / Math.max(1, count);
      const angle = t * Math.PI * 2 + (i % 5) * 0.27;
      const r = minR + ((i * 37) % 100) * 0.01 * (maxR - minR);
      const speed = circularSpeed(centralMass, r, 1) * (0.94 + ((i * 13) % 11) * 0.01);
      const x = centerX + Math.cos(angle) * r;
      const y = centerY + Math.sin(angle) * r;
      const vx = -Math.sin(angle) * speed * sign;
      const vy = Math.cos(angle) * speed * sign;
      list.push(createBody(kind, x, y, vx, vy));
    }
    return list;
  }

  function createPreset(name) {
    nextId = 1;
    if (name === "solar") {
      const sunMass = 3600;
      const sun = createBody("star", 0, 0, 0, 0, {
        name: "Helios",
        mass: sunMass,
        radius: 24,
        color: "#ffd86b",
      });
      const planets = [
        { name: "Cinder", r: 95, mass: 8, radius: 5, color: "#ff8c69" },
        { name: "Veridia", r: 165, mass: 22, radius: 8.5, color: "#4ed9ff" },
        { name: "Terra-IX", r: 255, mass: 34, radius: 10, color: "#4e9cff" },
        { name: "Aurelia", r: 375, mass: 85, radius: 14, color: "#f6b26b" },
      ];
      const bodies = [sun];
      planets.forEach(function (p, idx) {
        const angle = idx * 1.35;
        const speed = circularSpeed(sunMass, p.r, 1);
        const px = Math.cos(angle) * p.r;
        const py = Math.sin(angle) * p.r;
        const vx = -Math.sin(angle) * speed;
        const vy = Math.cos(angle) * speed;
        const planet = createBody("planet", px, py, vx, vy, {
          name: p.name,
          mass: p.mass,
          radius: p.radius,
          color: p.color,
        });
        bodies.push(planet);

        if (p.name === "Terra-IX") {
          const moonR = 24;
          const moonSpeed = circularSpeed(p.mass, moonR, 1);
          bodies.push(
            createBody("asteroid", px + moonR, py, vx, vy + moonSpeed, {
              name: "Selene",
              mass: 0.7,
              radius: 2.8,
              color: "#dce8ff",
            })
          );
        }
      });
      return bodies.concat(buildOrbitRing(0, 0, sunMass, 24, 305, 330, "asteroid", 1));
    }

    if (name === "binary") {
      const m = 2400;
      const sep = 95;
      // Two equal masses orbiting barycenter at distance sep from origin:
      // a = G*m*(2*sep) / ((2*sep)^2 + eps^2)^(3/2) = v^2 / sep
      const g = BASE_G;
      const speed = Math.sqrt(
        (2 * g * m * sep * sep) / Math.pow(4 * sep * sep + SOFTENING_SQ, 1.5)
      );
      const starA = createBody("star", -sep, 0, 0, -speed, {
        name: "Alpha",
        mass: m,
        radius: 19,
        color: "#ffd66b",
      });
      const starB = createBody("star", sep, 0, 0, speed, {
        name: "Beta",
        mass: m,
        radius: 17,
        color: "#76d1ff",
      });
      const outers = buildOrbitRing(0, 0, m * 2, 14, 240, 410, "planet", 1);
      return [starA, starB].concat(outers);
    }

    if (name === "galaxy") {
      const coreMass = 5200;
      const g1 = createBody("blackhole", -210, -70, 52, 12, {
        name: "Core A",
        mass: coreMass,
        radius: 14,
      });
      const g2 = createBody("blackhole", 210, 70, -52, -12, {
        name: "Core B",
        mass: coreMass,
        radius: 14,
      });
      const arm1 = buildOrbitRing(g1.x, g1.y, coreMass, 48, 45, 165, "asteroid", 1).map(
        function (b) {
          b.vx += g1.vx;
          b.vy += g1.vy;
          b.color = "#6be5ff";
          return b;
        }
      );
      const arm2 = buildOrbitRing(g2.x, g2.y, coreMass, 48, 45, 165, "asteroid", -1).map(
        function (b) {
          b.vx += g2.vx;
          b.vy += g2.vy;
          b.color = "#ff85c8";
          return b;
        }
      );
      return [g1, g2].concat(arm1, arm2);
    }

    if (name === "chaos") {
      const bodies = [];
      const count = 10;
      const r = 185;
      const starMass = 1200;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2;
        const speed = 95 + (i % 2 === 0 ? 12 : -8);
        bodies.push(
          createBody(
            "star",
            Math.cos(angle) * r,
            Math.sin(angle) * r,
            -Math.sin(angle) * speed,
            Math.cos(angle) * speed,
            {
              mass: starMass,
              radius: 13,
              color: i % 2 === 0 ? "#ffd46b" : "#ff7db4",
            }
          )
        );
      }
      return bodies;
    }

    if (name === "slingshot") {
      const sunMass = 4200;
      const sun = createBody("star", -90, 0, 0, 0, {
        name: "Beacon Star",
        mass: sunMass,
        radius: 23,
        color: "#ffe074",
      });
      const giantR = 235;
      const giantV = circularSpeed(sunMass, giantR, 1);
      const giant = createBody("giant", -90 + giantR, 0, 0, giantV, {
        name: "Slingshot Giant",
        mass: 210,
        radius: 16,
        color: "#ff9a5b",
      });
      const probe = createBody("planet", 260, -180, -95, 25, {
        name: "Voyager Probe",
        mass: 5,
        radius: 6,
        color: "#69f0ff",
      });
      return [sun, giant, probe];
    }

    // Default: "blackhole" accretion disk
    const bhMass = 10500;
    const bh = createBody("blackhole", 0, 0, 0, 0, {
      name: "Sagittarius-X",
      mass: bhMass,
      radius: 18,
    });
    const innerDisk = buildOrbitRing(0, 0, bhMass, 72, 65, 210, "asteroid", 1).map(
      function (b, idx) {
        b.color = idx % 3 === 0 ? "#ff9b6a" : idx % 3 === 1 ? "#c78dff" : "#67e8ff";
        return b;
      }
    );
    const outerPlanets = buildOrbitRing(0, 0, bhMass, 6, 240, 360, "planet", 1);
    return [bh].concat(innerDisk, outerPlanets);
  }

  function serializeUniverse(bodies, settings) {
    return JSON.stringify(
      {
        format: "nebulaforge-universe-v1",
        savedAt: new Date().toISOString(),
        settings: settings || {},
        bodies: bodies.map(function (b) {
          return {
            id: b.id,
            kind: b.kind,
            name: b.name,
            x: Number(b.x.toFixed(3)),
            y: Number(b.y.toFixed(3)),
            vx: Number(b.vx.toFixed(3)),
            vy: Number(b.vy.toFixed(3)),
            mass: b.mass,
            radius: b.radius,
            color: b.color,
            isStar: b.isStar,
            isBlackHole: b.isBlackHole,
          };
        }),
      },
      null,
      2
    );
  }

  function deserializeUniverse(rawText) {
    const parsed = JSON.parse(rawText);
    if (!parsed || !Array.isArray(parsed.bodies)) {
      throw new Error("Invalid NebulaForge universe JSON: missing bodies array.");
    }
    const bodies = parsed.bodies.map(function (item) {
      if (
        typeof item.x !== "number" ||
        typeof item.y !== "number" ||
        !isFinite(item.x) ||
        !isFinite(item.y)
      ) {
        throw new Error("Invalid body coordinates in universe file.");
      }
      return createBody(item.kind || "planet", item.x, item.y, item.vx || 0, item.vy || 0, {
        id: typeof item.id === "number" ? item.id : undefined,
        name: typeof item.name === "string" ? item.name : undefined,
        mass: typeof item.mass === "number" && item.mass > 0 ? item.mass : undefined,
        radius: typeof item.radius === "number" && item.radius > 0 ? item.radius : undefined,
        color: typeof item.color === "string" ? item.color : undefined,
        isStar: typeof item.isStar === "boolean" ? item.isStar : undefined,
        isBlackHole: typeof item.isBlackHole === "boolean" ? item.isBlackHole : undefined,
      });
    });
    return {
      bodies: bodies,
      settings: parsed.settings && typeof parsed.settings === "object" ? parsed.settings : {},
    };
  }

  global.NebulaForge = global.NebulaForge || {};
  global.NebulaForge.Physics = {
    BASE_G: BASE_G,
    BODY_ARCHETYPES: BODY_ARCHETYPES,
    createBody: createBody,
    circularSpeed: circularSpeed,
    stepSimulation: stepSimulation,
    predictTrajectory: predictTrajectory,
    createPreset: createPreset,
    serializeUniverse: serializeUniverse,
    deserializeUniverse: deserializeUniverse,
  };
})(window);
