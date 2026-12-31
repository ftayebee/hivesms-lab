"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * Hero WebGL scene: a rippling field of points (the network) with message packets travelling
 * along arcs into a single point (your customer's phone). three.js is loaded on demand so it
 * never blocks first paint, rendering pauses off-screen, and reduced-motion users get one still frame.
 * `packets={false}` leaves out the travelling packets.
 */
export function FlowScene({ className, packets = true }: { className?: string; packets?: boolean }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let disposed = false;
    let cleanup = () => {};

    import("three").then((THREE) => {
      if (disposed) return;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      let renderer: InstanceType<typeof THREE.WebGLRenderer>;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
      } catch {
        return; // No WebGL: the CSS gradient behind the canvas is the fallback.
      }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
      renderer.setClearColor(0x000000, 0);
      renderer.domElement.style.cssText = "width:100%;height:100%;display:block";
      el.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 200);
      camera.position.set(0, 7, 22);
      camera.lookAt(0, 0, 0);

      /* ---- Wave field of points ---- */
      const COLS = 150;
      const ROWS = 70;
      const pos = new Float32Array(COLS * ROWS * 3);
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          const i = (y * COLS + x) * 3;
          pos[i] = (x / (COLS - 1) - 0.5) * 70;
          pos[i + 1] = 0;
          pos[i + 2] = (y / (ROWS - 1) - 0.5) * 34;
        }
      }
      const fieldGeo = new THREE.BufferGeometry();
      fieldGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      const fieldMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uMouse: { value: new THREE.Vector2(0, 0) },
          uPixel: { value: renderer.getPixelRatio() },
        },
        vertexShader: /* glsl */ `
          uniform float uTime; uniform vec2 uMouse; uniform float uPixel;
          varying float vH; varying float vFade;
          void main() {
            vec3 p = position;
            float w = sin(p.x * 0.18 + uTime * 0.7) * 0.9
                    + sin(p.z * 0.32 + uTime * 0.9) * 0.6
                    + sin((p.x + p.z) * 0.08 - uTime * 0.5) * 1.1;
            float d = distance(p.xz, uMouse * vec2(30.0, 14.0));
            w += exp(-d * d * 0.02) * 1.6 * sin(uTime * 2.0 - d * 0.5);
            p.y = w;
            vH = w;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            vFade = smoothstep(-60.0, -8.0, mv.z) * (1.0 - smoothstep(28.0, 35.0, abs(p.x)));
            gl_PointSize = uPixel * (3.4 + w * 0.7) * (20.0 / -mv.z);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          varying float vH; varying float vFade;
          void main() {
            vec2 c = gl_PointCoord - 0.5;
            float a = smoothstep(0.5, 0.0, length(c));
            vec3 blue = vec3(0.0, 0.36, 1.0);
            vec3 teal = vec3(0.0, 0.84, 0.98);
            vec3 col = mix(blue, teal, smoothstep(-1.5, 2.2, vH));
            gl_FragColor = vec4(col * 1.25, a * vFade);
          }`,
      });
      const field = new THREE.Points(fieldGeo, fieldMat);
      field.position.y = -3.5;
      scene.add(field);

      /* ---- Message packets on arcs ---- */
      const target = new THREE.Vector3(9, 4.5, 2);
      const ARCS = packets ? 26 : 0;
      const TRAIL = 14;
      type Arc = { curve: InstanceType<typeof THREE.QuadraticBezierCurve3>; t: number; speed: number };
      const makeArc = (): Arc => {
        const start = new THREE.Vector3(-30 + Math.random() * 34, -3.5, -14 + Math.random() * 24);
        const mid = start.clone().lerp(target, 0.5);
        mid.y += 6 + Math.random() * 7;
        return { curve: new THREE.QuadraticBezierCurve3(start, mid, target), t: Math.random(), speed: 0.12 + Math.random() * 0.16 };
      };
      const arcs: Arc[] = Array.from({ length: ARCS }, makeArc);
      const packetPos = new Float32Array(ARCS * TRAIL * 3);
      const packetAlpha = new Float32Array(ARCS * TRAIL);
      const packetGeo = new THREE.BufferGeometry();
      packetGeo.setAttribute("position", new THREE.BufferAttribute(packetPos, 3));
      packetGeo.setAttribute("alpha", new THREE.BufferAttribute(packetAlpha, 1));
      const packetMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uPixel: { value: renderer.getPixelRatio() } },
        vertexShader: /* glsl */ `
          attribute float alpha; uniform float uPixel; varying float vA;
          void main() {
            vA = alpha;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = uPixel * (4.0 + alpha * 11.0) * (20.0 / -mv.z);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          varying float vA;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            float a = smoothstep(0.5, 0.0, d);
            vec3 col = mix(vec3(0.2, 0.5, 1.0), vec3(0.7, 0.96, 1.0), vA);
            gl_FragColor = vec4(col, a * vA);
          }`,
      });
      if (packets) scene.add(new THREE.Points(packetGeo, packetMat));

      /* ---- Receiving node: glowing core + pulse rings ---- */
      const glowTex = (() => {
        const c = document.createElement("canvas");
        c.width = c.height = 128;
        const g = c.getContext("2d")!;
        const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        grd.addColorStop(0, "rgba(200,246,255,1)");
        grd.addColorStop(0.25, "rgba(0,215,251,0.55)");
        grd.addColorStop(1, "rgba(0,80,248,0)");
        g.fillStyle = grd;
        g.fillRect(0, 0, 128, 128);
        return new THREE.CanvasTexture(c);
      })();
      const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      core.position.copy(target);
      core.scale.setScalar(4);
      scene.add(core);
      const rings = [0, 1, 2].map(() => {
        const m = new THREE.Mesh(
          new THREE.RingGeometry(0.96, 1, 64),
          new THREE.MeshBasicMaterial({ color: 0x38dbfb, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
        );
        m.position.copy(target);
        scene.add(m);
        return m;
      });

      /* ---- Loop ---- */
      const mouse = new THREE.Vector2();
      const eased = new THREE.Vector2();
      const onMove = (e: PointerEvent) => {
        const r = el.getBoundingClientRect();
        mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1);
      };
      window.addEventListener("pointermove", onMove, { passive: true });

      const resize = () => {
        const { clientWidth: w, clientHeight: h } = el;
        if (!w || !h) return;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        // Narrow screens: pull back and centre the receiving node.
        camera.position.z = w < 768 ? 30 : 22;
        camera.updateProjectionMatrix();
      };
      const ro = new ResizeObserver(resize);
      ro.observe(el);
      resize();

      const tmp = new THREE.Vector3();
      const clock = new THREE.Clock();
      let visible = true;
      let raf = 0;

      const frame = () => {
        const dt = Math.min(clock.getDelta(), 0.05);
        const t = clock.elapsedTime;
        fieldMat.uniforms.uTime.value = t;
        eased.lerp(mouse, 0.05);
        fieldMat.uniforms.uMouse.value.copy(eased);
        camera.position.x = eased.x * 1.6;
        camera.position.y = 7 - eased.y * 0.8;
        camera.lookAt(0, 0.5, 0);

        for (let a = 0; a < ARCS; a++) {
          const arc = arcs[a];
          arc.t += dt * arc.speed;
          if (arc.t > 1.15) Object.assign(arc, makeArc(), { t: 0 });
          for (let k = 0; k < TRAIL; k++) {
            const tt = arc.t - k * 0.012;
            const idx = a * TRAIL + k;
            const ok = tt >= 0 && tt <= 1;
            arc.curve.getPoint(Math.min(Math.max(tt, 0), 1), tmp);
            packetPos.set([tmp.x, tmp.y, tmp.z], idx * 3);
            packetAlpha[idx] = ok ? (1 - k / TRAIL) * Math.sin(Math.PI * Math.min(tt * 1.2, 1)) : 0;
          }
        }
        packetGeo.attributes.position.needsUpdate = true;
        packetGeo.attributes.alpha.needsUpdate = true;

        rings.forEach((ring, i) => {
          const p = (t * 0.45 + i / rings.length) % 1;
          ring.scale.setScalar(0.6 + p * 4.5);
          ring.lookAt(camera.position);
          (ring.material as InstanceType<typeof THREE.MeshBasicMaterial>).opacity = (1 - p) * 0.55;
        });
        core.scale.setScalar(3.6 + Math.sin(t * 3) * 0.35);

        renderer.render(scene, camera);
        if (!reduce && visible) raf = requestAnimationFrame(frame);
      };

      const io = new IntersectionObserver(([e]) => {
        const was = visible;
        visible = e.isIntersecting && !document.hidden;
        if (visible && !was && !reduce) {
          clock.getDelta();
          raf = requestAnimationFrame(frame);
        }
      });
      io.observe(el);
      const onVis = () => {
        const was = visible;
        visible = !document.hidden;
        if (visible && !was && !reduce) {
          clock.getDelta();
          raf = requestAnimationFrame(frame);
        }
      };
      document.addEventListener("visibilitychange", onVis);

      // Reduced motion: advance the scene a little so the still frame has packets mid-flight.
      if (reduce) {
        clock.elapsedTime = 4;
        arcs.forEach((a) => (a.t = 0.2 + Math.random() * 0.7));
      }
      frame();
      requestAnimationFrame(() => el.setAttribute("data-ready", ""));

      cleanup = () => {
        cancelAnimationFrame(raf);
        io.disconnect();
        ro.disconnect();
        window.removeEventListener("pointermove", onMove);
        document.removeEventListener("visibilitychange", onVis);
        scene.traverse((o) => {
          const m = o as unknown as { geometry?: { dispose(): void }; material?: { dispose(): void } };
          m.geometry?.dispose();
          m.material?.dispose();
        });
        glowTex.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    });

    return () => {
      disposed = true;
      cleanup();
    };
  }, [packets]);

  return <div ref={host} aria-hidden className={cn("pointer-events-none opacity-0 transition-opacity duration-1000 data-[ready]:opacity-100", className)} />;
}
