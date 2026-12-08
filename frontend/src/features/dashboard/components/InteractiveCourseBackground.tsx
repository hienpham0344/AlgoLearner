import { useEffect, useRef } from 'react';

export interface InteractiveCourseBackgroundProps {
  variant?: 'hero' | 'subtle';
  enableRipple?: boolean;
  accentParticles?: boolean;
  ember?: boolean;
  className?: string;
}

type Particle = {
  anchorX: number;
  anchorY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  z: number;
  radius: number;
  baseAlpha: number;
  phaseX: number;
  phaseY: number;
  driftAmp: number;
  canConnect: boolean;
  highlight: number;
  isDash: boolean;
  isAccent: boolean;
  isEmber: boolean;
};

type ParticleConfig = {
  anchorX: number;
  anchorY: number;
  z: number;
  radius: number;
  baseAlpha: number;
  driftAmp: number;
  canConnect: boolean;
  isDash?: boolean;
  isAccent?: boolean;
};

type Ripple = {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
};

// Sculpted constellation waypoints (normalized x, y) forming the organic branching
// plexus silhouette on the right half of the card, paired with local satellite nodes.
const FILAMENT_WAYPOINTS: readonly [number, number][] = [
  // Upper-mid arch
  [0.485, 0.265], [0.515, 0.195], [0.538, 0.145], [0.556, 0.088], [0.592, 0.155], [0.625, 0.215],
  // Central descending spine
  [0.618, 0.285], [0.648, 0.345], [0.622, 0.415], [0.665, 0.455], [0.695, 0.385],
  // Dense center-right triangular nexus
  [0.622, 0.555], [0.652, 0.525], [0.684, 0.575], [0.718, 0.515], [0.742, 0.475],
  [0.758, 0.535], [0.785, 0.505], [0.808, 0.538], [0.735, 0.595], [0.768, 0.635],
  // Lower-mid branch
  [0.605, 0.655], [0.638, 0.685], [0.575, 0.725], [0.522, 0.815], [0.468, 0.765],
  [0.445, 0.865], [0.515, 0.905], [0.635, 0.925], [0.672, 0.955],
  // Lower-right branch
  [0.748, 0.715], [0.778, 0.755], [0.818, 0.715], [0.805, 0.815], [0.848, 0.775],
  [0.858, 0.885], [0.888, 0.935], [0.912, 0.895],
  // Upper-right cluster
  [0.784, 0.152], [0.795, 0.128], [0.822, 0.095], [0.845, 0.145], [0.885, 0.092],
  // Far-right mid cluster
  [0.878, 0.455], [0.896, 0.335], [0.918, 0.395], [0.935, 0.465], [0.955, 0.515],
];

const AMBIENT_DUST_HERO_DESKTOP = 128;
const AMBIENT_DUST_HERO_MOBILE = 64;
const AMBIENT_DUST_SUBTLE = 28;
const INTERACTIVE_TARGET_SELECTOR = 'button, a, input, select, textarea, [role="button"]';

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function InteractiveCourseBackground({
  variant = 'hero',
  enableRipple,
  accentParticles = false,
  ember = false,
  className = '',
}: InteractiveCourseBackgroundProps = {}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const subtle = variant === 'subtle';
  const rippleEnabled = enableRipple ?? !subtle;

  useEffect(() => {
    const canvas = canvasRef.current;
    const card = canvas?.parentElement;
    const context = canvas?.getContext('2d', { alpha: true });
    if (!canvas || !card || !context) return;

    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const manageEnteredState = card.classList.contains('dashboard-learning-card');
    if (manageEnteredState) {
      if (!motionPreference.matches && !card.dataset.entered) {
        card.dataset.entered = 'false';
      } else {
        card.dataset.entered = 'true';
      }
    }

    const particles: Particle[] = [];
    const ripples: Ripple[] = [];
    const pointer = {
      x: 0,
      y: 0,
      targetX: 0,
      targetY: 0,
      vx: 0,
      vy: 0,
      strength: 0,
      targetStrength: 0,
      parallaxX: 0,
      parallaxY: 0,
      active: false,
    };

    let width = 0;
    let height = 0;
    let pixelRatio = 0;
    let maxConnectDist = 78;
    let visible = false;
    let frame = 0;
    let previousTime = 0;
    let lastPaintTime = 0;
    let elapsed = 0;

    const buildScene = () => {
      const previous = [...particles];
      const previousWidth = width;
      const previousHeight = height;

      let state = subtle ? 0x243f6a88 : 0x5f3759df;
      const nextRand = () => {
        state = Math.imul(state ^ (state >>> 15), state | 1);
        state ^= state + Math.imul(state ^ (state >>> 7), state | 61);
        return ((state ^ (state >>> 14)) >>> 0) / 4294967296;
      };

      const compact = subtle || width < 560;
      maxConnectDist = subtle
        ? clamp(width * 0.24, 48, 68)
        : clamp(Math.min(width * 0.096, 86), 52, 86);

      particles.length = 0;
      let index = 0;

      const appendParticle = (config: ParticleConfig) => {
        const old = previous[index];
        index += 1;

        particles.push({
          anchorX: config.anchorX,
          anchorY: config.anchorY,
          x: old && previousWidth ? config.anchorX + ((old.x - old.anchorX) * width) / previousWidth : config.anchorX,
          y: old && previousHeight ? config.anchorY + ((old.y - old.anchorY) * height) / previousHeight : config.anchorY,
          vx: old?.vx ?? 0,
          vy: old?.vy ?? 0,
          z: config.z,
          radius: config.radius,
          baseAlpha: config.baseAlpha,
          phaseX: nextRand() * Math.PI * 2,
          phaseY: nextRand() * Math.PI * 2,
          driftAmp: config.driftAmp,
          canConnect: config.canConnect,
          highlight: old?.highlight ?? 0,
          isDash: Boolean(config.isDash),
          isAccent: Boolean(config.isAccent),
          isEmber: ember && !subtle && config.anchorX > width * 0.48 && index % 7 === 0,
        });
      };

      // 1. Primary constellation waypoints + subtle local satellites on the right half
      const step = subtle ? 3 : compact ? 2 : 1;
      for (let i = 0; i < FILAMENT_WAYPOINTS.length; i += step) {
        const [wx, wy] = FILAMENT_WAYPOINTS[i];
        const normX = subtle
          ? clamp((wx - 0.35) * 1.35, 0.12, 0.94)
          : compact
            ? clamp(wx * 0.9 + 0.09, 0.48, 0.97)
            : wx;
        const normY = wy;
        const z = 0.45 + nextRand() * 0.55;

        appendParticle({
          anchorX: normX * width,
          anchorY: normY * height,
          z,
          radius: (subtle ? 0.8 : 0.95) + Math.pow(z, 1.2) * (subtle ? 0.55 : 0.8),
          baseAlpha: (subtle ? 0.2 : 0.26) + z * (subtle ? 0.24 : 0.35),
          driftAmp: (subtle ? 1.1 : 1.9) + nextRand() * (subtle ? 1.2 : 2.3),
          canConnect: true,
        });

        // Add a close satellite node for every second waypoint on desktop hero to enrich micro-triangles
        if (!compact && i % 2 === 0) {
          const angle = nextRand() * Math.PI * 2;
          const distX = (0.018 + nextRand() * 0.026) * Math.cos(angle);
          const distY = (0.035 + nextRand() * 0.055) * Math.sin(angle);
          const satZ = 0.4 + nextRand() * 0.45;

          appendParticle({
            anchorX: clamp(normX + distX, 0.42, 0.97) * width,
            anchorY: clamp(normY + distY, 0.05, 0.95) * height,
            z: satZ,
            radius: 0.8 + satZ * 0.65,
            baseAlpha: 0.2 + satZ * 0.28,
            driftAmp: 2.1 + nextRand() * 2.4,
            canConnect: true,
          });
        }
      }

      // 2. Buoyant ambient starfield/dust particles across the card
      const dustCount = subtle
        ? AMBIENT_DUST_SUBTLE
        : compact
          ? AMBIENT_DUST_HERO_MOBILE
          : AMBIENT_DUST_HERO_DESKTOP;

      for (let i = 0; i < dustCount; i += 1) {
        const z = 0.22 + nextRand() * 0.78;
        const anchorX = (0.02 + nextRand() * 0.96) * width;
        const anchorY = (0.04 + nextRand() * 0.92) * height;
        const rightWeight = subtle ? 0.85 : clamp((anchorX / Math.max(width, 1) - 0.08) / 0.45, 0.5, 1);

        appendParticle({
          anchorX,
          anchorY,
          z,
          radius: (subtle ? 0.55 : 0.65) + nextRand() * (subtle ? 0.65 : 0.9),
          baseAlpha: ((subtle ? 0.12 : 0.15) + z * (subtle ? 0.22 : 0.3)) * rightWeight,
          driftAmp: (subtle ? 0.9 : 1.4) + nextRand() * (subtle ? 1.1 : 2.0),
          canConnect: false,
          isDash: !subtle && z > 0.68,
          isAccent: accentParticles && i % 15 === 4,
        });
      }
    };

    const draw = () => {
      context.clearRect(0, 0, width, height);
      if (width <= 0 || height <= 0) return;

      const repelRadius = subtle ? 84 : width < 560 ? 96 : 132;

      // 0. Subtle interactive cursor aura sheen
      if (pointer.strength > 0.01) {
        const glowRadius = repelRadius * 1.1;
        const grad = context.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, glowRadius);
        const centerAlpha = (subtle ? 0.035 : 0.055) * pointer.strength;
        const midAlpha = (subtle ? 0.012 : 0.022) * pointer.strength;
        grad.addColorStop(0, `rgba(255, 255, 255, ${centerAlpha.toFixed(3)})`);
        grad.addColorStop(0.5, `rgba(210, 224, 245, ${midAlpha.toFixed(3)})`);
        grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        context.fillStyle = grad;
        context.beginPath();
        context.arc(pointer.x, pointer.y, glowRadius, 0, Math.PI * 2);
        context.fill();
      }

      // 1. Soft click ripple rings
      for (let i = 0; i < ripples.length; i += 1) {
        const rp = ripples[i];
        const progress = rp.radius / rp.maxRadius;
        const ringAlpha = (1 - progress) * (1 - progress) * 0.16;
        if (ringAlpha > 0.005) {
          context.strokeStyle = `rgba(226, 234, 246, ${ringAlpha.toFixed(3)})`;
          context.lineWidth = 1;
          context.beginPath();
          context.arc(rp.x, rp.y, rp.radius, 0, Math.PI * 2);
          context.stroke();
        }
      }

      // 2. Delicate constellation / plexus lines between nearby connectable nodes
      const maxDistSq = maxConnectDist * maxConnectDist;
      context.lineWidth = subtle ? 0.55 : 0.62;

      for (let i = 0; i < particles.length; i += 1) {
        const a = particles[i];
        if (!a.canConnect) continue;

        for (let j = i + 1; j < particles.length; j += 1) {
          const b = particles[j];
          if (!b.canConnect) continue;

          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const distSq = dx * dx + dy * dy;
          if (distSq >= maxDistSq) continue;

          const dist = Math.sqrt(distSq);
          const proximity = 1 - dist / maxConnectDist;
          const smoothProx = proximity * proximity;
          const cursorBoost = (a.highlight + b.highlight) * 0.5;
          const alpha =
            smoothProx * ((subtle ? 0.14 : 0.19) + ((a.z + b.z) * 0.5) * 0.11) +
            smoothProx * cursorBoost * (subtle ? 0.14 : 0.24);

          if (alpha <= 0.005) continue;

          const emberLine = ember && (a.isEmber || b.isEmber) && (i + j) % 4 === 0;
          context.strokeStyle = emberLine
            ? `rgba(214, 69, 39, ${clamp(alpha * 0.7, 0, 0.34).toFixed(3)})`
            : `rgba(216, 224, 236, ${clamp(alpha, 0, 0.68).toFixed(3)})`;
          context.beginPath();
          context.moveTo(a.x, a.y);
          context.lineTo(b.x, b.y);
          context.stroke();
        }
      }

      // 3. Monochrome constellation vertices & ambient particles (subtle stretch when pushed)
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        const twinkle = 0.9 + 0.1 * Math.sin(elapsed * 1.15 + p.phaseX);
        const speed = Math.hypot(p.vx, p.vy);
        const alpha = clamp(
          p.baseAlpha * twinkle + p.highlight * (subtle ? 0.24 : 0.36) + Math.min(speed * 0.03, 0.16),
          0.06,
          0.92,
        );
        const radius = p.radius * (1 + p.highlight * (subtle ? 0.2 : 0.34));

        const emberPulse = p.isEmber ? 0.84 + 0.16 * Math.sin(elapsed * 0.7 + p.phaseY) : 1;
        context.fillStyle = p.isEmber
          ? `rgba(${i % 3 === 0 ? '240, 120, 93' : '214, 69, 39'}, ${(alpha * emberPulse).toFixed(3)})`
          : p.isAccent
            ? `rgba(214, 69, 39, ${clamp(alpha * 0.72, 0.08, 0.52).toFixed(3)})`
            : `rgba(230, 236, 246, ${alpha.toFixed(3)})`;
        if (p.isDash && (speed > 0.65 || p.highlight > 0.18)) {
          const angle =
            speed > 0.45 ? Math.atan2(p.vy, p.vx) : Math.atan2(p.y - pointer.y, p.x - pointer.x);
          const stretch = clamp(1 + speed * 0.34 + p.highlight * 0.9, 1, 2.2);
          context.save();
          context.translate(p.x, p.y);
          context.rotate(angle);
          context.beginPath();
          context.ellipse(0, 0, radius * stretch, radius * 0.85, 0, 0, Math.PI * 2);
          context.fill();
          context.restore();
        } else {
          context.beginPath();
          context.arc(p.x, p.y, radius, 0, Math.PI * 2);
          context.fill();
        }
      }
    };

    const resize = () => {
      const bounds = card.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const nextWidth = Math.round(bounds.width);
      const nextHeight = Math.round(bounds.height);
      if (nextWidth === width && nextHeight === height && ratio === pixelRatio) return;

      width = nextWidth;
      height = nextHeight;
      pixelRatio = ratio;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);

      buildScene();
      draw();
    };

    const animate = (time: number) => {
      frame = 0;
      if (!visible || document.hidden || motionPreference.matches) return;
      frame = window.requestAnimationFrame(animate);
      // Keep pointer interactions and ripples at 60fps while reducing idle canvas work.
      if (!pointer.active && pointer.strength < 0.02 && ripples.length === 0 && lastPaintTime && time - lastPaintTime < 50) {
        return;
      }
      lastPaintTime = time;

      const rawDelta = previousTime ? time - previousTime : 16.67;
      previousTime = time;
      const dt = clamp(rawDelta / 16.67, 0.25, 2.0);
      elapsed += dt * (subtle ? 0.01 : 0.015);

      const prevPointerX = pointer.x;
      const prevPointerY = pointer.y;
      const pointerLerp = 1 - Math.pow(1 - 0.22, dt);
      const strengthLerp = 1 - Math.pow(1 - (pointer.active ? 0.14 : 0.065), dt);
      pointer.x += (pointer.targetX - pointer.x) * pointerLerp;
      pointer.y += (pointer.targetY - pointer.y) * pointerLerp;
      pointer.strength += (pointer.targetStrength - pointer.strength) * strengthLerp;
      pointer.vx = (pointer.x - prevPointerX) / dt;
      pointer.vy = (pointer.y - prevPointerY) / dt;

      const targetParallaxX = width > 0 ? (pointer.x / width - 0.5) * pointer.strength : 0;
      const targetParallaxY = height > 0 ? (pointer.y / height - 0.5) * pointer.strength : 0;
      pointer.parallaxX += (targetParallaxX - pointer.parallaxX) * 0.08 * dt;
      pointer.parallaxY += (targetParallaxY - pointer.parallaxY) * 0.08 * dt;

      for (let i = ripples.length - 1; i >= 0; i -= 1) {
        ripples[i].radius += 5.8 * dt;
        if (ripples[i].radius >= ripples[i].maxRadius) {
          ripples.splice(i, 1);
        }
      }

      const repelRadius = subtle ? 84 : width < 560 ? 96 : 132;
      const baseForce = subtle ? 0.95 : 2.1;
      const springStiffness = subtle ? 0.036 : 0.03;
      const swirlFactor = subtle ? 0.06 : 0.1;
      const wakeFactor = subtle ? 0.01 : 0.025;
      const damping = Math.pow(0.875, dt);
      const clampedVx = clamp(pointer.vx, -16, 16);
      const clampedVy = clamp(pointer.vy, -16, 16);

      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        const depthScale = 0.48 + p.z * 0.58;

        const driftX = (
          Math.sin(elapsed + p.phaseX) * p.driftAmp
          + Math.cos(elapsed * 0.52 - p.phaseY) * (p.driftAmp * 0.45)
        ) * depthScale;
        const driftY = (
          Math.cos(elapsed * 0.84 + p.phaseY) * p.driftAmp
          + Math.sin(elapsed * 0.46 + p.phaseX) * (p.driftAmp * 0.45)
        ) * depthScale;

        const parallaxX = pointer.parallaxX * (p.z - 0.5) * (subtle ? 4 : 8);
        const parallaxY = pointer.parallaxY * (p.z - 0.5) * (subtle ? 3 : 6);

        const targetX = p.anchorX + driftX + parallaxX;
        const targetY = p.anchorY + driftY + parallaxY;

        let fx = (targetX - p.x) * springStiffness;
        let fy = (targetY - p.y) * springStiffness;
        let targetHighlight = 0;

        if (pointer.strength > 0.002) {
          const dx = p.x - pointer.x;
          const dy = p.y - pointer.y;
          const distance = Math.hypot(dx, dy) || 0.001;

          if (distance < repelRadius) {
            const proximity = 1 - distance / repelRadius;
            const smoothProx = proximity * proximity * (3 - 2 * proximity);
            const force = smoothProx * pointer.strength * baseForce * depthScale;
            const nx = dx / distance;
            const ny = dy / distance;
            const swirl = force * swirlFactor;

            fx += nx * force - ny * swirl + clampedVx * smoothProx * wakeFactor * depthScale;
            fy += ny * force + nx * swirl + clampedVy * smoothProx * wakeFactor * depthScale;
            targetHighlight = Math.max(targetHighlight, smoothProx * pointer.strength * (subtle ? 0.65 : 1));
          }
        }

        for (let r = 0; r < ripples.length; r += 1) {
          const rp = ripples[r];
          const dx = p.x - rp.x;
          const dy = p.y - rp.y;
          const distance = Math.hypot(dx, dy) || 0.001;
          const band = Math.abs(distance - rp.radius);
          if (band < 34) {
            const wave = (1 - band / 34) * (1 - rp.radius / rp.maxRadius);
            const waveForce = wave * 1.8 * depthScale;
            fx += (dx / distance) * waveForce;
            fy += (dy / distance) * waveForce;
            targetHighlight = Math.max(targetHighlight, wave * 0.75);
          }
        }

        p.highlight += (targetHighlight - p.highlight) * 0.15 * dt;
        p.vx = (p.vx + fx * dt) * damping;
        p.vy = (p.vy + fy * dt) * damping;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }

      draw();
    };

    const start = () => {
      if (frame || !visible || document.hidden || motionPreference.matches) return;
      previousTime = performance.now();
      lastPaintTime = 0;
      frame = window.requestAnimationFrame(animate);
    };

    const stop = () => {
      if (!frame) return;
      window.cancelAnimationFrame(frame);
      frame = 0;
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      const bounds = card.getBoundingClientRect();
      const nextX = event.clientX - bounds.left;
      const nextY = event.clientY - bounds.top;

      if (!pointer.active && pointer.strength < 0.04) {
        pointer.x = nextX;
        pointer.y = nextY;
      }
      pointer.targetX = nextX;
      pointer.targetY = nextY;
      pointer.targetStrength = 1;
      pointer.active = true;
    };

    const onPointerLeave = () => {
      pointer.targetStrength = 0;
      pointer.active = false;
    };

    const onPointerDown = (event: PointerEvent) => {
      if (!rippleEnabled || event.pointerType === 'touch' || motionPreference.matches) return;
      if ((event.target as Element | null)?.closest(INTERACTIVE_TARGET_SELECTOR)) return;
      const bounds = card.getBoundingClientRect();
      ripples.push({
        x: event.clientX - bounds.left,
        y: event.clientY - bounds.top,
        radius: 8,
        maxRadius: Math.max(width * 0.3, 190),
      });
    };

    const onVisibilityChange = () => {
      if (document.hidden) stop();
      else start();
    };

    const onMotionChange = () => {
      if (motionPreference.matches) {
        stop();
        if (manageEnteredState) card.dataset.entered = 'true';
        pointer.targetStrength = 0;
        pointer.strength = 0;
        pointer.active = false;
        ripples.length = 0;
        for (const p of particles) {
          p.x = p.anchorX;
          p.y = p.anchorY;
          p.vx = 0;
          p.vy = 0;
          p.highlight = 0;
        }
        draw();
      } else {
        start();
      }
    };

    const resizeObserver = new ResizeObserver(resize);
    const intersectionObserver = new IntersectionObserver(
      ([entry]) => {
        visible = Boolean(entry?.isIntersecting);
        if (visible) {
          if (manageEnteredState && card.dataset.entered === 'false') {
            window.requestAnimationFrame(() => {
              card.dataset.entered = 'true';
            });
          }
          start();
        } else {
          stop();
        }
      },
      { threshold: 0.06 },
    );

    resizeObserver.observe(card);
    intersectionObserver.observe(card);
    card.addEventListener('pointermove', onPointerMove, { passive: true });
    card.addEventListener('pointerleave', onPointerLeave, { passive: true });
    card.addEventListener('pointercancel', onPointerLeave, { passive: true });
    if (rippleEnabled) {
      card.addEventListener('pointerdown', onPointerDown, { passive: true });
    }
    document.addEventListener('visibilitychange', onVisibilityChange);
    motionPreference.addEventListener('change', onMotionChange);
    resize();

    return () => {
      stop();
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      card.removeEventListener('pointermove', onPointerMove);
      card.removeEventListener('pointerleave', onPointerLeave);
      card.removeEventListener('pointercancel', onPointerLeave);
      if (rippleEnabled) {
        card.removeEventListener('pointerdown', onPointerDown);
      }
      document.removeEventListener('visibilitychange', onVisibilityChange);
      motionPreference.removeEventListener('change', onMotionChange);
    };
  }, [subtle, rippleEnabled, accentParticles, ember]);

  return (
    <canvas
      className={`dashboard-course-canvas absolute inset-0 block w-full h-full pointer-events-none ${className}`.trim()}
      ref={canvasRef}
      aria-hidden="true"
    />
  );
}
