import * as THREE from 'three'

// Draws the world into a high-range picture, then shows it the way an eye used to a
// dark cabin would see it.
export function makeScreen(renderer) {
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })
  const uniforms = {
    picture: { value: target.texture },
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
        uniform sampler2D picture;
        uniform float exposure, time, fade;
        uniform vec2 size;
        varying vec2 vUv;

        float hash(vec2 p) {
          vec3 q = fract(vec3(p.xyx) * 0.1031);
          q += dot(q, q.yzx + 33.33);
          return fract((q.x + q.y) * q.z);
        }

        void main() {
          vec3 c = texture(picture, vUv).rgb * exposure;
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
    resize(w, h) {
      target.setSize(w, h)
      uniforms.size.value.set(w, h)
    },
    show() {
      renderer.setRenderTarget(null)
      renderer.render(scene, camera)
    },
  }
}
