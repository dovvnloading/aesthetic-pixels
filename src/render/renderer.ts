import * as THREE from 'three';
import type { SurfState } from '../sim/surf.ts';
import { createOcean } from './ocean.ts';
import { createCoast } from './coast.ts';
import { SurferVisual } from './surfer.ts';
import { ART_DIRECTION, PALETTES, STUDIES, type LightMode, type StudyMode, type ArtPalette } from './art-direction.ts';

interface RenderOptions { intro?: boolean; reducedMotion?: boolean }

/** A real 3D scene rendered on a stable, nearest-scaled pixel grid. */
export class CoastalRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.OrthographicCamera;
  readonly scene = new THREE.Scene();
  private ocean: ReturnType<typeof createOcean>;
  private coast: ReturnType<typeof createCoast>;
  private surfer = new SurferVisual();
  private sun: THREE.DirectionalLight;
  private fill: THREE.HemisphereLight;
  private target = new THREE.Vector3(-22, 0, 12);
  private desired = new THREE.Vector3();
  private cameraOffset = new THREE.Vector3();
  private birds: THREE.Group[] = [];
  private light: LightMode = 'day';
  private study: StudyMode = 'a';
  private angle: number = ART_DIRECTION.cameraAngleDegrees;
  private viewAngle: number = ART_DIRECTION.cameraAngleDegrees;
  private viewAzimuth = 0.31;
  private viewHeight: number = ART_DIRECTION.worldHeight;
  private zoom = 1;
  private width = 1;
  private height = 1;
  private frame = 0;
  private previousSimulationTime = Number.NaN;
  private disposed = false;
  private hasRendered = false;
  private resizeHandler = () => this.resize();

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: false, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Only the coast casts shadow-map shadows. Cache that static map; the rider
    // has a separate surface-aligned contact shadow that follows every frame.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.scene.background = new THREE.Color(PALETTES.day.deep);
    this.camera = new THREE.OrthographicCamera(-50,50,31,-31,0.5,350);
    this.ocean = createOcean(PALETTES.day);this.scene.add(this.ocean);
    this.coast = createCoast(PALETTES.day);this.scene.add(this.coast.group);
    this.sun = new THREE.DirectionalLight(PALETTES.day.sun,PALETTES.day.light);
    this.sun.position.set(-35,65,45);this.sun.target.position.set(-28,0,-14);this.scene.add(this.sun.target);
    this.sun.castShadow=true;this.sun.shadow.mapSize.set(1536,1536);
    this.sun.shadow.camera.left=-76;this.sun.shadow.camera.right=76;this.sun.shadow.camera.top=100;this.sun.shadow.camera.bottom=-85;
    this.sun.shadow.camera.near=1;this.sun.shadow.camera.far=210;this.sun.shadow.bias=-0.0003;this.sun.shadow.normalBias=0.22;
    this.scene.add(this.sun);
    this.fill = new THREE.HemisphereLight(PALETTES.day.ambient,'#506f63',2.0);this.scene.add(this.fill);
    this.scene.add(this.surfer.group,this.surfer.shadow,this.surfer.spray);
    this.makeBirds();
    this.resize();window.addEventListener('resize',this.resizeHandler);
  }

  private makeBirds() {
    const material=new THREE.MeshBasicMaterial({color:'#eee9ca',side:THREE.DoubleSide});
    for(let i=0;i<4;i++) {
      const bird=new THREE.Group();
      for(const side of [-1,1]) {
        const geometry=new THREE.BufferGeometry();
        geometry.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0,side*0.85,0.06,0.1,side*0.20,0,0.23],3));geometry.computeVertexNormals();
        const wing=new THREE.Mesh(geometry,material);bird.add(wing);
      }
      this.birds.push(bird);this.scene.add(bird);
    }
  }

  resize() {
    if(this.disposed)return;
    const rect=this.canvas.getBoundingClientRect();
    this.width=Math.max(1,Math.round(rect.width||window.innerWidth));
    this.height=Math.max(1,Math.round(rect.height||window.innerHeight));
    const scale=this.width>=680?ART_DIRECTION.desktopPixelScale:ART_DIRECTION.portraitPixelScale;
    this.renderer.setSize(Math.ceil(this.width/scale),Math.ceil(this.height/scale),false);
    this.updateProjection();
  }

  private updateProjection() {
    const aspect=this.width/this.height;
    const height=this.viewHeight/this.zoom;
    this.camera.left=-height*aspect/2;this.camera.right=height*aspect/2;
    this.camera.top=height/2;this.camera.bottom=-height/2;
    this.camera.updateProjectionMatrix();
  }

  setLight(mode: LightMode) { this.light=mode;this.applyPalette(); }
  setStudy(mode: StudyMode) { this.study=mode;this.applyPalette(); }
  setZoom(value: number) { this.zoom=Math.max(0.65,Math.min(1.65,value));this.updateProjection(); }
  setCameraAngle(degrees: number) { this.angle=Math.max(45,Math.min(78,degrees)); }

  private applyPalette() {
    const palette:ArtPalette={...PALETTES[this.light],...(this.light==='day'?STUDIES[this.study]:{})};
    const uniforms=this.ocean.material.uniforms;
    for(const [key,value] of Object.entries({uDeep:palette.deep,uWater:palette.water,uShallow:palette.shallow,uFoam:palette.foam,uSand:palette.sand})) (uniforms[key].value as THREE.Color).set(value);
    uniforms.uNight.value=this.light==='moon'?1:0;
    this.sun.color.set(palette.sun);this.sun.intensity=palette.light;
    this.fill.color.set(palette.ambient);this.fill.intensity=this.light==='moon'?1.3:2.0;
    this.coast.setPalette(palette);this.scene.background=new THREE.Color(palette.deep);
    this.renderer.toneMappingExposure=this.light==='moon'?0.84:1.08;
  }

  render(state: SurfState, dt: number, options: RenderOptions = {}) {
    if(this.disposed)return;
    const delta=Math.min(Math.max(dt,0),0.1);
    const portrait=this.width/this.height<0.8;
    const portraitIntro=portrait&&options.intro;
    const smoothing=options.reducedMotion?1:1-Math.exp(-delta*2.1);
    // The narrow welcome frame looks more along the cove. This fits a real
    // sliver of beach above the surfer instead of cropping to open water.
    const desiredHeight=portraitIntro?90:portrait?59:ART_DIRECTION.worldHeight;
    const desiredAngle=portraitIntro?35:this.angle;
    const desiredAzimuth=portraitIntro?0.82:0.31;
    if(!this.hasRendered){this.viewHeight=desiredHeight;this.viewAngle=desiredAngle;this.viewAzimuth=desiredAzimuth;}
    else {
      this.viewHeight+=(desiredHeight-this.viewHeight)*smoothing;
      this.viewAngle+=(desiredAngle-this.viewAngle)*smoothing;
      this.viewAzimuth+=(desiredAzimuth-this.viewAzimuth)*smoothing;
    }
    this.updateProjection();
    this.ocean.material.uniforms.uTime.value=state.time;
    this.ocean.material.uniforms.uDirection.value=state.breakDirection;
    const simulationDelta=Number.isFinite(this.previousSimulationTime)?Math.min(0.1,Math.max(0,state.time-this.previousSimulationTime)):0;
    this.surfer.update(state,simulationDelta);
    this.previousSimulationTime=state.time;
    const lookAhead=options.reducedMotion?0:Math.min(5,Math.hypot(state.vx,state.vz)*0.4);
    if(options.intro) {
      // Authored attract composition: the coast stays in the upper-left while
      // the actual rider crosses the break. Never chase it out to empty sea.
      this.desired.set(portrait?25:-12,0,portrait?51:33);
    } else {
      this.desired.set(state.x+(portrait?-1.5:-5)+Math.sin(state.yaw)*lookAhead,0,state.z+2+Math.cos(state.yaw)*lookAhead);
    }
    if(!this.hasRendered){this.target.copy(this.desired);this.hasRendered=true;}else this.target.lerp(this.desired,smoothing);
    const elevation=this.viewAngle*Math.PI/180, distance=94, azimuth=this.viewAzimuth;
    this.cameraOffset.set(Math.sin(azimuth)*Math.cos(elevation)*distance,Math.sin(elevation)*distance,Math.cos(azimuth)*Math.cos(elevation)*distance);
    // A stationary world grid avoids subpixel camera creep on paused photographs.
    this.camera.position.copy(this.target).add(this.cameraOffset);this.camera.lookAt(this.target);
    // Keep a bounded mesh around the camera. Multiples of the 1.25 m cell size
    // preserve exactly the same world-space vertices as the patch moves.
    this.ocean.position.x=Math.round(this.target.x/5)*5;
    this.ocean.position.z=Math.round(this.target.z/5)*5;
    for(let i=0;i<this.birds.length;i++) {
      const t=state.time*0.085+i*1.7;
      const bird=this.birds[i];bird.position.set(-10+Math.sin(t)*26,11+i*0.6,-27+Math.cos(t)*19);bird.rotation.y=-t;
      bird.children[0].rotation.z=Math.sin(state.time*2.7+i)*0.16;bird.children[1].rotation.z=-Math.sin(state.time*2.7+i)*0.16;
    }
    this.renderer.render(this.scene,this.camera);this.frame++;
  }

  capture(): string {
    const photograph=document.createElement('canvas');
    const scale=Math.max(1,Math.round(this.width/this.canvas.width));
    photograph.width=this.canvas.width*scale;photograph.height=this.canvas.height*scale;
    const context=photograph.getContext('2d');
    if(!context)throw new Error('Photograph export is unavailable.');
    context.imageSmoothingEnabled=false;
    context.drawImage(this.canvas,0,0,photograph.width,photograph.height);
    return photograph.toDataURL('image/png');
  }

  getStats() {
    const info=this.renderer.info;
    return {frames:this.frame,drawCalls:info.render.calls,triangles:info.render.triangles,geometries:info.memory.geometries,textures:info.memory.textures,width:this.canvas.width,height:this.canvas.height,pixelScale:this.width/this.canvas.width,cameraAngle:this.viewAngle,zoom:this.zoom,light:this.light,study:this.study};
  }

  dispose() {
    if(this.disposed)return;this.disposed=true;window.removeEventListener('resize',this.resizeHandler);
    const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>();
    this.scene.traverse(o=>{if(o instanceof THREE.Mesh){geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);}});
    geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());this.sun.shadow.map?.dispose();this.renderer.dispose();
  }
}
