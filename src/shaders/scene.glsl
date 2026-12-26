uniform sampler2D uSpill;
uniform vec2 uResolution;
uniform float uYaw, uPitch, uFocal, uCenter, uPower;
uniform vec3 uGlow, uHot, uDye, uRoom;
const float PI = 3.14159265;
const float TABLE = -3.20;
const float FAR = 100.;
const float WATER = 2.08;
const float ISO = .456;
float sq(float x) { return x*x; }
float sat(float x) { return clamp(x,0.,1.); }
float gauss(float x, float w) { return exp(-sq(x/w)); }
float band(float x, float a, float b, float w) {
  return smoothstep(a-w,a+w,x)*(1.-smoothstep(b-w,b+w,x));
}
float hash(vec2 p) {
  vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
float noise(vec2 p) {
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
             mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
}
mat2 turn(float a) {
  return mat2(cos(a),-sin(a),sin(a),cos(a));
}
vec3 toWorld(vec3 p) {
  p.xz=turn(uYaw)*p.xz;
  return p;
}
vec3 toLamp(vec3 p) {
  p.xz=turn(-uYaw)*p.xz;
  return p;
}
float fresnel(float c, float f0) {
  return f0+(1.-f0)*pow(1.-sat(c),5.);
}

// Intersections with closed horizontal discs and truncated cones of
// revolution. Only the nearest positive hit survives. Normals face out.
struct Hit { float t; vec3 n; int id; };
void disc(inout Hit hit, vec3 o, vec3 d, float y, float r, int id) {
  float t=(y-o.y)/d.y;
  vec2 v=o.xz+d.xz*t;
  if(t>.0001 && t<hit.t && dot(v,v)<=r*r)
    hit=Hit(t,vec3(0.,-sign(d.y),0.),id);
}
void cone(inout Hit hit, vec3 o, vec3 d, float y, float r, float y1, float r1, int id) {
  float k=(r1-r)/(y1-y), a0=r+k*(o.y-y);
  float a=dot(d.xz,d.xz)-sq(k*d.y);
  float b=dot(o.xz,d.xz)-a0*k*d.y;
  float c=dot(o.xz,o.xz)-sq(a0);
  float delta=b*b-a*c;
  if(delta<0.) return;
  float root=sqrt(delta);
  vec2 v=(vec2(-root,root)-b)/a;
  for(int j=0;j<2;j++) {
    float t=v[j];
    if(t<.0001 || t>=hit.t) continue;
    vec3 p=o+t*d;
    if(p.y>=y && p.y<=y1)
      hit=Hit(t,normalize(vec3(normalize(p.xz).x,-k,normalize(p.xz).y)),id);
  }
}
void bottle(inout Hit hit, vec3 o, vec3 d, float wall) {
  cone(hit,o,d,-1.80,.832-wall,-1.39,.998-wall,1);
  cone(hit,o,d,-1.39,.998-wall,-1.34,1.009-wall,1);
  cone(hit,o,d,-1.34,1.009-wall,-1.29,1.005-wall,1);
  cone(hit,o,d,-1.29,1.005-wall,2.24,.521-wall,1);
}
Hit exterior(vec3 o, vec3 d) {
  Hit hit=Hit(FAR,vec3(0.),0);
  bottle(hit,o,d,0.);
  // Anodized spun metal, crimped rims and recessed elastomer foot.
  cone(hit,o,d,TABLE,.884,-3.157,.889,4);
  cone(hit,o,d,-3.157,.914,-3.146,.943,3);
  cone(hit,o,d,-3.146,.943,-3.12,.949,2);
  cone(hit,o,d,-3.12,.949,-3.09,.942,2);
  cone(hit,o,d,-3.09,.942,-2.57,.618,2);
  cone(hit,o,d,-2.57,.618,-2.525,.602,2);
  cone(hit,o,d,-2.525,.602,-2.494,.602,3);
  cone(hit,o,d,-2.494,.602,-2.445,.611,2);
  cone(hit,o,d,-2.445,.611,-1.86,.852,2);
  cone(hit,o,d,-1.86,.852,-1.810,.858,2);
  cone(hit,o,d,-1.810,.858,-1.793,.850,3);
  disc(hit,o,d,-1.793,.850,3);
  cone(hit,o,d,2.21,.541,2.222,.550,3);
  cone(hit,o,d,2.222,.550,2.244,.552,2);
  cone(hit,o,d,2.244,.552,2.732,.484,2);
  cone(hit,o,d,2.732,.484,2.759,.474,2);
  cone(hit,o,d,2.759,.474,2.77,.450,3);
  disc(hit,o,d,2.77,.450,2);
  disc(hit,o,d,2.21,.541,4);
  return hit;
}

// Large diffusers, flags, a narrow strip light and a ceiling bounce.
vec3 studio(vec3 dir, vec3 p, float blur) {
  vec3 v=toWorld(dir);
  float a=atan(v.x,v.z);
  float h=v.y+.085*p.y;
  float l=.69*band(a,-1.79,-1.49,.022+blur)*band(h,-.54,.44,.035+blur);
  l*=.52+.48*gauss(p.y-.44,1.6);
  l+=2.4*band(a,-1.94,-1.888,.018+blur)*band(h,-.76,.57,.06+blur);
  l+=.109*band(a,-1.43,-.74,.14+blur)*band(h,-.16,.47,.045+blur);
  float rim=band(a,2.08,2.20,.024+blur)*band(h,-.59,.48,.03+blur);
  rim+=.21*band(a,1.17,1.65,.105+blur)*band(h,-.5,.16,.10+blur);
  return vec3(.032,.028,.047)+l*vec3(2.6,2.40,2.56)+rim*vec3(3.,2.35,2.25)
         +vec3(.34,.30,.4)*smoothstep(.42,1.,v.y);
}

vec3 metal(vec3 p, vec3 d, vec3 n, int id) {
  float r=length(p.xz);
  float a=atan(p.x,p.z)+uYaw;
  float y=p.y;
  float grooves=noise(vec2(y*385.,a*4.))-.5;
  float grain=hash(floor(gl_FragCoord.xy))-.5;
  float brush=grooves*.12+grain*.087;
  brush+=.058*(noise(vec2(y*91.,a*2.))-.5);
  vec3 R=reflect(d,n);
  float side=atan(R.x,R.z)+uYaw;
  side=atan(sin(side),cos(side));
  // Azimuthal light distribution on brushed aluminum. Vertical normals
  // change rapidly at the rolled edges and sample the ceiling and table.
  float x=side+.032*grooves;
  float key=.019+.41*gauss(x+1.32,.70)+1.26*gauss(x+1.26,.26);
  key+=.21*band(x,-1.25,-.63,.14);
  key+=.48*gauss(x+2.57,.16)+.065*gauss(x+.07,.73);
  key+=.20*gauss(x-1.69,.54)+1.1*gauss(x-2.34,.165);
  key*=1.-.72*gauss(x-.88,.45);
  key*=1.-.57*gauss(x+2.05,.23);
  vec3 col=vec3(.85,.85,.91)*key;
  col*=.41+.35*R.y+.19*sq(R.y);
  col+=.034*studio(R,p,.24);
  col+=uRoom*(.095+.52*sq(abs(toWorld(n).x)));
  col+=uGlow*.016*max(0.,-R.y);
  if(y<0.) {
    float dy=abs(y+2.51);
    col*=.45+.55*smoothstep(.0,.61,dy);
    col+=uGlow*(.17*exp(-12.*abs(y+1.79))+.034*gauss(y+2.20,.32));
    col+=uGlow*.02*gauss(y+3.07,.18);
    col*=.55+.45*smoothstep(-3.20,-3.04,y);
  } else {
    col*=.76+.24*smoothstep(2.22,2.77,y);
    col+=uGlow*(.064*exp(-24.*abs(y-2.21)));
  }
  if(abs(n.y)>.98) {
    float angular=.55+.45*cos(2.*a+1.2);
    col=studio(R,p,.3)*.18+vec3(.28,.27,.26)*(.21+.95*angular);
    col*=1.+.105*(noise(vec2(r*280.,0.))-.5);
  }
  if(id==3) col=col*.52+.42*studio(R,p,.05);
  if(id==4) col=vec3(.006)+.016*col;
  col*=1.-.84*gauss(y+2.512,.010);
  col*=1.-.66*gauss(y+3.138,.006);
  col*=1.-.49*gauss(y-2.24,.005);
  col+=vec3(.25)*gauss(y+2.498,.005);
  col+=vec3(.32)*gauss(y+1.806,.004);
  col+=vec3(.17)*gauss(y-2.23,.006);
  col+=uHot*.35*gauss(y+1.85,.055)*gauss(x+1.45,.47);
  col*=1.+brush;
  return col;
}

vec3 surfaceNormal(vec3 p) {
  const vec2 e=vec2(.042,0.);
  return normalize(vec3(
    wax(p-e.xyy)-wax(p+e.xyy),
    wax(p-e.yxy)-wax(p+e.yxy),
    wax(p-e.yyx)-wax(p+e.yyx)));
}
// Trace the refracted ray through the reconstructed isosurface. Refine the
// entry point, then integrate density along the path to the light and eye.
float traceWax(vec3 o, vec3 d, float maxT) {
  float t=0.;
  for(int i=0;i<60;i++) {
    if(t>maxT) break;
    if(wax(o+d*t)>ISO) {
      float lo=max(t-.039,0.),hi=t;
      for(int j=0;j<6;j++) {
        float mid=(lo+hi)*.5;
        if(wax(o+mid*d)>ISO) hi=mid; else lo=mid;
      }
      return hi;
    }
    t+=.039;
  }
  return FAR;
}
vec3 waxLight(vec3 p, vec3 d, float entry) {
  vec3 n=surfaceNormal(p);
  vec3 l=normalize(vec3(.02,-1.98,-.12)-p);
  float heat=field(p).g/max(.2,wax(p));
  float bottom=sat((2.08-p.y)/3.88);
  float thickness=0.,shadow=0., occlusion=0.;
  for(int i=1;i<=9;i++){
    float t=float(i)*.094;
    thickness+=sat(wax(p+d*t));
    shadow+=sat(wax(p+l*t));
    // Extinction through drops lower in the column. Sample a second
    // path toward the far side of the area source for a soft penumbra.
    vec3 towardLight=mix(p,vec3(-.21,-1.81,-.32),float(i)/10.);
    occlusion+=sat(wax(towardLight))*smoothstep(.22,.82,length(towardLight-p));
  }
  float light=.5+.5*dot(l,n);
  float edge=pow(1.-sat(dot(n,-d)),2.);
  float trans=exp(-.36*thickness);
  float scattering=exp(-.32*shadow);
  float illumination=exp(-.15*occlusion);
  float core=sat(.26*heat+.49*bottom+.32*scattering+.23*light+.24*trans-.19);
  float back=pow(sat(dot(n,normalize(vec3(-.48,.18,-.88)))),3.);
  vec3 color=mix(uGlow*1.12,uHot*1.62,pow(core,3.72));
  color*=(.16+.44*sq(bottom)+1.26*scattering+.93*light)*(.59+.50*illumination);
  color+=uHot*(.014+.56*pow(bottom,6.)+.184*trans+.071*edge+.47*back);
  color*=.57+.49*sat(dot(n,-d))+.31*light;
  color+=uGlow*.32*trans;
  color+=uHot*(.22*scattering*illumination+.12*edge)*sq(light);
  color+=studio(reflect(d,n),p,.25)*(.019+.06*edge);
  color+=vec3(.21,.16,.13)*pow(sat(dot(toWorld(reflect(d,n)),normalize(vec3(-.72,.56,.27)))),18.);
  color+=uHot*.07*pow(sat(dot(toWorld(reflect(d,n)),normalize(vec3(.56,.53,.34)))),13.);
  color*=exp(-entry*vec3(.36,.67,.70))*(.72+.28*uPower);
  return color;
}

vec3 backdrop(vec3 p) {
  float x=p.x, y=p.y;
  vec3 room=vec3(.003,.0025,.007)+uRoom*.022;
  room+=uRoom*(.21*gauss(x,3.6)*gauss(y+.48,3.65));
  room+=uGlow*(.036*gauss(x,2.45)*gauss(y+.98,2.2));
  room+=uGlow*(.044*gauss(x,1.62)*gauss(y+2.6,.9));
  return room;
}
vec3 floorLight(vec3 p) {
  // Ground illumination from an extended cylindrical source. The foot
  // blocks the near field, with a soft reflected streak toward the camera.
  float r=length(p.xz);
  float x=p.x,z=p.z;
  vec3 radial=toLamp(p);
  vec2 lookup=vec2(atan(radial.x,radial.z)/(2.*PI),r/6.);
  float transmission=texture(uSpill,lookup).x;
  float stone=noise(p.xz*23.)*.55+noise(p.xz*76.)*.45;
  float rough=(stone-.5)*.26+(hash(gl_FragCoord.xy)-.5)*.115;
  vec3 base=vec3(.006,.005,.009)+uRoom*.068;
  float pool=.112*gauss(r,2.93)+.017*gauss(r,5.);
  float shade=smoothstep(.82,2.12,r);
  float caustic=.103*gauss(r-1.55,.24)+.049*gauss(r-2.05,.65);
  caustic*=.59+1.32*transmission;
  pool*=.72+.51*transmission;
  float refl=gauss(x,.56+.17*abs(z))*(1.-smoothstep(2.6,8.,z))*smoothstep(.6,2.1,z);
  vec3 c=base + uGlow*((pool+caustic)*shade+.076*refl);
  c+=uHot*(.014*refl+.52*transmission*shade*caustic);
  c+=uGlow*.023*gauss(r-1.94,.057)*transmission;
  c*=.84+.16*uPower;
  c*=1.-.75*gauss(x,.90+.25*abs(z))*gauss(z,2.1);
  c*=.12+.88*smoothstep(.875,1.19,r);
  c+=vec3(.054,.048,.049)*gauss(x+.52,.13+.085*abs(z))*gauss(z-1.15,.59);
  c+=uRoom*.09*gauss(x-.65,.21)*gauss(z-1.,.55);
  return c*(1.+rough)*(.045+.955*smoothstep(.89,1.18,r));
}

// Small gas bubbles on the inner wall. Projected in cylindrical coordinates
// so they remain attached to the glass when the viewer moves.
vec3 bubbles(vec3 p) {
  vec2 q=vec2(atan(p.x,p.z)*.79,p.y)*11.;
  vec2 cell=floor(q);
  float seed=hash(cell);
  if(seed<.79) return vec3(0.);
  vec2 xy=fract(q)-.5+.51*(vec2(hash(cell+.7),hash(cell-.62))-.5);
  float size=.032+.137*pow(hash(cell+.28),4.);
  float r=length(xy)/size;
  return (vec3(.29,.22,.17)*gauss(r-1.,.28)+uHot*.55*gauss(length(xy/size+vec2(.2,.6)),.42))*.56;
}

vec3 glass(vec3 p, vec3 d, vec3 n) {
  n.y=mix(-.405,.137,smoothstep(-1.41,-1.275,p.y))*length(n.xz);
  n=normalize(n);
  float facing=sat(-dot(d,n));
  // Very slight ripples in the glass bend specular reflections.
  vec2 coords=vec2(atan(p.x,p.z),p.y);
  vec2 ripple=vec2(noise(coords*vec2(27.,3.)), noise(coords*vec2(3.,12.)))-.5;
  vec3 polished=normalize(n+.015*vec3(ripple,0.));
  vec3 refl=studio(reflect(d,polished),p,.0);
  float F=fresnel(facing,.041);
  vec3 wallRay=refract(d,n,1./1.51);
  Hit front=Hit(FAR,vec3(0.),0);
  bottle(front,p,wallRay,.036);
  if(front.t>.20) return refl*F+uGlow*.16;
  vec3 q=p+front.t*wallRay;
  front.n.y=mix(-.405,.137,smoothstep(-1.41,-1.275,q.y))*length(front.n.xz);
  front.n=normalize(front.n);
  // A gently curved meniscus, with a short air gap under the cap.
  float level=WATER+.029*smoothstep(.43,.51,length(q.xz));
  bool filled=q.y<level;
  float index=filled?1.343:1.;
  vec3 ray=refract(wallRay,front.n,1.51/index);
  // When looking down through the gap the ray can cross the free
  // surface before the far wall. Trace it into the liquid here.
  float airDistance=(WATER-q.y)/ray.y;
  bool throughTop=!filled && airDistance>0. && airDistance<1.2
    && length(q.xz+ray.xz*airDistance)<.507;
  if(throughTop) {
    q+=airDistance*ray;
    ray=refract(ray,vec3(0.,1.,0.),1./1.343);
    index=1.343;
    filled=true;
  }
  Hit rear=Hit(FAR,vec3(0.),0);
  bottle(rear,q,ray,.036);
  disc(rear,q,ray,-1.78,.815,2);
  disc(rear,q,ray,2.21,.50,3);
  if(filled && ray.y>0.) disc(rear,q,ray,WATER,.51,5);
  float height=sat((WATER-q.y)/3.88);
  float edge=1.-facing;
  float len=min(2.3,rear.t);
  vec3 b=q+ray*len;
  vec3 normal=rear.id==1 ? -rear.n : rear.n;
  vec3 outRay=refract(ray,normal,index/1.51);
  vec3 transmitted=refract(outRay,normal,1.51);
  float tir=1.-step(.01,dot(transmitted,transmitted));
  vec3 back=backdrop(toWorld(b+3.*transmitted));
  back+=studio(-reflect(ray,-rear.n),b,.09)*.035;
  vec3 color;
  if(filled) {
    float hit=traceWax(q,ray,len);
    vec3 fluid=uDye*(.064+.20*height+.39*sq(height));
    fluid+=uGlow*(.002+.022*sq(height)+.37*pow(height,10.));
    fluid+=uHot*1.56*pow(height,41.);
    fluid+=uGlow*(.039*edge+.064*tir)*(.7+height);
    if(hit<FAR) {
      color=waxLight(q+ray*hit,ray,hit);
      color+=fluid*(.088+.36*hit)+uHot*(.43*pow(height,9.));
    } else {
      color=fluid+back*exp(-len*1.1);
      if(rear.id==2) color+=uHot*2.6;
      if(tir>.5) {
        vec3 bounce=reflect(ray,-rear.n);
        float t=traceWax(b,bounce,1.45);
        if(t<FAR) color+=uGlow*.41+uHot*.14*height;
      }
    }
    color+=bubbles(q);
    if(throughTop) color=mix(color,uDye*.3,.35);
    else color*=1.-.82*gauss(level-q.y,.026);
    color+=uHot*.9*gauss(q.y+1.765,.014);
  } else {
    color=back*.4+uDye*.34;
    color+=uGlow*.24*gauss(q.y-level,.047);
    color+=vec3(.20,.14,.17)*gauss(q.y-level-.007,.006);
    color*=1.-.79*smoothstep(2.115,2.218,q.y);
  }
  // Fresnel reflection and absorption through the thick edge of the wall.
  color*=1.-.92*smoothstep(.256,.759,edge);
  color*=1.-.72*gauss(edge-.625,.10);
  color+=vec3(.095,.072,.063)*gauss(edge-.67,.049);
  color+=uGlow*.15*gauss(edge-.78,.075);
  color+=vec3(.36,.22,.15)*gauss(edge-.45,.016)*gauss(q.y-1.73,.6);
  color+=uHot*.46*gauss(edge-.592,.014)*gauss(q.y+.8,.42);
  color=mix(color,refl,F);
  color+=studio(reflect(wallRay,front.n),q,.036)*(.007+.055*edge);
  color+=uRoom*.46*pow(edge,3.);
  color+=uHot*.07*gauss(q.y+1.325,.031)*(.25+edge);
  return color;
}

void main() {
  vec2 coord=(gl_FragCoord.xy-.5*uResolution)/uResolution.y;
  coord.y-=uCenter;

  vec3 forward=vec3(0.,-sin(uPitch),-cos(uPitch));
  vec3 up=vec3(0.,cos(uPitch),-sin(uPitch));
  vec3 o=vec3(0.,-.19,0.)-forward*12.5;
  vec3 d=normalize(forward*uFocal+vec3(coord.x,0.,0.)+up*coord.y);
  float t0=-o.z/d.z;
  vec3 plane=o+d*t0;
  vec3 color=backdrop(plane);
  float ground=(TABLE-o.y)/d.y;
  if(ground>0.) {
    vec3 p=o+ground*d;
    color=mix(color,floorLight(p),smoothstep(-4.8,1.1,p.z));
  }
  if(abs(plane.x)<1.20 && abs(plane.y)<4.6) {
    o.xz=turn(-uYaw)*o.xz;
    d.xz=turn(-uYaw)*d.xz;
    Hit hit=exterior(o,d);
    if(hit.id>0) {
      vec3 p=o+d*hit.t;
      color=hit.id==1 ? glass(p,d,hit.n) : metal(p,d,hit.n,hit.id);
    }
  }
  color*=1.-.58*smoothstep(.22,1.05,length(coord*vec2(.86,1.)));
  outColor=vec4(color,1.);
}
