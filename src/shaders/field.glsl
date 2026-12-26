#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 outColor;
uniform sampler2D uDensity;
vec2 field(vec3 p) {
  if(p.y< -2.03 || p.y>2.38) return vec2(0.);
  vec3 v=(p+vec3(1.12,2.06,1.12))/.035;
  vec2 xz=clamp(v.xz,vec2(.5),vec2(63.5));
  float s=floor(v.y-.5);
  vec2 t0=vec2(mod(s,8.),floor(s/8.));
  vec2 t1=vec2(mod(s+1.,8.),floor((s+1.)/8.));
  vec2 a=texture(uDensity,(t0*64.+xz)/vec2(512.,1024.)).rg;
  vec2 b=texture(uDensity,(t1*64.+xz)/vec2(512.,1024.)).rg;
  return mix(a,b,v.y-.5-s);
}
float wax(vec3 p) { return field(p).x; }
