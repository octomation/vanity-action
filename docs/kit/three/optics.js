// Real-time Multi-Layer 3D WebGL Dichroic Sculpture & Domain Laser Stage.
// Preserves full sRGB studio luminance on each bespoke crystal sculpture
// (/art/<kind>.webp), waits for texture load + first frame before hiding the
// static fallback, handles webglcontextlost / webglcontextrestored cleanly,
// and synchronizes pulses via wall-clock performance.now().
import * as THREE from 'three'
import { withBase } from '../urls.mjs'

const MODE_INDEX = {
  install: 0,
  brew: 1,
  vanity: 2,
  skills: 3,
  changelog: 4,
}

function buildFacetGeometry(kind) {
  const pts = []
  const seg = (a, b) => pts.push(a[0], a[1], a[2], b[0], b[1], b[2])
  if (kind === 'vanity') {
    const f = [
      [0.0, 1.05, 0.22],
      [-1.02, -0.78, 0.22],
      [1.02, -0.78, 0.22],
    ]
    const b = f.map(([x, y]) => [x * 0.92, y * 0.92 + 0.06, -0.22])
    for (let i = 0; i < 3; i++) {
      seg(f[i], f[(i + 1) % 3])
      seg(b[i], b[(i + 1) % 3])
      seg(f[i], b[i])
    }
  } else if (kind === 'brew') {
    const neck = 0.28,
      baseR = 0.92
    for (let i = 0; i < 6; i++) {
      const a0 = (i / 6) * Math.PI * 2
      const a1 = ((i + 1) / 6) * Math.PI * 2
      seg([Math.cos(a0) * neck, 0.95, Math.sin(a0) * 0.16], [Math.cos(a1) * neck, 0.95, Math.sin(a1) * 0.16])
      seg([Math.cos(a0) * baseR, -0.82, Math.sin(a0) * 0.24], [Math.cos(a1) * baseR, -0.82, Math.sin(a1) * 0.24])
      seg([Math.cos(a0) * neck, 0.42, Math.sin(a0) * 0.16], [Math.cos(a0) * baseR, -0.82, Math.sin(a0) * 0.24])
    }
  } else if (kind === 'skills') {
    for (const [ox, ang, z] of [
      [-0.55, 0.24, -0.16],
      [0.0, 0.0, 0.22],
      [0.55, -0.24, -0.08],
    ]) {
      const w = 0.52,
        h = 0.88
      const c = [
        [ox - w * Math.cos(ang), h, z + w * Math.sin(ang)],
        [ox + w * Math.cos(ang), h, z - w * Math.sin(ang)],
        [ox + w * Math.cos(ang), -h, z - w * Math.sin(ang)],
        [ox - w * Math.cos(ang), -h, z + w * Math.sin(ang)],
      ]
      for (let i = 0; i < 4; i++) seg(c[i], c[(i + 1) % 4])
    }
  } else if (kind === 'changelog') {
    for (let i = 0; i < 12; i++) {
      const a0 = (i / 12) * Math.PI * 2
      const a1 = ((i + 1) / 12) * Math.PI * 2
      seg([-0.85, Math.cos(a0) * 0.24, Math.sin(a0) * 0.24], [-0.85, Math.cos(a1) * 0.24, Math.sin(a1) * 0.24])
      seg([0.55, Math.cos(a0) * 0.92, Math.sin(a0) * 0.32], [0.55, Math.cos(a1) * 0.92, Math.sin(a1) * 0.32])
    }
  } else {
    const top = [
      [-0.68, 0.68, 0.26],
      [0.68, 0.68, 0.26],
      [0.68, -0.68, 0.26],
      [-0.68, -0.68, 0.26],
    ]
    const bot = [
      [-0.96, 0.92, -0.18],
      [0.96, 0.92, -0.18],
      [0.96, -0.92, -0.18],
      [-0.96, -0.92, -0.18],
    ]
    for (let i = 0; i < 4; i++) {
      seg(top[i], top[(i + 1) % 4])
      seg(bot[i], bot[(i + 1) % 4])
      seg(top[i], bot[i])
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
  return geo
}

export function createOptics(canvas, { kind = 'install', accent = '#38ef9c', onReady, onLost, onRestored } = {}) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  })
  const gl = renderer.getContext()
  if (!gl || gl.isContextLost()) {
    renderer.dispose()
    throw new Error('WebGL context unavailable')
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(26, 2, 0.1, 30)

  const loader = new THREE.TextureLoader()
  const texCache = new Map()
  const loadedKinds = new Set()

  let frame = 0
  let disposed = false
  let contextLost = false
  let readyReported = false
  let textureFailed = false
  let currentKind = kind

  function loadOpticTexture(k) {
    if (texCache.has(k)) return texCache.get(k)
    const tex = loader.load(
      withBase(`/art/${k}.webp`),
      () => {
        loadedKinds.add(k)
        if (!disposed) ensureRunning()
      },
      undefined,
      () => {
        if (!disposed && k === kind && !readyReported) {
          textureFailed = true
          onLost?.('error')
        }
      },
    )
    // Keep NoColorSpace so custom ShaderMaterial reads exact sRGB values without gamma-crushing midtones
    tex.colorSpace = THREE.NoColorSpace
    tex.minFilter = THREE.LinearMipmapLinearFilter
    tex.magFilter = THREE.LinearFilter
    texCache.set(k, tex)
    return tex
  }

  const uniforms = {
    uTex: { value: loadOpticTexture(kind) },
    uTime: { value: 0 },
    uPulse: { value: 0.15 },
    uBoost: { value: 0 },
    uAccent: { value: new THREE.Color(accent) },
    uMode: { value: MODE_INDEX[kind] ?? 0 },
    uPointer: { value: new THREE.Vector2(0, 0) },
  }

  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform sampler2D uTex;
      uniform float uTime;
      uniform float uPulse;
      uniform float uBoost;
      uniform vec3 uAccent;
      uniform float uMode;
      uniform vec2 uPointer;

      vec3 spectral(float t) {
        return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
      }

      float segBeam(vec2 p, vec2 a, vec2 b, float coreW, float glowW) {
        vec2 pa = p - a, ba = b - a;
        float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
        float d = length(pa - ba * h);
        return exp(-pow(d / coreW, 2.0)) + exp(-d / glowW) * 0.32;
      }

      void main() {
        vec2 p = (vUv - 0.5) * vec2(9.6, 4.8);
        vec3 col = vec3(0.0);

        // Generous 3.35x3.35 stage footprint centered on the y=0.0 optical axis
        vec2 parallaxShift = uPointer * 0.018;
        vec2 artUv = (p - vec2(-0.32, 0.0)) / 3.35 + 0.5 - parallaxShift;
        float wave = exp(-pow((p.x - mix(-4.2, 2.75, uPulse)) * 1.35, 2.0));
        artUv += vec2(sin(p.y * 8.0 + uTime * 2.2), cos(p.x * 8.0 - uTime * 1.8)) * (0.0009 + wave * 0.0028 * (0.35 + uBoost));

        if (artUv.x > 0.01 && artUv.x < 0.99 && artUv.y > 0.01 && artUv.y < 0.99) {
          vec3 raw = texture2D(uTex, artUv).rgb;
          vec3 lifted = max(raw - vec3(0.026, 0.028, 0.035), vec3(0.0)) * 1.24;
          vec2 dCenter = (artUv - 0.5) * 2.0;
          float radMask = 1.0 - smoothstep(0.64, 0.98, length(dCenter));
          float specSweep = exp(-pow(((artUv.x - 0.5) * 1.6 - uPointer.x * 0.42 + (artUv.y - 0.5) * 0.6 - uPointer.y * 0.35) / 0.28, 2.0));
          float lum = dot(lifted, vec3(0.299, 0.587, 0.114));
          lifted += mix(vec3(1.0), uAccent, 0.45) * lum * specSweep * 0.28;
          col += lifted * radMask * (1.0 + wave * (0.2 + uBoost * 0.34));
        }

        // Left origin star (-4.25, 0.0)
        vec2 origin = vec2(-4.25, 0.0);
        float dOrig = length(p - origin);
        col += vec3(1.0) * exp(-pow(dOrig / 0.052, 2.0)) + uAccent * exp(-dOrig / 0.26) * 0.62;

        // Incoming coherent beam (-4.25 -> sculpture entry)
        float inBeam = segBeam(p, origin, vec2(-1.25, 0.0), 0.017, 0.12);
        float inFade = 1.0 - smoothstep(-1.85, -1.0, p.x);
        col += mix(uAccent, vec3(1.0), 0.52) * inBeam * inFade * (0.84 + uBoost * 0.45);

        // Domain-bespoke outgoing optical geometry (+0.75 -> +2.75 showcase card entry)
        float outFade = smoothstep(0.55, 1.35, p.x) * (1.0 - smoothstep(2.45, 3.15, p.x));
        vec2 exitShift = vec2(0.0, uPointer.y * 0.08);
        if (uMode < 0.5) {
          float outB = segBeam(p, vec2(0.75, 0.0) + exitShift, vec2(2.85, 0.0), 0.018, 0.12);
          float bits = 0.68 + 0.32 * smoothstep(-0.2, 0.5, sin(p.x * 11.0 - uTime * 9.0));
          col += mix(uAccent, vec3(1.0), 0.52) * outB * bits * outFade * (0.9 + uBoost * 0.45);
        } else if (uMode < 1.5) {
          float flaskGlow = exp(-length((p - vec2(-0.32, -0.32)) * vec2(0.9, 1.3)) * 1.8);
          col += uAccent * flaskGlow * (0.14 + 0.04 * sin(uTime * 2.4) + uBoost * 0.18);
          float b1 = segBeam(p, vec2(0.7, 0.13) + exitShift, vec2(2.85, 0.13), 0.014, 0.085);
          float b2 = segBeam(p, vec2(0.7, -0.13) + exitShift, vec2(2.85, -0.13), 0.014, 0.085);
          col += mix(uAccent, vec3(1.0), 0.45) * (b1 + b2) * outFade * 0.8;
        } else if (uMode < 2.5) {
          float v0 = segBeam(p, vec2(0.6, 0.0) + exitShift, vec2(2.85, 0.0), 0.015, 0.085);
          float v1 = segBeam(p, vec2(0.6, 0.06) + exitShift, vec2(2.85, 0.38 + uPointer.x * 0.05), 0.013, 0.075);
          float v2 = segBeam(p, vec2(0.6, -0.06) + exitShift, vec2(2.85, -0.38 - uPointer.x * 0.05), 0.013, 0.075);
          col += mix(uAccent, vec3(1.0), 0.5) * v0 * outFade * 0.82;
          col += mix(vec3(0.35, 0.92, 1.0), vec3(1.0), 0.35) * v1 * outFade * 0.68;
          col += mix(vec3(0.48, 0.58, 1.0), vec3(1.0), 0.35) * v2 * outFade * 0.68;
        } else if (uMode < 3.5) {
          float s0 = segBeam(p, vec2(0.7, 0.0) + exitShift, vec2(2.85, 0.0), 0.014, 0.08);
          float s1 = segBeam(p, vec2(0.7, 0.22) + exitShift, vec2(2.85, 0.22), 0.011, 0.065);
          float s2 = segBeam(p, vec2(0.7, -0.22) + exitShift, vec2(2.85, -0.22), 0.011, 0.065);
          col += mix(uAccent, vec3(1.0), 0.48) * (s0 + (s1 + s2) * 0.72) * outFade * 0.78;
        } else {
          vec2 bell = vec2(0.22, 0.0) + exitShift * 0.6;
          vec2 dp = p - bell;
          float r = length(dp);
          float cone = exp(-pow(atan(dp.y, max(0.001, dp.x)) / 0.52, 2.0)) * smoothstep(0.15, 0.85, dp.x) * (1.0 - smoothstep(2.3, 3.0, p.x));
          float rings = pow(0.5 + 0.5 * sin(r * 9.5 - uTime * 4.2), 6.0);
          float carrier = segBeam(p, vec2(0.65, 0.0) + exitShift, vec2(2.85, 0.0), 0.013, 0.09);
          col += mix(uAccent, vec3(1.0), 0.42) * rings * cone * exp(-r * 0.42) * (0.72 + uBoost * 0.55);
          col += mix(uAccent, vec3(1.0), 0.48) * carrier * outFade * 0.55;
        }

        // Time-synchronized traveling photon packet (-4.25 -> +2.75)
        float px = mix(-4.25, 2.75, uPulse);
        float dPack = length((p - vec2(px, 0.0)) * vec2(0.55, 2.0));
        col += mix(uAccent, vec3(1.0), 0.72) * exp(-pow(dPack / 0.24, 2.0)) * (0.66 + uBoost * 0.88);

        // Spectral caustic aura
        vec2 cp = p - vec2(-0.2, 0.0);
        float ang = atan(cp.y, cp.x);
        float cDist = length(cp);
        float fan = (exp(-pow((ang - 0.55) / 0.32, 2.0)) + exp(-pow((ang + 0.55) / 0.32, 2.0))) * step(-0.5, cp.x);
        vec3 rain = spectral(ang * 1.3 - uTime * 0.05);
        col += mix(rain, uAccent, 0.48) * fan * exp(-cDist * 0.65) * smoothstep(0.25, 0.95, cDist) * (0.14 + uBoost * 0.22);

        // Showcase destination glow centered behind the card (+2.95, 0.0)
        float dCard = length((p - vec2(2.95, 0.0)) * vec2(0.78, 0.72));
        col += uAccent * exp(-dCard / 0.68) * (0.24 + uBoost * 0.24);

        float alpha = clamp(max(max(col.r, col.g), col.b), 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  })

  const rig = new THREE.Group()
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 4.8), material)
  rig.add(plane)

  const facetMat = new THREE.LineBasicMaterial({
    color: new THREE.Color(accent),
    transparent: true,
    opacity: 0.14,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  const facetGeoCache = new Map()
  const getFacetGeo = k => {
    if (!facetGeoCache.has(k)) facetGeoCache.set(k, buildFacetGeometry(k))
    return facetGeoCache.get(k)
  }
  const facetMesh = new THREE.LineSegments(getFacetGeo(kind), facetMat)
  facetMesh.position.set(-0.32, 0.0, 0.24)
  rig.add(facetMesh)

  scene.add(rig)

  let inView = true
  let boost = 0
  let targetBoost = 0
  let pulsePhase = 0.12
  let pulseTriggeredAt = 0
  let pointerX = 0
  let pointerY = 0
  let smoothX = 0
  let smoothY = 0
  const start = performance.now()
  let lastNow = start

  function resize() {
    if (disposed || contextLost) return
    const rect = canvas.parentElement?.getBoundingClientRect()
    const w = Math.max(1, Math.floor(rect?.width || canvas.clientWidth || 640))
    const h = Math.max(1, Math.floor(rect?.height || canvas.clientHeight || 360))
    renderer.setSize(w, h, false)
    const aspect = Math.max(0.65, w / Math.max(1, h))
    camera.aspect = aspect
    const vFov = (camera.fov * Math.PI) / 180
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect)
    const distH = 4.85 / Math.tan(hFov / 2)
    const distV = 2.45 / Math.tan(vFov / 2)
    camera.position.set(0, 0, Math.max(distH, distV, 7.5))
    camera.updateProjectionMatrix()
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement)
  resize()

  function tick(now) {
    frame = 0
    if (disposed || contextLost || textureFailed || !inView) return
    if (gl.isContextLost()) {
      contextLost = true
      onLost?.('lost')
      return
    }
    const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000))
    lastNow = now
    const t = (now - start) / 1000

    targetBoost = Math.max(0, targetBoost - dt * 0.95)
    boost += (targetBoost - boost) * Math.min(1, dt * 8.0)

    if (pulseTriggeredAt > 0) {
      const elapsed = (now - pulseTriggeredAt) / 1000
      if (elapsed <= 0.48) {
        pulsePhase = Math.min(1, elapsed / 0.45)
      } else {
        pulseTriggeredAt = 0
      }
    } else {
      pulsePhase = (pulsePhase + dt * 0.26) % 1
    }

    const lerp = Math.min(1, dt * 4.5)
    smoothX += (pointerX - smoothX) * lerp
    smoothY += (pointerY - smoothY) * lerp

    rig.rotation.y = smoothX * 0.085
    rig.rotation.x = -smoothY * 0.06
    facetMesh.rotation.y = smoothX * 0.24 + Math.sin(t * 0.5) * 0.04
    facetMesh.rotation.x = -smoothY * 0.18 + Math.cos(t * 0.4) * 0.03
    facetMat.opacity = boost * 0.06

    uniforms.uTime.value = t
    uniforms.uPulse.value = pulsePhase
    uniforms.uBoost.value = boost
    uniforms.uPointer.value.set(smoothX, smoothY)

    renderer.render(scene, camera)

    if (!readyReported && loadedKinds.has(currentKind) && !gl.isContextLost()) {
      readyReported = true
      onReady?.()
    }

    frame = requestAnimationFrame(tick)
  }

  function ensureRunning() {
    if (!disposed && !contextLost && !textureFailed && inView && !frame) {
      lastNow = performance.now()
      frame = requestAnimationFrame(tick)
    }
  }

  const onContextLost = event => {
    event.preventDefault()
    contextLost = true
    if (frame) {
      cancelAnimationFrame(frame)
      frame = 0
    }
    onLost?.('lost')
  }

  const onContextRestored = () => {
    if (disposed || textureFailed) return
    contextLost = false
    resize()
    renderer.render(scene, camera)
    if (!gl.isContextLost()) {
      readyReported = true
      onRestored?.()
      ensureRunning()
    }
  }

  canvas.addEventListener('webglcontextlost', onContextLost, false)
  canvas.addEventListener('webglcontextrestored', onContextRestored, false)

  const io =
    typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(
          entries => {
            const visible = entries.some(e => e.isIntersecting)
            inView = visible
            if (visible) ensureRunning()
            else if (frame) {
              cancelAnimationFrame(frame)
              frame = 0
            }
          },
          { threshold: 0.01 },
        )
      : null
  if (io) io.observe(canvas)

  const onMove = e => {
    const r = canvas.getBoundingClientRect()
    if (!r.width || !r.height) return
    pointerX = ((e.clientX - r.left) / r.width - 0.5) * 2
    pointerY = ((e.clientY - r.top) / r.height - 0.5) * 2
  }
  const onLeave = () => {
    pointerX = 0
    pointerY = 0
  }

  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('pointerleave', onLeave)

  ensureRunning()

  return {
    pulse(strength = 1) {
      targetBoost = Math.min(1.2, Math.max(targetBoost, strength))
      pulseTriggeredAt = performance.now()
      pulsePhase = 0.02
      ensureRunning()
    },
    preview(member) {
      const nextKind = member?.kind || kind
      const nextAccent = member?.accent || accent
      currentKind = nextKind
      uniforms.uAccent.value.set(nextAccent)
      facetMat.color.set(nextAccent)
      facetMesh.geometry = getFacetGeo(nextKind)
      uniforms.uMode.value = MODE_INDEX[nextKind] ?? 0
      uniforms.uTex.value = loadOpticTexture(nextKind)
      targetBoost = 0.85
      pulseTriggeredAt = performance.now()
      pulsePhase = 0.02
      ensureRunning()
    },
    dispose() {
      disposed = true
      if (frame) cancelAnimationFrame(frame)
      io?.disconnect()
      ro?.disconnect()
      canvas.removeEventListener('webglcontextlost', onContextLost)
      canvas.removeEventListener('webglcontextrestored', onContextRestored)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerleave', onLeave)
      for (const tex of texCache.values()) tex.dispose()
      for (const geo of facetGeoCache.values()) geo.dispose()
      facetMat.dispose()
      material.dispose()
      plane.geometry.dispose()
      renderer.dispose()
    },
  }
}
