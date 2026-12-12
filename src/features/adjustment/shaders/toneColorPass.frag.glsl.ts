/**
 * GLSL ES 3.00 Pass 1 Fragment Shader — Tone & Color Pipeline.
 *
 * Strict processing order (Section 2.6):
 *   sRGB -> Linear
 *   -> Exposure (EV stops)
 *   -> Temperature & Tint (balanced linear white-balance matrix)
 *   -> Highlights & Shadows (Rec.709 luminance-masked recovery/lift)
 *   -> Whites & Blacks (tonal endpoint remapping)
 *   -> Linear -> sRGB
 *   -> Contrast (perceptual S-curve around 0.5)
 *   -> Fade (matte film black-point lift)
 *   -> Vibrance (low-saturation weighted, skin-tone protected)
 *   -> Saturation (Rec.709 chroma scaling)
 *
 * Identity guarantee: when all 11 uniforms are 0.0, output matches source pixel (<= 1/255).
 */
export const TONE_COLOR_PASS_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSourceTex;

// Light (光影)
uniform float uExposure;    // [-100, 100]
uniform float uContrast;    // [-100, 100]
uniform float uHighlights;  // [-100, 100]
uniform float uShadows;     // [-100, 100]
uniform float uWhites;      // [-100, 100]
uniform float uBlacks;      // [-100, 100]

// Color (色彩)
uniform float uTemperature; // [-100, 100]
uniform float uTint;        // [-100, 100]
uniform float uVibrance;    // [-100, 100]
uniform float uSaturation;  // [-100, 100]

// Style tonal lift
uniform float uFade;        // [0, 100]

const vec3 LUMA_REC709 = vec3(0.2126, 0.7152, 0.0722);

vec3 srgbToLinear(vec3 c) {
  vec3 safe = max(c, vec3(0.0));
  vec3 low = safe / 12.92;
  vec3 high = pow((safe + 0.055) / 1.055, vec3(2.4));
  return mix(low, high, step(vec3(0.04045), safe));
}

vec3 linearToSrgb(vec3 c) {
  vec3 safe = max(c, vec3(0.0));
  vec3 low = safe * 12.92;
  vec3 high = 1.055 * pow(safe, vec3(1.0 / 2.4)) - 0.055;
  return mix(low, high, step(vec3(0.0031308), safe));
}

void main() {
  vec4 texel = texture(uSourceTex, vUv);
  vec3 color = texel.rgb;

  // Fast exact bypass when all Pass 1 uniforms are zero
  float anyActive =
    abs(uExposure) + abs(uContrast) + abs(uHighlights) + abs(uShadows) +
    abs(uWhites) + abs(uBlacks) + abs(uTemperature) + abs(uTint) +
    abs(uVibrance) + abs(uSaturation) + abs(uFade);

  if (anyActive < 0.0001) {
    fragColor = texel;
    return;
  }

  // 1. sRGB -> Linear
  vec3 lin = srgbToLinear(color);

  // 2. Exposure ([-100, 100] -> [-2.0, +2.0] EV)
  if (abs(uExposure) > 0.0001) {
    lin *= pow(2.0, uExposure * 0.02);
  }

  // 3. Temperature & Tint (luminance-preserving white balance gains)
  if (abs(uTemperature) > 0.0001 || abs(uTint) > 0.0001) {
    float temp = uTemperature * 0.01; // [-1, 1]
    float tint = uTint * 0.01;        // [-1, 1]
    vec3 wbGain = vec3(
      1.0 + temp * 0.28 + tint * 0.14,
      1.0 + temp * 0.03 - tint * 0.20,
      1.0 - temp * 0.28 + tint * 0.14
    );
    wbGain = max(wbGain, vec3(0.2));
    float origLuma = dot(lin, LUMA_REC709);
    vec3 balanced = lin * wbGain;
    float newLuma = max(dot(balanced, LUMA_REC709), 0.0001);
    float preserve = mix(1.0, origLuma / newLuma, 0.55);
    lin = max(balanced * preserve, vec3(0.0));
  }

  // 4. Highlights & Shadows (luminance-masked tonal shaping in linear/display blend)
  vec3 srgb = linearToSrgb(clamp(lin, 0.0, 2.5));
  if (abs(uHighlights) > 0.0001 || abs(uShadows) > 0.0001) {
    float l = clamp(dot(srgb, LUMA_REC709), 0.0, 1.0);
    float hiMask = smoothstep(0.32, 0.95, l);
    float shMask = 1.0 - smoothstep(0.05, 0.65, l);

    float hiAmt = uHighlights * 0.01;
    float shAmt = uShadows * 0.01;

    // Gentle highlight recovery/boost and shadow open/deepen
    float hiShift = hiMask * hiAmt * (hiAmt < 0.0 ? 0.36 : 0.28);
    float shShift = shMask * shAmt * (shAmt > 0.0 ? 0.38 : 0.28);

    // Apply proportional to channel luminance to preserve hue
    float targetL = clamp(l + hiShift * (1.0 - l * 0.35) + shShift * (0.15 + (1.0 - l) * 0.85), 0.0, 1.0);
    float deltaL = targetL - l;
    srgb = clamp(srgb + vec3(deltaL), 0.0, 1.0);
  }

  // 5. Whites & Blacks (upper & lower endpoint remapping)
  if (abs(uWhites) > 0.0001 || abs(uBlacks) > 0.0001) {
    float wAmt = uWhites * 0.01;
    float bAmt = uBlacks * 0.01;
    float l = clamp(dot(srgb, LUMA_REC709), 0.0, 1.0);
    float whiteWeight = smoothstep(0.55, 1.0, l);
    float blackWeight = 1.0 - smoothstep(0.0, 0.45, l);
    srgb = clamp(
      srgb + vec3(whiteWeight * wAmt * 0.30 + blackWeight * bAmt * 0.28),
      0.0,
      1.0
    );
  }

  // 6. Contrast (smooth S-curve around 0.5 pivot)
  if (abs(uContrast) > 0.0001) {
    float cAmt = uContrast * 0.01;
    // Blend linear slope with subtle smoothstep S-curve for natural contrast
    float slope = cAmt >= 0.0 ? (1.0 + cAmt * 0.72) : (1.0 + cAmt * 0.55);
    vec3 linearContrast = (srgb - 0.5) * slope + 0.5;
    vec3 sCurve = srgb * srgb * (3.0 - 2.0 * srgb);
    vec3 blended = cAmt >= 0.0
      ? mix(linearContrast, mix(srgb, sCurve, clamp(cAmt * 0.85, 0.0, 1.0)), 0.35)
      : linearContrast;
    srgb = clamp(blended, 0.0, 1.0);
  }

  // 7. Fade (matte black-point lift)
  if (uFade > 0.0001) {
    float f = uFade * 0.01;
    float lift = f * 0.22;
    float compress = 1.0 - f * 0.16;
    srgb = clamp(srgb * compress + vec3(lift), 0.0, 1.0);
  }

  // 8. Vibrance (low-saturation boost with subtle skin-tone protection)
  if (abs(uVibrance) > 0.0001) {
    float vAmt = uVibrance * 0.01;
    float luma = dot(srgb, LUMA_REC709);
    float maxC = max(srgb.r, max(srgb.g, srgb.b));
    float minC = min(srgb.r, min(srgb.g, srgb.b));
    float sat = maxC - minC;
    // Protect warm skin hues (R > G > B) from over-saturation when pushing positive
    float skinLikelihood =
      smoothstep(0.0, 0.22, srgb.r - srgb.g) *
      smoothstep(0.0, 0.18, srgb.g - srgb.b);
    float skinProtect = vAmt > 0.0 ? (1.0 - skinLikelihood * 0.45) : 1.0;
    float weight = (1.0 - clamp(sat * 1.15, 0.0, 0.92)) * skinProtect;
    float factor = max(0.0, 1.0 + vAmt * 0.95 * weight);
    srgb = clamp(mix(vec3(luma), srgb, factor), 0.0, 1.0);
  }

  // 9. Saturation (Rec.709 uniform chroma scaling)
  if (abs(uSaturation) > 0.0001) {
    float luma = dot(srgb, LUMA_REC709);
    float factor = max(0.0, 1.0 + uSaturation * 0.01);
    srgb = clamp(mix(vec3(luma), srgb, factor), 0.0, 1.0);
  }

  fragColor = vec4(clamp(srgb, 0.0, 1.0), texel.a);
}
`;
