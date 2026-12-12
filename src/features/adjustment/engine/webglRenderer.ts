import { DETAIL_EFFECTS_PASS_FRAG } from '../shaders/detailEffectsPass.frag.glsl';
import { FULLSCREEN_QUAD_VERT } from '../shaders/fullscreenQuad.vert.glsl';
import { TONE_COLOR_PASS_FRAG } from '../shaders/toneColorPass.frag.glsl';
import type {
  AdjustmentError,
  AdjustmentParams,
  Result,
  StyleFilterPassParams,
} from '../types/adjustment.types';

interface Pass1Uniforms {
  uSourceTex: WebGLUniformLocation | null;
  uExposure: WebGLUniformLocation | null;
  uContrast: WebGLUniformLocation | null;
  uHighlights: WebGLUniformLocation | null;
  uShadows: WebGLUniformLocation | null;
  uWhites: WebGLUniformLocation | null;
  uBlacks: WebGLUniformLocation | null;
  uTemperature: WebGLUniformLocation | null;
  uTint: WebGLUniformLocation | null;
  uVibrance: WebGLUniformLocation | null;
  uSaturation: WebGLUniformLocation | null;
  uFade: WebGLUniformLocation | null;
}

interface Pass2Uniforms {
  uPass1Tex: WebGLUniformLocation | null;
  uTexelSize: WebGLUniformLocation | null;
  uClarity: WebGLUniformLocation | null;
  uSharpen: WebGLUniformLocation | null;
  uVignette: WebGLUniformLocation | null;
  uGrain: WebGLUniformLocation | null;
  uStyleEnabled: WebGLUniformLocation | null;
  uStyleBrightness: WebGLUniformLocation | null;
  uStyleContrast: WebGLUniformLocation | null;
  uStyleSaturation: WebGLUniformLocation | null;
  uStyleTemperature: WebGLUniformLocation | null;
  uStyleFade: WebGLUniformLocation | null;
  uStyleTint: WebGLUniformLocation | null;
  uStyleVignette: WebGLUniformLocation | null;
  uStyleGrain: WebGLUniformLocation | null;
}

function makeError(
  code: AdjustmentError['code'],
  message: string,
  recoverable: boolean,
): Result<never> {
  return { ok: false, error: { code, message, recoverable } };
}

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): Result<WebGLShader> {
  const shader = gl.createShader(type);
  if (!shader) {
    return makeError('SHADER_COMPILE_FAILED', '無法建立 WebGL2 Shader 物件', true);
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);

  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? 'Unknown shader compile error';
    gl.deleteShader(shader);
    return makeError('SHADER_COMPILE_FAILED', `Shader 編譯失敗: ${log}`, true);
  }
  return { ok: true, value: shader };
}

function createProgram(
  gl: WebGL2RenderingContext,
  vertSrc: string,
  fragSrc: string,
): Result<WebGLProgram> {
  const vertRes = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
  if (!vertRes.ok) return vertRes;

  const fragRes = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  if (!fragRes.ok) {
    gl.deleteShader(vertRes.value);
    return fragRes;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vertRes.value);
    gl.deleteShader(fragRes.value);
    return makeError('SHADER_COMPILE_FAILED', '無法建立 WebGL2 Program', true);
  }

  gl.attachShader(program, vertRes.value);
  gl.attachShader(program, fragRes.value);
  gl.linkProgram(program);

  gl.deleteShader(vertRes.value);
  gl.deleteShader(fragRes.value);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program) ?? 'Unknown program link error';
    gl.deleteProgram(program);
    return makeError('SHADER_COMPILE_FAILED', `Program 連結失敗: ${log}`, true);
  }

  return { ok: true, value: program };
}

function createTexture2D(
  gl: WebGL2RenderingContext,
  width: number,
  height: number,
  source?: TexImageSource,
): WebGLTexture | null {
  const tex = gl.createTexture();
  if (!tex) return null;

  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  if (source) {
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
  } else {
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      width,
      height,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null,
    );
  }

  gl.bindTexture(gl.TEXTURE_2D, null);
  return tex;
}

export class WebGLAdjustmentRenderer {
  private canvas: HTMLCanvasElement | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private vao: WebGLVertexArrayObject | null = null;

  private pass1Program: WebGLProgram | null = null;
  private pass2Program: WebGLProgram | null = null;
  private pass1Uniforms: Pass1Uniforms | null = null;
  private pass2Uniforms: Pass2Uniforms | null = null;

  private sourceTexture: WebGLTexture | null = null;
  private pass1Texture: WebGLTexture | null = null;
  private pass1Fbo: WebGLFramebuffer | null = null;

  private histTexture: WebGLTexture | null = null;
  private histFbo: WebGLFramebuffer | null = null;
  private histWidth = 0;
  private histHeight = 0;
  private histPixelBuffer: Uint8Array | null = null;

  private width = 0;
  private height = 0;
  private contextLost = false;
  private disposed = false;

  private lastParams: AdjustmentParams | null = null;
  private lastStyleFilter: StyleFilterPassParams | null = null;
  private onContextLostCallback: (() => void) | null = null;

  private readonly handleContextLost = (event: Event): void => {
    event.preventDefault();
    this.contextLost = true;
    this.onContextLostCallback?.();
  };

  private readonly handleContextRestored = (): void => {
    this.contextLost = false;
  };

  static isSupported(): boolean {
    if (typeof document === 'undefined') return false;
    try {
      const probe = document.createElement('canvas');
      probe.width = 2;
      probe.height = 2;
      const gl = probe.getContext('webgl2', {
        alpha: true,
        antialias: false,
        depth: false,
        stencil: false,
      });
      if (!gl) return false;
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return true;
    } catch {
      return false;
    }
  }

  setContextLostHandler(handler: (() => void) | null): void {
    this.onContextLostCallback = handler;
  }

  init(
    canvas: HTMLCanvasElement,
    source: TexImageSource,
    width: number,
    height: number,
  ): Result<void> {
    this.dispose();
    this.disposed = false;
    this.contextLost = false;

    if (width <= 0 || height <= 0) {
      return makeError('SOURCE_IMAGE_INVALID', '來源影像尺寸無效（寬或高為 0）', false);
    }

    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });

    if (!gl) {
      return makeError('WEBGL_UNAVAILABLE', '此瀏覽器無法建立 WebGL2 渲染環境', true);
    }

    this.canvas = canvas;
    this.gl = gl;
    this.width = width;
    this.height = height;

    canvas.width = width;
    canvas.height = height;
    canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    const p1Res = createProgram(gl, FULLSCREEN_QUAD_VERT, TONE_COLOR_PASS_FRAG);
    if (!p1Res.ok) {
      this.dispose();
      return p1Res;
    }

    const p2Res = createProgram(gl, FULLSCREEN_QUAD_VERT, DETAIL_EFFECTS_PASS_FRAG);
    if (!p2Res.ok) {
      gl.deleteProgram(p1Res.value);
      this.dispose();
      return p2Res;
    }

    this.pass1Program = p1Res.value;
    this.pass2Program = p2Res.value;
    this.vao = gl.createVertexArray();

    this.pass1Uniforms = {
      uSourceTex: gl.getUniformLocation(this.pass1Program, 'uSourceTex'),
      uExposure: gl.getUniformLocation(this.pass1Program, 'uExposure'),
      uContrast: gl.getUniformLocation(this.pass1Program, 'uContrast'),
      uHighlights: gl.getUniformLocation(this.pass1Program, 'uHighlights'),
      uShadows: gl.getUniformLocation(this.pass1Program, 'uShadows'),
      uWhites: gl.getUniformLocation(this.pass1Program, 'uWhites'),
      uBlacks: gl.getUniformLocation(this.pass1Program, 'uBlacks'),
      uTemperature: gl.getUniformLocation(this.pass1Program, 'uTemperature'),
      uTint: gl.getUniformLocation(this.pass1Program, 'uTint'),
      uVibrance: gl.getUniformLocation(this.pass1Program, 'uVibrance'),
      uSaturation: gl.getUniformLocation(this.pass1Program, 'uSaturation'),
      uFade: gl.getUniformLocation(this.pass1Program, 'uFade'),
    };

    this.pass2Uniforms = {
      uPass1Tex: gl.getUniformLocation(this.pass2Program, 'uPass1Tex'),
      uTexelSize: gl.getUniformLocation(this.pass2Program, 'uTexelSize'),
      uClarity: gl.getUniformLocation(this.pass2Program, 'uClarity'),
      uSharpen: gl.getUniformLocation(this.pass2Program, 'uSharpen'),
      uVignette: gl.getUniformLocation(this.pass2Program, 'uVignette'),
      uGrain: gl.getUniformLocation(this.pass2Program, 'uGrain'),
      uStyleEnabled: gl.getUniformLocation(this.pass2Program, 'uStyleEnabled'),
      uStyleBrightness: gl.getUniformLocation(this.pass2Program, 'uStyleBrightness'),
      uStyleContrast: gl.getUniformLocation(this.pass2Program, 'uStyleContrast'),
      uStyleSaturation: gl.getUniformLocation(this.pass2Program, 'uStyleSaturation'),
      uStyleTemperature: gl.getUniformLocation(this.pass2Program, 'uStyleTemperature'),
      uStyleFade: gl.getUniformLocation(this.pass2Program, 'uStyleFade'),
      uStyleTint: gl.getUniformLocation(this.pass2Program, 'uStyleTint'),
      uStyleVignette: gl.getUniformLocation(this.pass2Program, 'uStyleVignette'),
      uStyleGrain: gl.getUniformLocation(this.pass2Program, 'uStyleGrain'),
    };

    try {
      this.sourceTexture = createTexture2D(gl, width, height, source);
      this.pass1Texture = createTexture2D(gl, width, height);
    } catch {
      this.dispose();
      return makeError('SOURCE_IMAGE_INVALID', '上傳底圖紋理至 GPU 失敗', true);
    }

    if (!this.sourceTexture || !this.pass1Texture) {
      this.dispose();
      return makeError('WEBGL_UNAVAILABLE', '建立 GPU 紋理資源失敗', true);
    }

    this.pass1Fbo = gl.createFramebuffer();
    if (!this.pass1Fbo) {
      this.dispose();
      return makeError('WEBGL_UNAVAILABLE', '建立 Pass 1 Framebuffer 失敗', true);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.pass1Fbo);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      this.pass1Texture,
      0,
    );
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      this.dispose();
      return makeError('WEBGL_UNAVAILABLE', 'WebGL2 Framebuffer 不完整，自動切換相容模式', true);
    }

    return { ok: true, value: undefined };
  }

  /**
   * Re-uploads a dynamic video/canvas frame onto the existing GPU context with zero
   * WebGL2 context re-creation. Reallocates FBO/textures only when dimensions change.
   */
  updateSource(source: TexImageSource, width: number, height: number): Result<void> {
    if (this.disposed || !this.gl || !this.canvas || !this.sourceTexture) {
      return makeError('WEBGL_UNAVAILABLE', 'WebGL2 渲染器尚未初始化', true);
    }
    if (this.contextLost || this.gl.isContextLost()) {
      this.contextLost = true;
      return makeError('CONTEXT_LOST', 'WebGL2 渲染環境已遺失', true);
    }
    if (width <= 0 || height <= 0) {
      return makeError('SOURCE_IMAGE_INVALID', '來源影像尺寸無效（寬或高為 0）', false);
    }

    const gl = this.gl;
    const resized = width !== this.width || height !== this.height;

    if (resized) {
      this.width = width;
      this.height = height;
      this.canvas.width = width;
      this.canvas.height = height;

      if (this.pass1Texture) gl.deleteTexture(this.pass1Texture);
      this.pass1Texture = createTexture2D(gl, width, height);
      if (!this.pass1Texture || !this.pass1Fbo) {
        return makeError('WEBGL_UNAVAILABLE', '重建 GPU Framebuffer 紋理失敗', true);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.pass1Fbo);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        this.pass1Texture,
        0,
      );
      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (status !== gl.FRAMEBUFFER_COMPLETE) {
        return makeError('WEBGL_UNAVAILABLE', 'WebGL2 Framebuffer 尺寸調整失敗', true);
      }
    }

    try {
      gl.bindTexture(gl.TEXTURE_2D, this.sourceTexture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
      gl.bindTexture(gl.TEXTURE_2D, null);
      return { ok: true, value: undefined };
    } catch {
      return makeError('SOURCE_IMAGE_INVALID', '更新影片幀紋理至 GPU 失敗', true);
    }
  }

  private bindPass2Uniforms(
    gl: WebGL2RenderingContext,
    u2: Pass2Uniforms,
    params: AdjustmentParams,
    styleFilter: StyleFilterPassParams | null,
  ): void {
    gl.uniform1i(u2.uPass1Tex, 0);
    gl.uniform2f(u2.uTexelSize, 1 / Math.max(1, this.width), 1 / Math.max(1, this.height));
    gl.uniform1f(u2.uClarity, params.clarity);
    gl.uniform1f(u2.uSharpen, params.sharpen);
    gl.uniform1f(u2.uVignette, params.vignette);
    gl.uniform1f(u2.uGrain, params.grain);

    if (styleFilter) {
      gl.uniform1f(u2.uStyleEnabled, 1.0);
      gl.uniform1f(u2.uStyleBrightness, styleFilter.brightness);
      gl.uniform1f(u2.uStyleContrast, styleFilter.contrast);
      gl.uniform1f(u2.uStyleSaturation, styleFilter.saturation);
      gl.uniform1f(u2.uStyleTemperature, styleFilter.temperature);
      gl.uniform1f(u2.uStyleFade, styleFilter.fade);
      if (styleFilter.tint) {
        gl.uniform4f(
          u2.uStyleTint,
          styleFilter.tint[0] / 255,
          styleFilter.tint[1] / 255,
          styleFilter.tint[2] / 255,
          styleFilter.tint[3],
        );
      } else {
        gl.uniform4f(u2.uStyleTint, 0, 0, 0, 0);
      }
      gl.uniform1f(u2.uStyleVignette, styleFilter.vignette);
      gl.uniform1f(u2.uStyleGrain, styleFilter.grain);
    } else {
      gl.uniform1f(u2.uStyleEnabled, 0.0);
      gl.uniform1f(u2.uStyleBrightness, 0.0);
      gl.uniform1f(u2.uStyleContrast, 1.0);
      gl.uniform1f(u2.uStyleSaturation, 1.0);
      gl.uniform1f(u2.uStyleTemperature, 0.0);
      gl.uniform1f(u2.uStyleFade, 0.0);
      gl.uniform4f(u2.uStyleTint, 0, 0, 0, 0);
      gl.uniform1f(u2.uStyleVignette, 0.0);
      gl.uniform1f(u2.uStyleGrain, 0.0);
    }
  }

  render(
    params: AdjustmentParams,
    styleFilter: StyleFilterPassParams | null = null,
  ): Result<void> {
    if (this.disposed || !this.gl || !this.pass1Program || !this.pass2Program) {
      return makeError('WEBGL_UNAVAILABLE', 'WebGL2 渲染器尚未初始化', true);
    }
    if (this.contextLost || this.gl.isContextLost()) {
      this.contextLost = true;
      return makeError('CONTEXT_LOST', 'WebGL2 渲染環境已遺失', true);
    }

    const gl = this.gl;
    const u1 = this.pass1Uniforms;
    const u2 = this.pass2Uniforms;
    if (!u1 || !u2 || !this.sourceTexture || !this.pass1Texture || !this.pass1Fbo) {
      return makeError('WEBGL_UNAVAILABLE', 'WebGL2 資源狀態無效', true);
    }

    this.lastParams = params;
    this.lastStyleFilter = styleFilter;

    gl.bindVertexArray(this.vao);

    // Pass 1: Tone & Color -> pass1Fbo
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.pass1Fbo);
    gl.viewport(0, 0, this.width, this.height);
    gl.useProgram(this.pass1Program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sourceTexture);
    gl.uniform1i(u1.uSourceTex, 0);
    gl.uniform1f(u1.uExposure, params.exposure);
    gl.uniform1f(u1.uContrast, params.contrast);
    gl.uniform1f(u1.uHighlights, params.highlights);
    gl.uniform1f(u1.uShadows, params.shadows);
    gl.uniform1f(u1.uWhites, params.whites);
    gl.uniform1f(u1.uBlacks, params.blacks);
    gl.uniform1f(u1.uTemperature, params.temperature);
    gl.uniform1f(u1.uTint, params.tint);
    gl.uniform1f(u1.uVibrance, params.vibrance);
    gl.uniform1f(u1.uSaturation, params.saturation);
    gl.uniform1f(u1.uFade, params.fade);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Pass 2: Detail, Effects & Optional Style Filter -> screen framebuffer
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.useProgram(this.pass2Program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.pass1Texture);
    this.bindPass2Uniforms(gl, u2, params, styleFilter);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindVertexArray(null);
    return { ok: true, value: undefined };
  }

  private ensureHistogramFbo(targetSize: number): boolean {
    if (!this.gl || this.width <= 0 || this.height <= 0) return false;
    const gl = this.gl;
    const clampedTarget = Math.max(32, Math.min(256, Math.round(targetSize)));
    const scale = Math.min(1, clampedTarget / Math.max(this.width, this.height));
    const w = Math.max(1, Math.round(this.width * scale));
    const h = Math.max(1, Math.round(this.height * scale));

    if (this.histFbo && this.histTexture && this.histWidth === w && this.histHeight === h) {
      return true;
    }

    if (this.histTexture) gl.deleteTexture(this.histTexture);
    if (this.histFbo) gl.deleteFramebuffer(this.histFbo);

    this.histTexture = createTexture2D(gl, w, h);
    this.histFbo = gl.createFramebuffer();
    if (!this.histTexture || !this.histFbo) {
      this.histWidth = 0;
      this.histHeight = 0;
      return false;
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.histFbo);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      this.histTexture,
      0,
    );
    const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    if (!complete) {
      gl.deleteTexture(this.histTexture);
      gl.deleteFramebuffer(this.histFbo);
      this.histTexture = null;
      this.histFbo = null;
      return false;
    }

    this.histWidth = w;
    this.histHeight = h;
    this.histPixelBuffer = new Uint8Array(w * h * 4);
    return true;
  }

  /**
   * Renders Pass 2 into a dedicated <=256px FBO and reads pixels back with minimal stall.
   */
  readDownsampledPixels(targetSize = 256): Uint8ClampedArray | null {
    if (
      this.disposed ||
      this.contextLost ||
      !this.gl ||
      !this.pass2Program ||
      !this.pass2Uniforms ||
      !this.pass1Texture ||
      !this.lastParams
    ) {
      return null;
    }

    const gl = this.gl;
    if (gl.isContextLost()) {
      this.contextLost = true;
      return null;
    }

    if (!this.ensureHistogramFbo(targetSize) || !this.histFbo || !this.histPixelBuffer) {
      return null;
    }

    gl.bindVertexArray(this.vao);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.histFbo);
    gl.viewport(0, 0, this.histWidth, this.histHeight);
    gl.useProgram(this.pass2Program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.pass1Texture);
    this.bindPass2Uniforms(gl, this.pass2Uniforms, this.lastParams, this.lastStyleFilter);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.readPixels(
      0,
      0,
      this.histWidth,
      this.histHeight,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      this.histPixelBuffer,
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);

    return new Uint8ClampedArray(
      this.histPixelBuffer.buffer,
      this.histPixelBuffer.byteOffset,
      this.histPixelBuffer.byteLength,
    );
  }

  dispose(): void {
    this.disposed = true;

    if (this.canvas) {
      this.canvas.removeEventListener('webglcontextlost', this.handleContextLost, false);
      this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored, false);
    }

    if (this.gl) {
      const gl = this.gl;
      try {
        if (this.sourceTexture) gl.deleteTexture(this.sourceTexture);
        if (this.pass1Texture) gl.deleteTexture(this.pass1Texture);
        if (this.pass1Fbo) gl.deleteFramebuffer(this.pass1Fbo);
        if (this.histTexture) gl.deleteTexture(this.histTexture);
        if (this.histFbo) gl.deleteFramebuffer(this.histFbo);
        if (this.vao) gl.deleteVertexArray(this.vao);
        if (this.pass1Program) gl.deleteProgram(this.pass1Program);
        if (this.pass2Program) gl.deleteProgram(this.pass2Program);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      } catch {
        // Best-effort cleanup when context is already torn down
      }
    }

    this.canvas = null;
    this.gl = null;
    this.vao = null;
    this.pass1Program = null;
    this.pass2Program = null;
    this.pass1Uniforms = null;
    this.pass2Uniforms = null;
    this.sourceTexture = null;
    this.pass1Texture = null;
    this.pass1Fbo = null;
    this.histTexture = null;
    this.histFbo = null;
    this.histPixelBuffer = null;
    this.histWidth = 0;
    this.histHeight = 0;
    this.lastParams = null;
    this.lastStyleFilter = null;
    this.onContextLostCallback = null;
  }
}
