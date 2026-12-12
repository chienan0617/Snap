/**
 * GLSL ES 3.00 Pass 2 Fragment Shader — Detail, Style Effects & Optional WYSIWYG Style Filter.
 *
 * Strict processing order (Section 2.6 + ADR-02):
 *   1. Clarity (large-radius midtone local contrast)
 *   2. Sharpen (3x3 luminance Unsharp Mask)
 *   3. Vignette (smooth radial optical falloff)
 *   4. Grain (deterministic non-flickering film grain)
 *   5. Optional Existing CA Studio Style Filter Pass (WYSIWYG preview parity)
 */
export const DETAIL_EFFECTS_PASS_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uPass1Tex;
uniform vec2 uTexelSize;

// Detail & Style (細節與風格)
uniform float uClarity;   // [-100, 100]
uniform float uSharpen;   // [0, 100]
uniform float uVignette;  // [0, 100]
uniform float uGrain;     // [0, 100]

// Optional CA Studio Style Filter overlay (0 = disabled, 1 = enabled)
uniform float uStyleEnabled;
uniform float uStyleBrightness;  // additive [-0.4, 0.4]
uniform float uStyleContrast;    // multiplier [0.35, 1.8]
uniform float uStyleSaturation;  // multiplier [0, 2.0]
uniform float uStyleTemperature; // [-1, 1]
uniform float uStyleFade;        // [0, 0.35]
uniform vec4 uStyleTint;         // [r/255, g/255, b/255, alpha]
uniform float uStyleVignette;    // [0, 0.75]
uniform float uStyleGrain;       // [0, 34]

const vec3 LUMA_REC709 = vec3(0.2126, 0.7152, 0.0722);

// Deterministic hash from normalized UV quantized to fixed virtual grid so grain never flickers
float hashGrain(vec2 uv) {
  vec2 p = floor(uv * 1024.0);
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z) * 2.0 - 1.0;
}

void main() {
  vec4 centerTexel = texture(uPass1Tex, vUv);
  vec3 color = centerTexel.rgb;

  // 1. Clarity: large-radius midtone local contrast enhancement
  if (abs(uClarity) > 0.0001) {
    vec2 r1 = uTexelSize * 2.5;
    vec2 r2 = uTexelSize * 5.0;

    vec3 blur = centerTexel.rgb * 0.20;
    blur += texture(uPass1Tex, vUv + vec2( r1.x,  0.0)).rgb * 0.10;
    blur += texture(uPass1Tex, vUv + vec2(-r1.x,  0.0)).rgb * 0.10;
    blur += texture(uPass1Tex, vUv + vec2( 0.0,  r1.y)).rgb * 0.10;
    blur += texture(uPass1Tex, vUv + vec2( 0.0, -r1.y)).rgb * 0.10;
    blur += texture(uPass1Tex, vUv + vec2( r2.x,  r2.y)).rgb * 0.10;
    blur += texture(uPass1Tex, vUv + vec2(-r2.x,  r2.y)).rgb * 0.10;
    blur += texture(uPass1Tex, vUv + vec2( r2.x, -r2.y)).rgb * 0.10;
    blur += texture(uPass1Tex, vUv + vec2(-r2.x, -r2.y)).rgb * 0.10;

    float luma = clamp(dot(color, LUMA_REC709), 0.0, 1.0);
    // Midtone bell mask: 0 at pure black/white, 1.0 at mid-grey
    float midMask = 4.0 * luma * (1.0 - luma);
    vec3 highPass = color - blur;
    float clarityAmt = (uClarity * 0.01) * 0.68;
    color = clamp(color + highPass * clarityAmt * midMask, 0.0, 1.0);
  }

  // 2. Sharpen: 3x3 luminance Unsharp Mask (avoids amplifying chroma noise)
  if (uSharpen > 0.0001) {
    vec2 tx = uTexelSize;
    vec3 n  = texture(uPass1Tex, vUv + vec2( 0.0,  tx.y)).rgb;
    vec3 s  = texture(uPass1Tex, vUv + vec2( 0.0, -tx.y)).rgb;
    vec3 e  = texture(uPass1Tex, vUv + vec2( tx.x,  0.0)).rgb;
    vec3 w  = texture(uPass1Tex, vUv + vec2(-tx.x,  0.0)).rgb;
    vec3 ne = texture(uPass1Tex, vUv + vec2( tx.x,  tx.y)).rgb;
    vec3 nw = texture(uPass1Tex, vUv + vec2(-tx.x,  tx.y)).rgb;
    vec3 se = texture(uPass1Tex, vUv + vec2( tx.x, -tx.y)).rgb;
    vec3 sw = texture(uPass1Tex, vUv + vec2(-tx.x, -tx.y)).rgb;

    vec3 blur3 =
      centerTexel.rgb * 0.25 +
      (n + s + e + w) * 0.125 +
      (ne + nw + se + sw) * 0.0625;

    float sharpDelta = dot(centerTexel.rgb - blur3, LUMA_REC709);
    float amount = (uSharpen * 0.01) * 1.45;
    color = clamp(color + vec3(sharpDelta * amount), 0.0, 1.0);
  }

  // 3. Vignette: smooth optical radial darkening
  if (uVignette > 0.0001) {
    vec2 centered = (vUv - 0.5) * 2.0;
    float dist = length(centered);
    float vigMask = smoothstep(0.42, 1.38, dist);
    float strength = (uVignette * 0.01) * 0.72;
    color *= (1.0 - vigMask * strength);
  }

  // 4. Grain: deterministic silver-halide film luminance noise
  if (uGrain > 0.0001) {
    float luma = dot(color, LUMA_REC709);
    float midWeight = 0.55 + 0.45 * (4.0 * luma * (1.0 - luma));
    float noise = hashGrain(vUv) * (uGrain * 0.01) * 0.11 * midWeight;
    color = clamp(color + vec3(noise), 0.0, 1.0);
  }

  // 5. Optional Existing CA Studio Style Filter Pass (WYSIWYG parity with filterPipeline.ts)
  if (uStyleEnabled > 0.5) {
    float tempShift = uStyleTemperature * (26.0 / 255.0);
    color.r += uStyleBrightness + tempShift;
    color.g += uStyleBrightness;
    color.b += uStyleBrightness - tempShift;

    color = (color - 0.5) * uStyleContrast + 0.5;

    if (abs(uStyleSaturation - 1.0) > 0.0001) {
      float luma = dot(color, LUMA_REC709);
      color = mix(vec3(luma), color, uStyleSaturation);
    }

    if (uStyleFade > 0.0001) {
      float compress = 1.0 - uStyleFade * 0.55;
      color = color * compress + vec3(uStyleFade);
    }

    if (uStyleTint.a > 0.0001) {
      color = mix(color, uStyleTint.rgb, uStyleTint.a);
    }

    if (uStyleGrain > 0.5) {
      float g = hashGrain(vUv + vec2(0.37, 0.71)) * (uStyleGrain / 255.0);
      color += vec3(g);
    }

    color = clamp(color, 0.0, 1.0);

    if (uStyleVignette > 0.01) {
      vec2 centered = (vUv - 0.5) * 2.0;
      float dist = length(centered);
      float vigMask = smoothstep(0.68, 1.414, dist);
      color *= (1.0 - vigMask * uStyleVignette);
    }
  }

  fragColor = vec4(clamp(color, 0.0, 1.0), centerTexel.a);
}
`;
