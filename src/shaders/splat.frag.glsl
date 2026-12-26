#version 300 es
precision highp float;
in vec3 vData;
out vec4 outColor;
void main() {
  vec2 p = (gl_PointCoord-.5)*21.;
  float r2 = dot(p,p) + vData.x*vData.x;
  // Discard fragments spilling into an adjacent tile.
  vec2 tile = floor(gl_FragCoord.xy/64.);
  if (r2>110. || tile.x + 8.*tile.y != vData.z) discard;
  float w = .078 * exp(-.0506*r2);
  outColor = vec4(w, w*vData.y,0.,0.);
}
