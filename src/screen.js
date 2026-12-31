import * as THREE from 'three'

// Draws the world into a high-range picture, then shows it the way an eye used to a
// dark cabin would see it.
export function makeScreen(renderer) {
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })
  target.depthTexture = new THREE.DepthTexture(4, 4, THREE.FloatType)
  // what you hold is drawn apart, so it can sit sharp over a window frame that is not
  const held = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })
  const uniforms = {
    picture: { value: target.texture },
    depth: { value: target.depthTexture },
    held: { value: held.texture },
    soft: { value: 0 }, // how far a thing 1 cm away is smeared, in pixels; 0 when you are looking about
    exposure: { value: 1 },
    time: { value: 0 },
    fade: { value: 1 },
    size: { value: new THREE.Vector2() },
  }
  const quad = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms,
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D picture, depth, held;
        uniform float exposure, time, fade, soft;
        uniform vec2 size;
        varying vec2 vUv;

        float hash(vec2 p) {
          vec3 q = fract(vec3(p.xyx) * 0.1031);
          q += dot(q, q.yzx + 33.33);
          return fract((q.x + q.y) * q.z);
        }

        // An eye wide open in the dark and focused on the Moon cannot also hold a window
        // frame half a metre off. Past the glass everything is sharp.
        float smear(vec2 at) {
          float d = texture(depth, at).r;
          return d > 0.99999 ? 0.0 : min(soft * (500.0 - d * 499.0) / 500.0, size.y * 0.022);
        }
        vec3 world() {
          vec3 centre = texture(picture, vUv).rgb;
          if (soft < 0.01) return centre;
          const int N = 72;
          float turn = hash(gl_FragCoord.xy) * 6.2832;
          float own = smear(vUv);
          float widest = size.y * 0.022;
          // most of the view has nothing close beside it: look round the rim before doing the work
          float close = own;
          for (int i = 0; i < 10; i++) {
            float a = float(i) * 0.62832;
            close = max(close, smear(vUv + widest * vec2(cos(a), sin(a)) / size));
          }
          if (close < 1.0) return centre;
          vec3 front = vec3(0.0), behind = vec3(0.0);
          float cover = 0.0, rest = 0.0;
          for (int i = 0; i < N; i++) {
            float r = sqrt((float(i) + 0.5) / float(N)) * widest;
            float a = float(i) * 2.39996 + turn;
            vec2 at = vUv + r * vec2(cos(a), sin(a)) / size;
            float s = smear(at);
            // each neighbour spreads its light over its own disc
            float w = smoothstep(r - 1.0, r + 1.0, s) * (widest * widest) / max(s * s, 1.0);
            vec3 c = min(texture(picture, at).rgb, vec3(4.0));
            front += c * w;
            cover += w;
            if (s < 1.0) { behind += c; rest += 1.0; }
          }
          float k = min(cover / float(N), 1.0);
          vec3 near = front / max(cover, 1e-4);
          vec3 far = own < 1.0 ? centre : rest > 0.0 ? behind / rest : near;
          return mix(far, near, k);
        }

        void main() {
          vec4 hand = texture(held, vUv);
          vec3 c = (world() * (1.0 - hand.a) + hand.rgb) * exposure;
          // a soft shoulder, with colour held as it brightens
          float peak = max(c.r, max(c.g, c.b));
          float shown = peak < 0.4 ? peak : 0.4 + 0.6 * (1.0 - exp(-(peak - 0.4) / 0.6));
          c *= shown / max(peak, 1e-5);
          vec2 v = (vUv - 0.5) * vec2(min(size.x / size.y, 1.0), min(size.y / size.x, 1.0));
          c *= 1.0 - 0.9 * dot(v, v);
          c = sRGBTransferOETF(vec4(c, 1.0)).rgb;
          float g = hash(gl_FragCoord.xy + fract(time * 7.0) * 311.0) + hash(gl_FragCoord.yx + fract(time * 5.0) * 173.0) - 1.0;
          c += g * 0.012;
          gl_FragColor = vec4(c * fade, 1.0);
        }
      `,
    }),
  )
  quad.frustumCulled = false
  const scene = new THREE.Scene().add(quad)
  const camera = new THREE.Camera()

  return {
    uniforms,
    target,
    held,
    resize(w, h) {
      target.setSize(w, h)
      held.setSize(w, h)
      uniforms.size.value.set(w, h)
    },
    show() {
      renderer.setRenderTarget(null)
      renderer.render(scene, camera)
    },
  }
}
