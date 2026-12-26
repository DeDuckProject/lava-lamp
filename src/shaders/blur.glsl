#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D uImage;
out vec4 outColor;
void main() {
  vec2 v=1./vec2(textureSize(uImage,0));
  vec3 c=4.*texture(uImage,uv).rgb;
  c+=texture(uImage,uv+vec2(v.x,v.y)*1.42).rgb;
  c+=texture(uImage,uv-vec2(v.x,v.y)*1.42).rgb;
  c+=texture(uImage,uv+vec2(v.x,-v.y)*1.42).rgb;
  c+=texture(uImage,uv-vec2(v.x,-v.y)*1.42).rgb;
  outColor=vec4(c/8.,1.);
}
