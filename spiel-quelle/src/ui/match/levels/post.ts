// Bildschirmfüllende Durchgänge: Die Welt landet in einem HDR-Puffer (halbe Genauigkeit) mit Tiefentextur,
// erst der letzte Durchgang rechnet in Bildschirmfarben um.
import * as THREE from 'three';
import { ACES_GLSL } from './shading';

const quad = new THREE.PlaneGeometry(2, 2);
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export class Pass<K extends string = string> {
  mat: THREE.ShaderMaterial;
  private scene = new THREE.Scene();
  constructor(fragmentShader: string, public u: Record<K, THREE.IUniform>, opts: THREE.ShaderMaterialParameters = {}) {
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: `varying vec2 vUv;\n${fragmentShader}`, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false, ...opts });
    const m = new THREE.Mesh(quad, this.mat);
    m.frustumCulled = false;
    this.scene.add(m);
  }
  draw(r: THREE.WebGLRenderer, to: THREE.WebGLRenderTarget | null, layer = 0) {
    r.setRenderTarget(to, layer);
    r.render(this.scene, cam);
  }
  compile(r: THREE.WebGLRenderer) {
    r.compile(this.scene, cam);
  }
  dispose() {
    this.mat.dispose();
  }
}

export const hdr = (o: THREE.RenderTargetOptions = {}) =>
  new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false, ...o });

/** Tiefe -> Ort in der Welt. Über den Sehstrahl statt über die umgekehrte Matrix: Die ist im Shader um Zentimeter ungenau.
 *  uEye: Spalten rechts, oben, vorn (mit Öffnungswinkel verrechnet), in der letzten nah und fern */
export const DEPTH_GLSL = /* glsl */ `
uniform sampler2D tDepth; uniform mat4 uEye; uniform vec3 uCam;
vec3 rayAt(vec2 uv){ return uEye[2].xyz + uEye[0].xyz * (uv.x * 2.0 - 1.0) + uEye[1].xyz * (uv.y * 2.0 - 1.0); }
vec3 worldAt(vec2 uv, float d){ float n = uEye[3].x, f = uEye[3].y; return uCam + rayAt(uv) * (n * f / (f - d * (f - n))); }`;
export function eye(m: THREE.Matrix4, cam: THREE.PerspectiveCamera) {
  const e = cam.matrixWorld.elements;
  const ty = Math.tan((cam.fov * Math.PI) / 360);
  const tx = ty * cam.aspect;
  return m.set(e[0] * tx, e[4] * ty, -e[8], cam.near, e[1] * tx, e[5] * ty, -e[9], cam.far, e[2] * tx, e[6] * ty, -e[10], 0, 0, 0, 0, 1);
}
