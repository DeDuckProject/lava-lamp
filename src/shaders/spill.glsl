// Radial irradiance map. For each azimuth and radius on the table, sample
// a small disk of light just behind the nearest face of the bottle.
// Integrate extinction through the animated wax on the path to the glass.
void main() {
  float a=uv.x*6.283185307;
  vec2 dir=vec2(sin(a),cos(a));
  float distanceToAxis=uv.y*6.;
  vec3 point=vec3(dir.x*distanceToAxis,-3.20,dir.y*distanceToAxis);
  float sumLight=0.;
  for(int j=-2;j<=2;j++) {
    vec3 lamp=vec3(.066*float(j)*dir.y,-1.21,-.066*float(j)*dir.x);
    vec3 ray=normalize(point-lamp);
    float attenuation=0.;
    for(int i=0;i<11;i++) {
      vec3 p=lamp+ray*(.04+.084*float(i));
      if(p.y< -1.76 || length(p.xz)>.94) break;
      attenuation+=min(1.,wax(p));
    }
    sumLight+=exp(-.315*attenuation);
  }
  outColor=vec4(sumLight*.2,0.,0.,1.);
}
