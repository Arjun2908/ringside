"use client";

import { useEffect, useRef, useState } from "react";

export type RingLook = { color: string; metal: boolean; roughness: number };

/** Finish names as Oura's API reports them, mapped to a material. Unknown finishes fall back to silver. */
export function lookFor(finish: string | null | undefined): RingLook {
  const f = (finish ?? "").toLowerCase();
  if (/stealth/.test(f)) return { color: "#232427", metal: true, roughness: 0.62 };
  if (/midnight/.test(f)) return { color: "#1d2a44", metal: false, roughness: 0.2 };
  if (/black/.test(f)) return { color: "#1a1b1e", metal: true, roughness: 0.3 };
  if (/rose/.test(f)) return { color: "#e0a995", metal: true, roughness: 0.26 };
  if (/gold/.test(f)) return { color: "#dcb66d", metal: true, roughness: 0.24 };
  if (/cloud/.test(f)) return { color: "#eceae6", metal: false, roughness: 0.22 };
  if (/tide/.test(f)) return { color: "#8fc9c4", metal: false, roughness: 0.22 };
  if (/petal/.test(f)) return { color: "#ecc4c9", metal: false, roughness: 0.22 };
  if (/titanium/.test(f)) return { color: "#8f9299", metal: true, roughness: 0.42 };
  if (/brushed/.test(f)) return { color: "#c4c8cf", metal: true, roughness: 0.37 };
  return { color: "#d0d4da", metal: true, roughness: 0.16 };
}

/**
 * A slowly turning ring in the wearer's finish, with a halo whose length is the battery level.
 * WebGL, loaded only on this page. Without WebGL it shows a flat still instead.
 */
export function RingScene({ finish, level, charging, className }: { finish?: string | null; level: number | null; charging: boolean; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let disposed = false;
    let cleanup = () => {};

    (async () => {
      try {
        const THREE = await import("three");
        if (disposed) return;

        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.0;
        renderer.setClearColor(0x000000, 0);
        el.appendChild(renderer.domElement);
        renderer.domElement.style.width = "100%";
        renderer.domElement.style.height = "100%";
        renderer.domElement.style.display = "block";

        const scene = new THREE.Scene();
        // A small photo studio to reflect: dark walls and a few soft lights, so the metal
        // reads as metal (dark with bright highlights) instead of washing out to white.
        const studio = new THREE.Scene();
        studio.add(new THREE.Mesh(new THREE.SphereGeometry(30, 32, 16), new THREE.MeshBasicMaterial({ color: 0x0c1018, side: THREE.BackSide })));
        const softbox = (w: number, h: number, x: number, y: number, z: number, power: number, tint = 0xffffff) => {
          const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(power), side: THREE.DoubleSide }));
          m.position.set(x, y, z);
          m.lookAt(0, 0, 0);
          studio.add(m);
        };
        softbox(14, 5, 0, 11, 4, 7);
        softbox(3.5, 12, -11, 1, 5, 4.5);
        softbox(3, 10, 11, 2, -3, 3, 0xbcd2ff);
        softbox(10, 2.5, 0, -9, 5, 1.1, 0x35e0b8);
        softbox(6, 6, 0, 2, 12, 0.9);
        const pmrem = new THREE.PMREMGenerator(renderer);
        const env = pmrem.fromScene(studio, 0.035).texture;
        scene.environment = env;
        studio.traverse((o) => {
          const mesh = o as InstanceType<typeof THREE.Mesh>;
          mesh.geometry?.dispose();
          (mesh.material as InstanceType<typeof THREE.Material> | undefined)?.dispose();
        });

        const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
        camera.position.set(0, 0, 6.2);

        const look = lookFor(finish);
        const group = new THREE.Group();
        scene.add(group);

        // Cross-section of the band: flat inside, gently domed outside, soft edges. Spun around the axis.
        const R = 1.0, T = 0.15, W = 0.62, bulge = 0.035, bevel = 0.08;
        const half = W / 2;
        const profile: InstanceType<typeof THREE.Vector2>[] = [];
        const N = 14;
        for (let i = 0; i <= N; i++) {
          const y = half - bevel - (i / N) * (W - 2 * bevel);
          const dome = bulge * (1 - Math.pow(y / (half - bevel), 2));
          profile.push(new THREE.Vector2(R + T + dome, y));
        }
        for (let i = 1; i <= 6; i++) {
          const a = (i / 6) * (Math.PI / 2);
          profile.push(new THREE.Vector2(R + T - bevel * (1 - Math.cos(a)), -half + bevel - bevel * Math.sin(a)));
        }
        for (let i = 1; i <= 6; i++) {
          const a = (i / 6) * (Math.PI / 2);
          profile.push(new THREE.Vector2(R + bevel * 0.6 * (1 - Math.sin(a)), -half + bevel * 0.6 * (1 - Math.cos(a))));
        }
        for (let i = 1; i <= 6; i++) {
          const a = (i / 6) * (Math.PI / 2);
          profile.push(new THREE.Vector2(R + bevel * 0.6 * (1 - Math.cos(a)), half - bevel * 0.6 * (1 - Math.sin(a))));
        }
        for (let i = 1; i <= 6; i++) {
          const a = (i / 6) * (Math.PI / 2);
          profile.push(new THREE.Vector2(R + T - bevel + bevel * Math.sin(a), half - bevel + bevel * Math.cos(a)));
        }
        const bandGeo = new THREE.LatheGeometry(profile, 220);
        bandGeo.computeVertexNormals();
        const bandMat = new THREE.MeshPhysicalMaterial({
          color: new THREE.Color(look.color),
          metalness: look.metal ? 1 : 0.05,
          roughness: look.roughness,
          clearcoat: look.metal ? 0.25 : 1,
          clearcoatRoughness: look.metal ? 0.35 : 0.08,
          envMapIntensity: look.metal ? 1.15 : 0.9,
          anisotropy: look.metal && look.roughness > 0.36 ? 0.7 : 0,
          anisotropyRotation: Math.PI / 2,
          side: THREE.DoubleSide,
        });
        const band = new THREE.Mesh(bandGeo, bandMat);
        // The lathe spins around Y; turn the band so its opening faces the camera.
        band.rotation.x = Math.PI / 2;
        group.add(band);

        // Three low sensor windows on the inside of the band, with a faint green measuring light.
        const domeMat = new THREE.MeshPhysicalMaterial({ color: 0x0b0d10, metalness: 0.2, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.05 });
        const leds: InstanceType<typeof THREE.MeshBasicMaterial>[] = [];
        for (const a of [-0.42, 0, 0.42]) {
          const ang = -Math.PI / 2 + a;
          const dome = new THREE.Mesh(new THREE.SphereGeometry(0.105, 32, 16), domeMat);
          dome.position.set(Math.cos(ang) * (R + 0.012), Math.sin(ang) * (R + 0.012), 0);
          dome.lookAt(0, 0, 0);
          dome.scale.set(1, 1.25, 0.35);
          group.add(dome);
          const ledMat = new THREE.MeshBasicMaterial({ color: 0x4cffb0, transparent: true, opacity: 0 });
          const led = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 8), ledMat);
          led.position.set(Math.cos(ang) * (R - 0.02), Math.sin(ang) * (R - 0.02), 0);
          group.add(led);
          leds.push(ledMat);
        }

        // Battery halo: a thin line of light around the ring, as long as the charge.
        const pct = level == null ? 0 : Math.max(0, Math.min(100, level)) / 100;
        const haloColor = new THREE.Color(level != null && level <= 20 && !charging ? 0xfbb315 : 0x35e0b8);
        const haloR = R + T + 0.24;
        group.add(new THREE.Mesh(new THREE.TorusGeometry(haloR, 0.006, 8, 240), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.1 })));
        let tip: InstanceType<typeof THREE.Mesh> | null = null;
        if (pct > 0.005) {
          const halo = new THREE.Mesh(new THREE.TorusGeometry(haloR, 0.017, 12, 320, Math.PI * 2 * pct), new THREE.MeshBasicMaterial({ color: haloColor }));
          // Start at twelve o'clock and run clockwise.
          halo.rotation.z = -Math.PI / 2;
          halo.scale.x = -1;
          group.add(halo);
          tip = new THREE.Mesh(new THREE.SphereGeometry(0.045, 20, 12), new THREE.MeshBasicMaterial({ color: haloColor }));
          const end = Math.PI / 2 - Math.PI * 2 * pct;
          tip.position.set(Math.cos(end) * haloR, Math.sin(end) * haloR, 0);
          group.add(tip);
        }

        const key = new THREE.DirectionalLight(0xffffff, 0.35);
        key.position.set(2.5, 3.5, 4);
        scene.add(key);
        const rim = new THREE.DirectionalLight(0x8fb4ff, 0.45);
        rim.position.set(-3, -1.5, -2);
        scene.add(rim);

        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        let spin = 0; // extra turn from dragging
        let velocity = 0;
        let dragging = false;
        let lastX = 0;
        const onDown = (e: PointerEvent) => {
          dragging = true;
          lastX = e.clientX;
        };
        const onMove = (e: PointerEvent) => {
          if (!dragging) return;
          velocity = (e.clientX - lastX) * 0.006;
          lastX = e.clientX;
          spin += velocity;
        };
        const onUp = () => {
          dragging = false;
        };
        el.addEventListener("pointerdown", onDown);
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);

        const fit = () => {
          const w = el.clientWidth || 1, h = el.clientHeight || 1;
          renderer.setSize(w, h, false);
          camera.aspect = w / h;
          // Keep the whole halo in view on narrow screens.
          camera.position.z = w / h < 1 ? 6.2 + (1 - w / h) * 3.2 : 6.2;
          camera.updateProjectionMatrix();
        };
        const ro = new ResizeObserver(fit);
        ro.observe(el);
        fit();

        let visible = true;
        const io = new IntersectionObserver(([entry]) => {
          visible = entry.isIntersecting;
        });
        io.observe(el);

        const start = performance.now();
        let frame = 0;
        const draw = (now: number) => {
          const t = still ? 2.2 : (now - start) / 1000;
          if (!dragging) {
            velocity *= 0.94;
            spin += velocity;
            spin *= 0.985; // ease back toward the resting pose
          }
          group.rotation.y = Math.sin(t * 0.45) * 0.62 + spin;
          group.rotation.x = -0.32 + Math.sin(t * 0.33 + 1) * 0.14;
          group.rotation.z = Math.sin(t * 0.21) * 0.06;
          group.position.y = Math.sin(t * 0.8) * 0.035;
          const beat = 0.5 + 0.5 * Math.sin(t * (charging ? 3.2 : 1.6));
          for (const led of leds) led.opacity = 0.25 + beat * 0.55;
          if (tip) tip.scale.setScalar(1 + beat * (charging ? 0.9 : 0.35));
          renderer.render(scene, camera);
        };
        const loop = (now: number) => {
          frame = requestAnimationFrame(loop);
          if (visible && !document.hidden) draw(now);
        };
        draw(performance.now());
        el.dataset.ready = "1";
        if (!still) frame = requestAnimationFrame(loop);

        cleanup = () => {
          cancelAnimationFrame(frame);
          ro.disconnect();
          io.disconnect();
          el.removeEventListener("pointerdown", onDown);
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          window.removeEventListener("pointercancel", onUp);
          scene.traverse((o) => {
            const mesh = o as InstanceType<typeof THREE.Mesh>;
            if (mesh.geometry) mesh.geometry.dispose();
            const mat = mesh.material as InstanceType<typeof THREE.Material> | InstanceType<typeof THREE.Material>[] | undefined;
            if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
            else mat?.dispose();
          });
          env.dispose();
          pmrem.dispose();
          renderer.dispose();
          renderer.domElement.remove();
        };
      } catch {
        if (!disposed) setFailed(true);
      }
    })();

    return () => {
      disposed = true;
      cleanup();
    };
  }, [finish, level, charging]);

  const look = lookFor(finish);
  return (
    <div ref={host} className={className} style={{ touchAction: "pan-y", cursor: "grab" }} role="img" aria-label={`Your ring${level != null ? `, battery ${level} percent` : ""}${charging ? ", charging" : ""}`}>
      {failed ? (
        // No WebGL: a flat ring in the same finish, so the page still has its centre.
        <svg viewBox="0 0 200 200" className="mx-auto h-full max-h-full w-auto">
          <ellipse cx="100" cy="100" rx="62" ry="58" fill="none" stroke={look.color} strokeWidth="13" />
          <ellipse cx="100" cy="100" rx="62" ry="58" fill="none" stroke="#fff" strokeOpacity="0.25" strokeWidth="2" />
        </svg>
      ) : null}
    </div>
  );
}
