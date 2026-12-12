/**
 * GLSL ES 3.00 vertex shader emitting a single oversized fullscreen triangle
 * purely from gl_VertexID (zero VBO allocation required).
 */
export const FULLSCREEN_QUAD_VERT = `#version 300 es
precision highp float;

out vec2 vUv;

void main() {
  vec2 pos = vec2(
    (gl_VertexID == 1) ? 3.0 : -1.0,
    (gl_VertexID == 2) ? 3.0 : -1.0
  );
  vUv = 0.5 * (pos + 1.0);
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;
