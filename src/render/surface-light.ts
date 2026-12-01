// All material coordinates are in metres. The ripple texture stores the two
// signed slopes of the GPT-painted height field in RG and its elevation in B.
export const surfaceLightGLSL = /* glsl */ `
uniform sampler2D windRipples,crossSea,reefBed,waveGlass;
uniform sampler2D riderReflection;
uniform mat4 reflectionProjection;
uniform vec4 reflectionPlane;
uniform vec3 deepColor,glassColor,waterLight,glintColor;
uniform vec4 skyFrame;

vec3 windField(vec2 p,float t,float range,float waveHeight){
  // Wind waves travel over an oscillating patch of water. Cross-swell and
  // finer capillaries run in different directions and at different speeds.
  vec2 swell=sin(vec2(dot(p,vec2(.65,.32))-t*.76,dot(p,vec2(-.34,.74))-t*.95));
  float gust=.5+.5*sin(dot(p,vec2(.29,-.15))+.94*swell.y-t*.31);
  vec2 flow=p+vec2(.93*swell.y+.24*waveHeight,.79*swell.x)+.22*sin(p.yx*1.26+.41*t);
  const mat2 wind=mat2(.72,-.694,.694,.72),crosswind=mat2(.85,.527,-.527,.85);
  vec3 longWave=texture2D(crossSea,(wind*flow)*vec2(.107,.091)+vec2(.018,-.044)*t).rgb;
  vec3 shortWave=texture2D(crossSea,(crosswind*flow)*vec2(.215,.187)+vec2(-.034,-.057)*t+.37).rgb;
  float fine=1.-smoothstep(13.,53.,range);
  vec2 slope=transpose(wind)*(longWave.rg*2.-1.)*(.19+.16*gust)
      +(.085+.074*(1.-gust))*fine*(transpose(crosswind)*(shortWave.rg*2.-1.));
  vec2 packet=sin(vec2(dot(p,vec2(.86,-1.23))-.62*t,dot(p,vec2(1.49,.82))-.95*t));
  vec2 phase=vec2(dot(p,vec2(1.97,1.65))-2.04*t+1.3*packet.x+.83*swell.x,
                  dot(p,vec2(-2.66,3.36))-2.87*t+1.6*packet.y+.74*swell.y);
  // Integrate unresolved crests over the pixel footprint at grazing angles.
  vec2 footprint=fwidth(phase);
  vec2 chop=cos(phase)*exp(-.16*footprint*footprint);
  slope+=(vec2(.115,.095)*chop.x+vec2(-.091,.111)*chop.y)*(.52+.63*gust);
  return vec3(slope,longWave.b);
}

vec3 reflectSky(vec3 ray){
  vec3 cameraRay=mat3(viewMatrix)*ray;
  vec2 uv=skyFrame.zw+skyFrame.xy*cameraRay.xy/max(.32,-cameraRay.z);
  // The radiance above the painted horizon includes the bright cloud bank
  // and the wooded headland. Rough water integrates them over a wide cone.
  float x=1.-abs(mod(uv.x,2.)-1.);
  vec2 lookup=vec2(x,clamp(uv.y,.014,.44));
  vec3 a=textureLod(coastA,lookup,5.6).rgb;
  vec3 b=textureLod(coastB,lookup,5.6).rgb;
  return mix(a,b,lightMix);
}

vec3 localReflection(vec3 environment,vec3 position,vec2 board,vec2 wind){
  float radius=length(position.xz-board);
  if(radius>6.5)return environment;
  float separation=abs(dot(reflectionPlane,vec4(position,1.)));
  vec3 samplePoint=position;
  samplePoint.xz+=wind*min(radius*.48,1.15);
  vec4 clip=reflectionProjection*vec4(samplePoint,1.);
  vec2 uv=clip.xy/clip.w*.5+.5;
  if(clip.w<=0.||any(lessThan(uv,vec2(.01)))||any(greaterThan(uv,vec2(.99))))return environment;
  vec4 actor=textureLod(riderReflection,uv,.45+.27*radius);
  vec3 pigment=sqrt(clamp(actor.rgb/max(.002,actor.a),0.,1.));
  float coverage=actor.a*(1.-smoothstep(.065,.46,separation))*(1.-smoothstep(4.2,6.5,radius));
  return mix(environment,pigment,coverage*.90);
}

vec3 waterRadiance(vec3 position,vec2 p,vec2 gradient,float energy,float range,float t,vec2 board,float sunlit){
  float height=position.y;
  vec3 wind=windField(p,t,range,height);
  float unresolved=smoothstep(.09,.75,max(length(dFdx(p)),length(dFdy(p))));
  wind.xy*=1.-.40*unresolved;
  vec3 n=normalize(vec3(-gradient.x-wind.x,1.,-gradient.y-wind.y));
  vec3 view=normalize(cameraPosition-position);
  vec3 reflected=reflect(-view,n);
  vec3 swellNormal=normalize(vec3(-gradient.x,1.,-gradient.y));
  float nv=clamp(dot(mix(n,swellNormal,.32),view),0.,1.);
  float fresnel=.025+.79*pow(1.-nv,4.7);
  float crest=smoothstep(.24,2.74,height)*energy;
  float facing=dot(n,waterLight);
  float through=.5+.5*dot(-view,waterLight);
  vec2 lensUV=p*vec2(.059,.083)+vec2(-.011,.026)*t+.094*sin(.31*p.yx-t*.22);
  vec3 veins=texture2D(waveGlass,lensUV).rgb;
  float pigment=clamp(.08+.21*facing+.16*wind.b+.32*veins.g+crest*(.42+.31*through),.04,.99);
  vec3 body=mix(deepColor,glassColor,pigment);
  // The reef stays fixed beneath the run. Snell refraction through the
  // sloping surface shifts the bottom and lengthens its optical path.
  vec3 underwater=refract(-view,n,1./1.333);
  float depth=3.5+height+.65*sin(dot(p,vec2(.12,.07)));
  float path=depth/max(.46,-underwater.y);
  vec2 bottom=p+underwater.xz*path;
  vec3 bed=texture2D(reefBed,bottom*.064).rgb;
  float visibility=exp(-path*.115)*(1.-fresnel);
  vec3 bottomLight=(.32+1.60*bed)*glassColor;
  vec3 sunRay=refract(-waterLight,vec3(0.,1.,0.),1./1.333);
  vec2 entry=bottom-sunRay.xz*(depth/-sunRay.y);
  float focus=texture2D(windRipples,entry*vec2(.25,.13)+vec2(.028,-.068)*t+.14*bed.rg).b;
  bottomLight+=vec3(.43,.34,.14)*smoothstep(.29,.70,focus)*smoothstep(.34,.74,glassColor.g)*sunlit;
  body=mix(body,bottomLight,visibility*.54);
  // Refracted sunlight concentrates into moving bands in the backlit face.
  // The deeper troughs absorb red first and retain their cooler reef colour.
  float scatter=(.45+.55*through)*smoothstep(.08,.76,glassColor.g);
  body+=glassColor*(.10*through*crest+.24*scatter*veins.g*veins.g);
  body+=glintColor/(vec3(1.)+glintColor)*(.20*veins.r*veins.r*scatter*sunlit);
  vec3 skyLight=reflectSky(reflected);
  vec3 environment=localReflection(mix(skyLight,glassColor,.44*unresolved),position,board,wind.xy);
  // A ray below the local swell horizon sees another green face. The
  // square / square-root pair blends the display-referred art in light.
  float sky=smoothstep(-.28,.19,reflected.y);
  vec3 reflectedColor=mix(body*.90,mix(environment,glassColor,.11),sky);
  vec3 color=sqrt(mix(body*body,reflectedColor*reflectedColor,.065+.895*fresnel));

  // A facet reflects the sun or moon when its slope matches the half-vector.
  // Unresolved facets integrate into a wider, dimmer lobe toward the horizon.
  vec3 halfVector=normalize(view+waterLight);
  vec2 miss=n.xz/n.y-halfVector.xz/max(.025,halfVector.y);
  float spread=mix(.027,.008,smoothstep(.02,.27,waterLight.y))+.025*unresolved;
  float m=dot(miss*miss,vec2(1.10,.78));
  float facet=spread/(spread+m),lobe=spread*7./(spread*7.+m);
  float glitter=facet*facet*(.032/spread)+.21*lobe*lobe;
  // A crest can hide the disk while its atmospheric glow still lights the
  // exposed facets. The glow follows the same azimuth as the visible source.
  vec2 bearing=normalize(reflected.xz)-normalize(waterLight.xz);
  float halo=exp(-11.*dot(bearing,bearing)-3.*abs(reflected.y-waterLight.y));
  vec3 radiance=glintColor*(glitter*sunlit*(.62+.38*through)+.065*halo*sky);
  return color+(1.-color)*(1.-exp(-radiance));
}
`;
