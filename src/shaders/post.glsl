#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D uImage,uBlur0,uBlur1,uBlur2,uBlur3,uBlur4,uBlur5;
uniform float uExposure;
out vec4 outColor;
void main() {
  vec3 c=texture(uImage,uv).rgb;
  vec3 bloom=texture(uBlur0,uv).rgb*.025+texture(uBlur1,uv).rgb*.036
    +texture(uBlur2,uv).rgb*.056+texture(uBlur3,uv).rgb*.07
    +texture(uBlur4,uv).rgb*.105+texture(uBlur5,uv).rgb*.195;
  // Small point spread and lateral chromatic aberration at high-contrast edges.
  vec2 offset=(uv-.5)/vec2(textureSize(uImage,0));
  c.r=mix(c.r,texture(uImage,uv+.93*offset).r,.7);
  c.b=mix(c.b,texture(uImage,uv-.78*offset).b,.7);
  c=(c*.955+bloom*.78)*uExposure;
  // Filmic shoulder, followed by display transfer and sub-LSB dither.
  c=clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.);
  c=pow(c,vec3(.454545));
  float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))-.5;
  outColor=vec4(c+grain*.021,1.);
}
