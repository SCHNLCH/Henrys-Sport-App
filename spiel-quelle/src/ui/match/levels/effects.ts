// LEVEL 4 bis 7: Dunst, Nässe, Bildschirmfarben. Reihenfolge siehe world.ts.
import { DEPTH_GLSL } from './post';
import { ACES_GLSL, FAR_GLSL, MAP } from './shading';
import { CLOUD_GLSL, SKY_GLSL } from './sky';
import { PUDDLE_GLSL } from './stadium';

/** [ANNAHME] Klare Luft: nur ein Viertel des alten Dunstes, sonst liegen Trikots und Rasen unter einem Schleier */
const AIR = 'vec3 R = vec3(5.8, 13.5, 33.1) * 1e-6 * 4.8, M = vec3(4e-6 * 32.8);';
/** Dunst nach derselben Streuformel, in halber Auflösung: rgb = Streulicht, a = Menge Luft auf dem Weg. 10 Schritte (nah kurz, fern lang), dunkel, wo Tribüne oder Wolke die Sonne verdeckt */
export const HAZE = /* glsl */ `
uniform float uL, uNight, uSeed, uTime; uniform vec3 uSunCol, uAmb, uLampCol;
${DEPTH_GLSL}
${FAR_GLSL}
${CLOUD_GLSL}
void main(){
  float z = texture2D(tDepth, vUv).r;
  vec3 p = worldAt(vUv, z), d = p - uCam; float dist = length(d); d /= dist;
  bool sky = z >= 1.0;
  float len = sky ? 170.0 : min(dist, 1400.0);
  float mu = dot(d, uSunW), g = 0.72;
  float pr = 0.0596831 * (1.0 + mu * mu), pm = (1.0 - g * g) / 12.5663706 / pow(1.0 + g * g - 2.0 * g * mu, 1.5);
  // Farbverhältnis der Rayleigh-Streuung bleibt, die Menge ist Stadiondunst statt Weltmaßstab
  ${AIR}
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy + uSeed * 5.588, vec2(0.06711056, 0.00583715)))), last = 0.0;
  vec3 T = vec3(1.0), L = vec3(0.0); float sum = 0.0;
  for (int i = 0; i < 10; i++) {
    float q = float(i + 1) / 10.0, t1 = len * pow(q, 1.7), dt = t1 - last, t = last + dt * j; last = t1;
    vec3 s = uCam + d * t; float dn = exp(-max(s.y, 0.0) / 55.0);
    if (uNight > 0.01 && uL > 4.5) {
      // nachts gleiche Rechnung für flachen Nebel, der über dem Feld zieht
      float n = textureLod(tVol, s / vec3(46.0, 22.0, 46.0) + vec3(uTime * 0.012, 0.0, uTime * 0.007), 0.0).g;
      dn += uNight * smoothstep(0.35, 0.8, n) * exp(-max(s.y - 0.5, 0.0) / 4.0) * 1.5;
    }
    vec3 ex = (R + M * 1.1) * dn, tr = exp(-ex * dt);
    float lit = farShade(s) * cloudShade(s);
    vec3 S = uSunCol * lit * (R * pr + M * pm) + (R + M) * uAmb * 0.85;
    S = mix(S, (R + M) * (uLampCol * 0.045 + uAmb * 0.7), uNight);
    L += T * S * dn * (1.0 - tr) / max(ex, 1e-7); T *= tr; sum += dn * dt;
  }
  gl_FragColor = vec4(L, sum);
}`;

/** Legt Wolken und Dunst über das Bild. Von den vier halben Nachbarn zählen nur die in gleicher Tiefe, damit Kanten sauber bleiben. */
export const AIR_MIX = /* glsl */ `
uniform sampler2D tHdr, tClouds, tHaze; uniform float uL;
${DEPTH_GLSL}
float far(vec2 uv){ float n = uEye[3].x, f = uEye[3].y; return n * f / (f - texture2D(tDepth, uv).r * (f - n)); }
void main(){
  vec3 c = texture2D(tHdr, vUv).rgb; bool sky = texture2D(tDepth, vUv).r >= 1.0;
  if (sky && uL > 4.5) {
    // Wolken liegen in halber Auflösung vor, höchstens einen Bildpunkt weich
    vec2 h = 0.5 / vec2(textureSize(tClouds, 0));
    vec4 k = (texture2D(tClouds, vUv + h) + texture2D(tClouds, vUv - h) + texture2D(tClouds, vUv + vec2(h.x, -h.y)) + texture2D(tClouds, vUv - vec2(h.x, -h.y))) * 0.25;
    c = c * k.a + k.rgb;
  }
  ivec2 n = textureSize(tHaze, 0); vec2 g = vUv * vec2(n) - 0.5, b = floor(g), f = g - b; float me = far(vUv), w = 0.0; vec4 a = vec4(0.0);
  for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) {
    ivec2 q = clamp(ivec2(b) + ivec2(x, y), ivec2(0), n - 1);
    float k = (x == 0 ? 1.0 - f.x : f.x) * (y == 0 ? 1.0 - f.y : f.y) + 0.02;
    k /= 0.02 + abs(far((vec2(q) + 0.5) / vec2(n)) - me) / me;
    a += texelFetch(tHaze, q, 0) * k; w += k;
  }
  a /= w;
  ${AIR}
  vec3 T = exp(-(R + M * 1.1) * a.a);
  if (sky) T = mix(T, vec3(1.0), 0.6);
  gl_FragColor = vec4(c * T + a.rgb, 1.0);
}`;

/** Nasser Boden: Spiegelung entlang des Strahls durch Tiefenbild und Höhenkarte, Welt wird nicht noch einmal gezeichnet */
export const WET = /* glsl */ `
uniform sampler2D tHdr, tNoise, tH; uniform mat4 uVP; uniform float uTime, uWetness, uNight, uRain; uniform vec3 uSunCol, uAmb, uSeats, uSeats2, uLampCol;
${DEPTH_GLSL}
${FAR_GLSL}
${SKY_GLSL}
${PUDDLE_GLSL}
vec3 stands(vec3 o, vec3 d){
  // Höhenkarte: erste Tribünenstufe oder Dachkante, die der gespiegelte Strahl trifft
  float t = 1.2;
  for (int i = 0; i < 18; i++) {
    vec3 p = o + d * t; vec2 q = p.xz / ${MAP.toFixed(1)} + 0.5;
    if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0 || p.y > 34.0) break;
    vec4 h = texture2D(tH, q);
    bool roof = h.g > 0.5 && p.y > 25.4 && p.y < 27.6;
    if (h.r > p.y || roof) {
      float lit = farShade(p + vec3(0.0, 0.8, 0.0));
      vec3 n = texture2D(tNoise, vec2(p.x + p.z, p.y * 2.0) * 0.11).rgb;
      vec3 alb = roof ? vec3(0.09) : h.r < 1.3 ? uSeats * 0.35 : mix(mix(uSeats, uSeats2, smoothstep(0.42, 0.58, n.r)), vec3(0.42, 0.4, 0.38), smoothstep(0.45, 0.65, n.g)) * (0.35 + n.b * 0.9);
      return alb * (uSunCol * lit * 0.22 + uAmb * (roof ? 0.5 : 0.9) + uLampCol * uNight * 0.16);
    }
    t += 0.9 + t * 0.15;
  }
  return skyAt(d);
}
void main(){
  vec3 c = texture2D(tHdr, vUv).rgb; gl_FragColor = vec4(c, 1.0);
  float z = texture2D(tDepth, vUv).r; if (z >= 1.0) return;
  vec3 p = worldAt(vUv, z); if (p.y > 0.03 + distance(p, uCam) * 0.0025 || abs(p.x) > 33.0 || abs(p.z) > 49.0 || outsideD(p.xz) > 0.0) return;
  vec3 V = p - uCam; float dist = length(V); V /= dist;
  float pu = puddle(p.xz) * smoothstep(0.35, 0.75, uWetness);
  // Wellen und Halme kippen die Fläche; mit der Entfernung laufen sie aus
  vec4 n1 = texture2D(tNoise, p.xz * 0.9 + uTime * 0.03), n2 = texture2D(tNoise, p.xz * 2.7 - uTime * 0.045), n3 = texture2D(tNoise, p.xz * 7.0);
  float near = exp(-dist / 42.0);
  vec2 rip = ((n1.ba - 0.5) * 0.020 + (n2.ab - 0.5) * (0.012 + uRain * 0.05)) * near, blades = ((n3.rg - 0.5) * 0.2 + (n2.rg - 0.5) * 0.16) * near;
  vec3 N = normalize(vec3(mix(blades, rip, pu), 1.0).xzy);
  vec3 d = reflect(V, N); d.y = abs(d.y) + 0.004; d = normalize(d);
  float cs = clamp(dot(-V, N), 0.0, 1.0), F = 0.02 + 0.98 * pow(1.0 - cs, 5.0);
  // Wasserfilm auf den Halmen spiegelt schwächer und breiter als eine Pfütze
  float film = 0.26 * uWetness * smoothstep(0.25, 0.75, n1.r * 0.6 + n2.r * 0.4), amt = mix(film, 1.0, pu);
  // Zwischen Halmen gibt es kein Spiegelbild, nur einen weichen Schimmer vom Himmel
  bool grass = onTurf(p.xz);
  if (grass) amt = 0.2 * uWetness * (0.75 + 0.5 * n1.r);
  // Wo die Spiegelung unter 1 % bliebe, genügt das Himmelslicht; das spart den Strahl auf dem größten Teil des Rasens
  bool ray = !grass && F * amt > 0.012;
  // erst im Tiefenbild suchen: Spieler, Tor, Banden
  vec3 R = vec3(0.0); float hit = 0.0, t = 0.12;
  if (ray) for (int i = 0; i < 18; i++) {
    vec3 q = p + d * t; vec4 s = uVP * vec4(q, 1.0); vec3 k = s.xyz / s.w * 0.5 + 0.5;
    if (s.w <= 0.0 || k.x < 0.0 || k.y < 0.0 || k.x > 1.0 || k.y > 1.0) break;
    vec3 b = worldAt(k.xy, texture2D(tDepth, k.xy).r); float gap = length(q - uCam) - length(b - uCam);
    if (gap > 0.02 && gap < 0.35 + t * 0.12 && b.y > 0.05) { vec2 e = min(k.xy, 1.0 - k.xy); hit = smoothstep(0.0, 0.06, min(e.x, e.y)); R = texture2D(tHdr, k.xy).rgb; break; }
    t *= 1.36;
  }
  R = hit >= 1.0 ? min(R, mix(0.9, 4.0, pu)) : ray ? mix(stands(p, d), min(R, mix(0.9, 4.0, pu)), hit) : uAmb;
  if (grass) { vec3 k = skyAt(normalize(vec3(d.x, max(d.y, 0.35), d.z))); R = mix(vec3(dot(k, vec3(0.3, 0.6, 0.1))), k, 0.4); }
  float lit = farShade(p) * cloudShade(p);
  vec3 H = normalize(uSunW - V);
  float sp = pow(max(dot(N, H), 0.0), mix(60.0, 1400.0, pu)) * mix(0.35 - 0.31 * uNight, 26.0, pu);
  // Tropfen glitzern einzeln
  vec4 dr = texture2D(tNoise, p.xz * 23.0); vec3 Nd = normalize(vec3((dr.rg - 0.5) * 1.5, 1.0).xzy);
  sp += pow(max(dot(Nd, H), 0.0), 220.0) * 9.0 * near * (1.0 - pu * 0.7) * smoothstep(0.5, 0.7, dr.a);
  c = mix(c, R, clamp(F * amt * mix(1.35, 1.0, pu), 0.0, 1.0)) + uSunCol * lit * sp * uWetness * (0.05 + F);
  // offenes Wasser zeigt auch bei steilem Blick einen Hauch Himmel
  c += skyAt(vec3(d.x * 0.4, 0.9, d.z * 0.4)) * pu * 0.05;
  gl_FragColor = vec4(c, 1.0);
}`;

/** Letzter Durchgang in voller Bildschirmauflösung: Belichtung, Filmkurve, Nachschärfen, Bildschirmfarben */
export const GRADE = /* glsl */ `
uniform sampler2D tHdr; uniform float uExposure, uSharp, uPop;
${ACES_GLSL}
vec3 at(vec2 uv){ return aces(max(texture2D(tHdr, uv).rgb, 0.0) * uExposure); }
void main(){
  vec3 c = at(vUv);
  if (uSharp > 0.0) {
    // Die Welt hat weniger Bildpunkte als der Schirm: Kanten nachschärfen, aber nie heller oder dunkler als die Nachbarn
    vec2 h = 1.0 / vec2(textureSize(tHdr, 0));
    vec3 a = at(vUv + vec2(h.x, 0.0)), b = at(vUv - vec2(h.x, 0.0)), d = at(vUv + vec2(0.0, h.y)), e = at(vUv - vec2(0.0, h.y));
    c = clamp(c + (c - (a + b + d + e) * 0.25) * uSharp, min(c, min(min(a, b), min(d, e))), max(c, max(max(a, b), max(d, e))));
  }
  c = mix(c * 12.92, 1.055 * pow(max(c, 1e-6), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  // [ANNAHME] kräftigere Farben und etwas mehr Kontrast, damit sich Trikots vom Rasen abheben
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.22 * uPop);
  c = clamp(mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.0 + 0.16 * uPop), 0.0, 1.0);
  gl_FragColor = vec4(c, 1.0);
}`;
