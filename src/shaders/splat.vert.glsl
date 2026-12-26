#version 300 es
// A 64 x 128 x 64 volume packed in a 2D atlas. Each instance deposits
// one slice of the Gaussian around every parcel of wax.
layout(location=0) in vec4 aParticle;
out vec3 vData;
void main() {
  vec3 voxel = (aParticle.xyz + vec3(1.12, 2.06, 1.12)) / .035;
  float slice = floor(voxel.y) + float(gl_InstanceID-10);
  vec2 tile = vec2(mod(slice,8.), floor(slice/8.));
  vec2 uv = (tile*64. + voxel.xz)/vec2(512.,1024.);
  gl_Position = vec4(uv*2.-1.,0.,1.);
  gl_PointSize = 21.;
  vData = vec3(slice+.5-voxel.y,aParticle.w, slice);
}
