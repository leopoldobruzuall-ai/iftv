// Liquid Glass. One WebGL canvas behind the page paints the wallpaper and then, over it, every element
// with the class "lg" as a lens: the rim bends the wallpaper, the middle frosts it and light runs around
// the edge. Elements with the class "lgt" get their text cast in the same glass (the Standby clock).
//
// It replaces CSS backdrop-filter, which ran at 13 fps on the CE65SG. Nothing is drawn while nothing
// moves, so a resting screen costs the display no work at all.
import { pixelRatio } from './scroll.ts';

export type Rgb = [number, number, number]; // 0..1
export type Look = { url: string } | { base: Rgb; glows: [Rgb, Rgb, Rgb] };
export type GlassStyle = 'clear' | 'regular' | 'tinted';
export type StageOptions = {
  dim: number; // 0..0.8, the user's own dimming
  recede: number; // 0 = sharp wallpaper, 1 = far out of focus (behind Settings, or scrolled into the apps)
  modal: boolean; // a sheet or menu is up: glass that belongs to the page behind it melts away
  motion: boolean; // let the wallpaper drift slowly
  tall: boolean; // Standby: the Aurora reaches down behind the clock
  style: GlassStyle;
  contrast: boolean; // nearly solid glass, for readability
};

/** bend = how far the rim pulls the picture (css px), frost = blur, gain = brightness, veil = white haze */
type Material = { bend: number; bezel: number; frost: number; gain: number; veil: number; rim: number };
const MATERIALS: Record<'regular' | 'clear' | 'panel' | 'card', Material> = {
  regular: { bend: 34, bezel: 20, frost: 0.82, gain: 0.74, veil: 0.07, rim: 1 },
  clear: { bend: 46, bezel: 26, frost: 0.34, gain: 0.8, veil: 0.045, rim: 1.1 },
  panel: { bend: 30, bezel: 24, frost: 1, gain: 0.44, veil: 0.06, rim: 0.85 },
  card: { bend: 0, bezel: 16, frost: 1, gain: 0.62, veil: 0.07, rim: 0.42 }, // content, so frosted but not a lens
};

const VIEW_VERT = 'attribute vec2 a;varying vec2 v;void main(){v=vec2(a.x,1.-a.y);gl_Position=vec4(a*2.-1.,0.,1.);}';

// Darker behind the clock, the title and the dock, most of all where the picture is bright, so white text always reads.
const SHADE = `uniform float uDim;
vec3 shade(vec3 c,vec2 v){float l=dot(c,vec3(.2126,.7152,.0722));
float top=smoothstep(.34,0.,v.y),low=smoothstep(.4,1.,v.y),side=smoothstep(.72,.05,v.x)*smoothstep(.22,.5,v.y);
return c*(1.-uDim)*(1.-top*(.2+.45*l))*(1.-low*(.22+.35*l))*(1.-side*(.06+.5*l));}`;
const DITHER = 'float dither(vec2 p){return (fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453)-.5)/200.;}';

const COVER_FRAG = `precision highp float;varying vec2 v;uniform sampler2D uA,uB;uniform vec2 uFitA,uFitB;uniform float uMix;
${SHADE}
vec3 scene(vec2 v){vec3 a=texture2D(uA,(v-.5)*uFitA+.5).rgb;if(uMix<=0.)return a;return mix(a,texture2D(uB,(v-.5)*uFitB+.5).rgb,uMix);}
void main(){gl_FragColor=vec4(shade(scene(v),v),1.);}`;

const BASE_FRAG = `precision highp float;varying vec2 v;uniform sampler2D uA,uB,uFrostT,uFogT;uniform vec2 uFitA,uFitB;uniform float uMix,uRecede;
${SHADE}${DITHER}
vec3 scene(vec2 v){vec3 a=texture2D(uA,(v-.5)*uFitA+.5).rgb;if(uMix<=0.)return a;return mix(a,texture2D(uB,(v-.5)*uFitB+.5).rgb,uMix);}
void main(){vec3 c;vec2 w=vec2(v.x,1.-v.y);
if(uRecede<=0.)c=shade(scene(v),v);
else if(uRecede<.5)c=mix(shade(scene(v),v),texture2D(uFrostT,w).rgb,uRecede*2.);
else c=mix(texture2D(uFrostT,w).rgb,texture2D(uFogT,w).rgb,uRecede*2.-1.);
c*=1.-.38*uRecede;gl_FragColor=vec4(c+dither(gl_FragCoord.xy),1.);}`;

const BLUR_FRAG = `precision highp float;varying vec2 v;uniform sampler2D uT;uniform vec2 uStep;
void main(){vec2 w=vec2(v.x,1.-v.y);vec3 c=texture2D(uT,w).rgb*.2270270270;
c+=(texture2D(uT,w+uStep*1.3846153846).rgb+texture2D(uT,w-uStep*1.3846153846).rgb)*.3162162162;
c+=(texture2D(uT,w+uStep*3.2307692308).rgb+texture2D(uT,w-uStep*3.2307692308).rgb)*.0702702703;
gl_FragColor=vec4(c,1.);}`;

// Three soft bands of light over a near-black sky; their colors follow the app in focus.
const AURORA_FRAG = `precision highp float;varying vec2 v;uniform vec3 uBase,uG0,uG1,uG2;uniform float uTime,uTall;
${DITHER}
float band(float y,float at,float w){float d=(y-at)/w;return exp(-d*d);}
void main(){float x=v.x,y=(v.y-.06*uTall)/(1.+.95*uTall),t=uTime;
float s=sin(x*2.6+t*.23)*.055+sin(x*5.3-t*.17+1.7)*.022;
float a=band(y,.12+s+x*.05,.13+.05*sin(x*2.+t*.11))*smoothstep(1.15,.0,x)*.95;
float b=band(y,.3-s*1.4+x*.02,.2)*(.42+.4*sin(x*2.2+.4+t*.13));
float c=band(y,.24+s*1.2-(x-1.)*.1,.15)*smoothstep(.18,1.05,x)*.92;
float d=band(y,.72+s,.26)*.12;
vec3 col=uBase*(1.15-.75*y)+uG0*a+uG1*max(b,0.)+uG2*c+uG1*d;
col*=1.-.5*smoothstep(.45,1.05,y);
gl_FragColor=vec4(col/(1.+.28*col)+dither(gl_FragCoord.xy)*1.6,1.);}`;

const LENS = `uniform sampler2D uSoft,uFrostT,uFogT;uniform vec2 uView,uLight;
uniform float uBend,uFrost,uGain,uVeil,uRim,uAlpha,uRecede,uSat;
vec3 at(sampler2D s,vec2 p){return texture2D(s,vec2(p.x/uView.x,1.-p.y/uView.y)).rgb;}
vec3 lens(vec2 p,vec2 n,float e){ // n points out of the glass, e is 1 at the rim and 0 inside
float bend=uBend*(1.-sqrt(max(0.,1.-e*e)));vec2 q=p-n*bend;
vec3 f=at(uFrostT,q);if(uRecede>0.)f=mix(f,at(uFogT,q),uRecede);
vec3 c=f;float clearer=1.-uFrost*(1.-.55*e);
if(clearer>.01){vec3 s;if(e>.02){vec2 k=n*bend*.07;s=vec3(at(uSoft,q+k).r,at(uSoft,q).g,at(uSoft,q-k).b);}else s=at(uSoft,q);
if(uRecede>0.)s=mix(s,f,uRecede);c=mix(f,s,clearer);}
float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,uSat);
c*=uGain*(1.-.42*smoothstep(.28,.9,l)); // bright wallpaper is held back so white text stays legible
return c*(1.-.38*uRecede)+uVeil;}
float rimLight(vec2 n){float f=dot(n,uLight);return .2+.8*(f>0.?f*f:f*f*.5);}`;

const PANE_VERT = `attribute vec2 a;varying vec2 vP;uniform vec4 uRect;uniform vec2 uView;uniform float uGrow;
void main(){vP=uRect.xy+(a*2.-1.)*(uRect.zw+uGrow);gl_Position=vec4(vP.x/uView.x*2.-1.,1.-vP.y/uView.y*2.,0.,1.);}`;

const PANE_FRAG = `precision highp float;varying vec2 vP;uniform vec4 uRect;uniform float uR,uBezel,uPx,uShadow;
${LENS}${DITHER}
float box(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return min(max(q.x,q.y),0.)+length(max(q,0.))-r;}
void main(){vec2 p=vP-uRect.xy;float d=box(p,uRect.zw,uR);
float cov=clamp(.5-d*uPx,0.,1.);
float sh=uShadow*exp(-max(0.,box(p-vec2(0.,7.),uRect.zw,uR))*.085)*(1.-cov);
if(cov<=0.){gl_FragColor=vec4(0.,0.,0.,sh*uAlpha);return;}
vec2 q=abs(p)-uRect.zw+uR;vec2 n=(q.x>0.&&q.y>0.)?normalize(q)*sign(p):(q.x>q.y?vec2(sign(p.x),0.):vec2(0.,sign(p.y)));
float e=1.-clamp(-d/uBezel,0.,1.);
vec3 c=lens(vP,n,e);float light=rimLight(n);
float line=smoothstep(2.1,.7,-d);
c+=uRim*(line*light*.62+e*e*e*light*.13);
c+=uRim*.035*smoothstep(uRect.w*.9,-uRect.w,p.y); // light falls from above
gl_FragColor=vec4((c+dither(gl_FragCoord.xy))*cov,cov+sh)*uAlpha;}`;

const TEXT_FRAG = `precision highp float;varying vec2 vP;uniform vec4 uRect;uniform sampler2D uHeight;uniform vec2 uTexel;uniform vec3 uInk;uniform float uPx;
${LENS}
void main(){vec2 t=(vP-uRect.xy)/(uRect.zw*2.)+.5;t.y=1.-t.y;
float h=texture2D(uHeight,t).a;
vec2 g=vec2(texture2D(uHeight,t+vec2(uTexel.x*2.,0.)).a-texture2D(uHeight,t-vec2(uTexel.x*2.,0.)).a,
texture2D(uHeight,t-vec2(0.,uTexel.y*2.)).a-texture2D(uHeight,t+vec2(0.,uTexel.y*2.)).a);
float s=length(g);vec2 n=s>.0005?-g/s:vec2(0.,-1.);
float m=clamp((h-.5)*4.*uPx/max(s,.004)+.5,0.,1.); // the half-way contour of the softened text: every corner comes out round
float shade=smoothstep(0.,.9,texture2D(uHeight,t+vec2(0.,uTexel.y*6.)).a)*.3*(1.-m);
if(m<.004){gl_FragColor=vec4(0.,0.,0.,shade*uAlpha);return;}
float e=clamp(1.-(h-.5)*2.1,0.,1.);
vec3 c=lens(vP,n,e);
float inner=smoothstep(.5,.62,h);
float light=rimLight(n);
c=c*.95+uInk*(.2+.1*(1.-t.y)); // a little brighter toward the top
c+=uInk*(1.-inner)*light*.9+uInk*e*e*light*.3;
gl_FragColor=vec4(c*m,m+shade)*uAlpha;}`;

type Tex = { tex: WebGLTexture; w: number; h: number; fbo: WebGLFramebuffer | null };
type Pane = { x: number; y: number; w: number; h: number; r: number; a: number; mat: Material; page: boolean; el: HTMLElement | null; sized: string; shadow: number };
type GlassText = { key: string; height: WebGLTexture; w: number; h: number };
type Program = { p: WebGLProgram; u: (name: string) => WebGLUniformLocation | null };

const SCROLLING = 1; // pixels per CSS pixel while the page scrolls, when nobody sees more
const REST = 90; // ms after a scroll before the glass sharpens; shorter than the app's own wait (ScaledFrame), so both sharpen at once

const ease = (t: number) => t * t * (3 - 2 * t);

export class Stage {
  /** False when this display can't run WebGL; the page then uses plain CSS surfaces and an <img> wallpaper. */
  ok = false;
  private gl!: WebGLRenderingContext;
  private canvas: HTMLCanvasElement;
  private maxScale: number;
  private programs = new Map<string, Program>();
  private soft!: Tex;
  private frost!: Tex;
  private fog!: Tex;
  private spare!: Tex;
  private aurora: Tex | null = null;
  private now: Tex | null = null; // the wallpaper on screen, and the one fading in over it
  private next: Tex | null = null;
  private mix = 0;
  private look: Look | null = null;
  private wanted = 0; // discards pictures that finish loading after another was chosen
  private glows: number[] = [];
  private glowsTo: number[] = [];
  private panes = new Map<HTMLElement, Pane>();
  private ghosts: Pane[] = [];
  private texts = new Map<HTMLElement, GlassText>();
  private wrote = ''; // every glass text with its place, as last seen
  private options: StageOptions = { dim: 0, recede: 0, modal: false, motion: false, tall: false, style: 'regular', contrast: false };
  private recede = 0;
  private tall = 0;
  private light = -0.9;
  private raf = 0;
  private until = 0;
  private last = 0;
  private dirty = true;
  private blurStale = true;
  private scrolledAt = -1e9;
  private detail = 0;
  private size = [0, 0]; // the part of the canvas in use, in pixels
  private start = performance.now();
  private live = document.getElementsByClassName('lg') as HTMLCollectionOf<HTMLElement>;
  private liveText = document.getElementsByClassName('lgt') as HTMLCollectionOf<HTMLElement>;
  private stops: (() => void)[] = [];

  constructor(canvas: HTMLCanvasElement, maxScale: number) {
    this.canvas = canvas;
    this.maxScale = maxScale;
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
    if (!gl) return;
    this.gl = gl;
    try {
      this.build();
      this.ok = true;
    } catch {
      return; // a driver that can't compile the shaders: plain surfaces instead
    }
    const on = (target: EventTarget, names: string, run: (e: Event) => void) => names.split(' ').forEach((name) => {
      target.addEventListener(name, run, true);
      this.stops.push(() => target.removeEventListener(name, run, true));
    });
    on(window, 'pointerdown pointerup pointermove keydown wheel scroll', () => this.kick(260));
    on(document, 'transitionrun transitionend animationstart animationend', () => this.kick(700));
    const resized = () => { this.dirty = this.blurStale = true; this.kick(300); };
    on(window, 'resize', resized);
    if (window.visualViewport) on(window.visualViewport, 'resize', resized);
    on(window, 'native-resume', () => { this.dirty = true; this.kick(300); });
    on(document, 'visibilitychange', () => { if (!document.hidden) { this.dirty = true; this.kick(300); } });
    void document.fonts?.ready.then(() => { this.texts.clear(); this.dirty = true; this.kick(); }); // cast again in the real typeface
    on(canvas, 'webglcontextlost', (e) => { e.preventDefault(); window.cancelAnimationFrame(this.raf); this.raf = 0; this.ok = false; });
    on(canvas, 'webglcontextrestored', () => {
      this.programs.clear();
      this.texts.clear();
      this.aurora = this.now = this.next = null;
      this.build();
      this.ok = true;
      const look = this.look;
      this.look = null;
      if (look) this.setLook(look);
    });
  }

  destroy(): void {
    window.cancelAnimationFrame(this.raf);
    this.stops.forEach((stop) => stop());
    this.ok = false;
  }

  /** Watches for movement for a while; the loop stops by itself once nothing changes. */
  kick(ms = 420): void {
    this.until = Math.max(this.until, performance.now() + ms);
    if (!this.raf && this.ok && !document.hidden) {
      this.last = performance.now();
      this.raf = window.requestAnimationFrame(this.frame);
    }
  }

  set(options: Partial<StageOptions>): void {
    const o = this.options;
    if (options.dim !== undefined && options.dim !== o.dim) this.blurStale = true;
    this.options = { ...o, ...options };
    this.dirty = true;
    this.kick();
  }

  /**
   * Each step of a scroll, called once the page has moved. It draws right away, or the glass would trail its content by
   * a picture.
   */
  scrolled(): void {
    this.scrolledAt = performance.now();
    this.kick(260);
    if (!this.raf) return; // no glass, or nobody is looking
    window.cancelAnimationFrame(this.raf);
    this.frame(this.scrolledAt);
  }

  /** Scrolling sets this directly each frame, without easing. */
  setRecedeNow(value: number): void {
    if (value === this.recede && value === this.options.recede) return;
    this.recede = this.options.recede = value;
    this.dirty = true;
    this.kick(200);
  }

  setLook(look: Look): void {
    if (!this.gl) { this.look = look; return; }
    const same = this.look;
    if (same && 'url' in same && 'url' in look && same.url === look.url) return; // showing, or still loading
    this.look = look;
    const turn = ++this.wanted;
    if ('url' in look) {
      const img = new Image();
      img.onload = () => {
        if (turn !== this.wanted || !this.ok) return;
        const tex = this.texture(img.naturalWidth, img.naturalHeight);
        const gl = this.gl;
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
        this.show({ tex, w: img.naturalWidth, h: img.naturalHeight, fbo: null });
      };
      img.src = look.url;
      return;
    }
    const colors = ([] as number[]).concat(look.base, look.glows[0], look.glows[1], look.glows[2]);
    this.glowsTo = colors;
    if (same && !('url' in same) && this.aurora) { this.dirty = true; this.kick(1200); return; } // already showing: ease the colors over
    this.glows = colors.slice();
    if (!this.aurora) this.aurora = this.target(640, 360);
    this.paintAurora();
    this.show(this.aurora);
  }

  // ---- Setup ------------------------------------------------------------------------------------

  private build() {
    const gl = this.gl;
    const compile = (type: number, source: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, source);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      return s;
    };
    const add = (name: string, vert: string, frag: string) => {
      const p = gl.createProgram()!;
      gl.attachShader(p, compile(gl.VERTEX_SHADER, vert));
      gl.attachShader(p, compile(gl.FRAGMENT_SHADER, frag));
      gl.bindAttribLocation(p, 0, 'a');
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
      const found = new Map<string, WebGLUniformLocation | null>();
      this.programs.set(name, { p, u: (n) => { if (!found.has(n)) found.set(n, gl.getUniformLocation(p, n)); return found.get(n)!; } });
    };
    add('cover', VIEW_VERT, COVER_FRAG);
    add('base', VIEW_VERT, BASE_FRAG);
    add('blur', VIEW_VERT, BLUR_FRAG);
    add('aurora', VIEW_VERT, AURORA_FRAG);
    add('pane', PANE_VERT, PANE_FRAG);
    add('text', PANE_VERT, TEXT_FRAG);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.soft = this.target(640, 360);
    this.frost = this.target(320, 180);
    this.fog = this.target(160, 90);
    this.spare = this.target(320, 180);
    this.dirty = this.blurStale = true;
  }

  private texture(w: number, h: number): WebGLTexture {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  private target(w: number, h: number): Tex {
    const gl = this.gl;
    const tex = this.texture(w, h);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, w, h, fbo };
  }

  private show(t: Tex) {
    if (!this.now) this.now = t;
    else {
      if (this.next && this.next !== t) { this.drop(this.now, t); this.now = this.next; } // chosen again mid-fade
      if (this.now !== t) { this.next = t; this.mix = 0; }
    }
    this.dirty = this.blurStale = true;
    this.kick(1000);
  }

  private drop(t: Tex | null, keep: Tex | null) {
    if (t && t !== keep && t !== this.aurora) this.gl.deleteTexture(t.tex);
  }

  // ---- Every frame ------------------------------------------------------------------------------

  private frame = (time: number) => {
    this.raf = 0;
    if (!this.ok || document.hidden) return;
    const dt = Math.min(60, Math.max(1, time - this.last));
    this.last = time;
    let busy = this.collect(dt);

    if (this.next) {
      this.mix = Math.min(1, this.mix + dt / 700);
      if (this.mix >= 1) { this.drop(this.now, this.next); this.now = this.next; this.next = null; this.mix = 0; }
      busy = this.dirty = this.blurStale = true;
    }
    const gap = this.options.recede - this.recede;
    if (gap !== 0) {
      this.recede = Math.abs(gap) < 0.004 ? this.options.recede : this.recede + gap * (1 - Math.exp(-dt / 110));
      busy = this.dirty = true;
    }
    if (this.aurora && (this.now === this.aurora || this.next === this.aurora)) {
      let moved = false;
      for (let i = 0; i < this.glows.length; i++) {
        const d = this.glowsTo[i] - this.glows[i];
        if (d !== 0) { this.glows[i] = Math.abs(d) < 0.002 ? this.glowsTo[i] : this.glows[i] + d * (1 - Math.exp(-dt / 260)); moved = true; }
      }
      const rise = Number(this.options.tall) - this.tall;
      if (rise !== 0) { this.tall = Math.abs(rise) < 0.003 ? Number(this.options.tall) : this.tall + rise * (1 - Math.exp(-dt / 320)); moved = true; }
      if (moved || this.options.motion) { this.paintAurora(); this.dirty = this.blurStale = true; }
      busy = busy || moved;
    }
    const full = Math.min(this.maxScale, pixelRatio());
    const detail = Math.min(full, time - this.scrolledAt < REST ? SCROLLING : full);
    if (detail !== this.detail) { this.detail = detail; this.dirty = true; }
    if (this.dirty && this.now) {
      this.draw(full);
      this.dirty = false;
    }
    if (busy || time < this.until) this.raf = window.requestAnimationFrame(this.frame);
    else if (this.options.motion && this.aurora && this.now === this.aurora) {
      // Slow drift needs about 12 pictures a second, not 60.
      window.setTimeout(() => { if (!this.raf && this.ok && !document.hidden) this.raf = window.requestAnimationFrame(this.frame); }, 70);
    }
  };

  /** Reads where the glass is now; true while a pane is still fading in or out. */
  private collect(dt: number): boolean {
    const seen = new Set<HTMLElement>();
    const step = 1 - Math.exp(-dt / 75);
    let busy = false;
    for (let i = 0; i < this.live.length; i++) {
      const el = this.live[i];
      const b = el.getBoundingClientRect();
      if (b.width < 2 || b.height < 2 || b.bottom < -60 || b.top > window.innerHeight + 60 || b.right < -60 || b.left > window.innerWidth + 60) continue;
      seen.add(el);
      let pane = this.panes.get(el);
      const sized = `${b.width.toFixed(1)} ${b.height.toFixed(1)} ${el.className}`;
      if (!pane) {
        pane = { x: 0, y: 0, w: 0, h: 0, r: 0, a: 0, mat: MATERIALS.regular, page: false, el, sized: '', shadow: 0 };
        this.panes.set(el, pane);
      }
      if (pane.sized !== sized) {
        pane.sized = sized;
        pane.r = Math.min(parseFloat(window.getComputedStyle(el).borderTopLeftRadius) || 0, b.width / 2, b.height / 2);
        pane.mat = MATERIALS[(el.dataset.mat as keyof typeof MATERIALS) ?? 'regular'] ?? MATERIALS.regular;
        pane.page = el.dataset.layer === 'page';
        pane.shadow = el.dataset.mat === 'card' ? 0.2 : 0.3;
        this.dirty = true;
      }
      if (pane.x !== b.left || pane.y !== b.top || pane.w !== b.width || pane.h !== b.height) {
        pane.x = b.left; pane.y = b.top; pane.w = b.width; pane.h = b.height;
        this.dirty = true;
      }
      const goal = pane.page && this.options.modal ? 0 : 1;
      if (pane.a !== goal) {
        pane.a = Math.abs(goal - pane.a) < 0.01 ? goal : pane.a + (goal - pane.a) * step;
        busy = this.dirty = true;
      }
    }
    this.panes.forEach((pane, el) => {
      if (seen.has(el)) return;
      this.panes.delete(el);
      if (!el.isConnected && pane.a > 0.05) this.ghosts.push(pane);
      this.dirty = true;
    });
    if (this.ghosts.length) {
      this.ghosts.forEach((g) => { g.a *= 1 - step; });
      this.ghosts = this.ghosts.filter((g) => g.a > 0.02);
      busy = this.dirty = true;
    }
    this.texts.forEach((t, el) => {
      if (el.isConnected && el.classList.contains('lgt')) return;
      this.gl.deleteTexture(t.height);
      this.texts.delete(el);
    });
    let written = '';
    for (let i = 0; i < this.liveText.length; i++) {
      const el = this.liveText[i];
      const b = el.getBoundingClientRect();
      written += `${el.textContent} ${b.left} ${b.top} ${b.width} ${b.height} ${el.dataset.ink} ${el.dataset.alpha}|`;
    }
    if (written !== this.wrote) { this.wrote = written; this.dirty = true; }
    // The highlight leans toward whatever has focus, like light moving across real glass.
    const focus = document.activeElement as HTMLElement | null;
    if (focus && focus !== document.body) {
      const b = focus.getBoundingClientRect();
      const goal = -1.25 + 0.7 * Math.min(1, Math.max(0, (b.left + b.width / 2) / window.innerWidth));
      if (Math.abs(goal - this.light) > 0.004) { this.light += (goal - this.light) * step; busy = this.dirty = true; }
    }
    return busy;
  }

  private use(name: string): Program {
    const program = this.programs.get(name)!;
    this.gl.useProgram(program.p);
    return program;
  }

  private bind(unit: number, tex: WebGLTexture, at: WebGLUniformLocation | null) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(at, unit);
    gl.activeTexture(gl.TEXTURE0);
  }

  private into(t: Tex | null) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null);
    const [w, h] = t ? [t.w, t.h] : this.size;
    gl.viewport(0, t ? 0 : this.canvas.height - h, w, h);
  }

  private paintAurora() {
    const gl = this.gl;
    const { u } = this.use('aurora');
    const g = this.glows;
    gl.uniform3f(u('uBase'), g[0], g[1], g[2]);
    gl.uniform3f(u('uG0'), g[3], g[4], g[5]);
    gl.uniform3f(u('uG1'), g[6], g[7], g[8]);
    gl.uniform3f(u('uG2'), g[9], g[10], g[11]);
    gl.uniform1f(u('uTall'), this.tall);
    gl.uniform1f(u('uTime'), this.options.motion ? (performance.now() - this.start) / 1000 : 0);
    gl.disable(gl.BLEND);
    this.into(this.aurora);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** The wallpaper pictures and how they crop to this screen. */
  private pictures(u: Program['u']) {
    const gl = this.gl;
    const now = this.now!;
    const next = this.next ?? now;
    const view = window.innerWidth / window.innerHeight;
    // Our own targets are stored bottom-up, pictures top-down; a negative height flips the lookup.
    const fit = (t: Tex, at: WebGLUniformLocation | null) => {
      const pic = t.w / t.h;
      gl.uniform2f(at, view > pic ? 1 : view / pic, (view > pic ? pic / view : 1) * (t.fbo ? -1 : 1));
    };
    this.bind(0, now.tex, u('uA'));
    this.bind(1, next.tex, u('uB'));
    fit(now, u('uFitA'));
    fit(next, u('uFitB'));
    gl.uniform1f(u('uMix'), this.next ? ease(this.mix) : 0);
    gl.uniform1f(u('uDim'), this.options.dim);
  }

  private blur(from: Tex, to: Tex, spread: number) {
    const gl = this.gl;
    const { u } = this.use('blur');
    const pass = (src: Tex, dst: Tex, x: number, y: number) => {
      this.bind(0, src.tex, u('uT'));
      gl.uniform2f(u('uStep'), x, y);
      this.into(dst);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    pass(from, this.spare, spread / 320, 0);
    pass(this.spare, to, 0, spread / 180);
  }

  private draw(full: number) {
    const gl = this.gl;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const px = this.detail;
    const cw = Math.round(W * full);
    const ch = Math.round(H * full);
    if (this.canvas.width !== cw || this.canvas.height !== ch) { this.canvas.width = cw; this.canvas.height = ch; }
    // Coarse glass fills a corner of the canvas and is enlarged: a new canvas size stalls the CE65SG for 30 to 50 ms.
    this.size = [Math.round(W * px), Math.round(H * px)];
    this.canvas.style.transform = px < full ? `scale(${cw / this.size[0]},${ch / this.size[1]})` : '';

    gl.disable(gl.BLEND);
    if (this.blurStale) {
      this.pictures(this.use('cover').u);
      this.into(this.soft);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      const detail = this.now !== this.aurora || this.next; // the aurora has none left to blur away
      this.blur(this.soft, this.frost, 1.1);
      if (detail) this.blur(this.frost, this.frost, 1.7);
      this.blur(this.frost, this.fog, 2.6);
      if (detail) this.blur(this.fog, this.fog, 4.2);
      this.blurStale = false;
    }

    const base = this.use('base').u;
    this.pictures(base);
    this.bind(2, this.frost.tex, base('uFrostT'));
    this.bind(3, this.fog.tex, base('uFogT'));
    gl.uniform1f(base('uRecede'), this.recede);
    this.into(null);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const { style, contrast } = this.options;
    const lens = (u: Program['u'], m: Material, alpha: number) => {
      this.bind(0, this.soft.tex, u('uSoft'));
      this.bind(1, this.frost.tex, u('uFrostT'));
      this.bind(2, this.fog.tex, u('uFogT'));
      gl.uniform2f(u('uView'), W, H);
      gl.uniform2f(u('uLight'), Math.cos(this.light * 2.1), Math.sin(this.light * 2.1));
      gl.uniform1f(u('uBend'), m.bend * alpha);
      gl.uniform1f(u('uFrost'), style === 'clear' ? m.frost * 0.62 : style === 'tinted' ? 1 : m.frost);
      gl.uniform1f(u('uGain'), contrast ? 0.16 : style === 'tinted' ? m.gain * 0.62 : style === 'clear' ? Math.min(0.9, m.gain * 1.14) : m.gain);
      gl.uniform1f(u('uVeil'), contrast ? 0.035 : m.veil);
      gl.uniform1f(u('uRim'), m.rim);
      gl.uniform1f(u('uRecede'), this.recede);
      gl.uniform1f(u('uSat'), contrast ? 0.7 : 1.42);
      gl.uniform1f(u('uAlpha'), alpha);
    };
    const pane = this.use('pane').u;
    const paint = (p: Pane) => {
      if (p.a <= 0.004) return;
      lens(pane, p.mat, p.a);
      gl.uniform4f(pane('uRect'), p.x + p.w / 2, p.y + p.h / 2, p.w / 2, p.h / 2);
      gl.uniform1f(pane('uGrow'), 30);
      gl.uniform1f(pane('uR'), p.r);
      gl.uniform1f(pane('uBezel'), Math.min(p.mat.bezel, Math.max(6, p.r)));
      gl.uniform1f(pane('uPx'), px);
      gl.uniform1f(pane('uShadow'), p.shadow);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    this.ghosts.forEach(paint);
    this.panes.forEach((p) => p.page && paint(p));
    this.panes.forEach((p) => !p.page && paint(p));
    for (let i = 0; i < this.liveText.length; i++) this.paintText(this.liveText[i], px, lens);
  }

  // ---- Glass text ---------------------------------------------------------------------------------

  private paintText(el: HTMLElement, px: number, lens: (u: Program['u'], m: Material, alpha: number) => void) {
    const gl = this.gl;
    const b = el.getBoundingClientRect();
    if (b.width < 2 || b.right < 0 || b.left > window.innerWidth) return;
    const t = this.castText(el, b);
    const { u } = this.use('text');
    lens(u, { ...MATERIALS.clear, bend: Math.min(70, b.height * 0.2), frost: 0.3 }, Number(el.dataset.alpha ?? 1));
    const ink = (el.dataset.ink ?? '255 255 255').split(' ').map((n) => Number(n) / 255);
    gl.uniform3f(u('uInk'), ink[0], ink[1], ink[2]);
    gl.uniform4f(u('uRect'), b.left + b.width / 2, b.top + b.height / 2, t.w / 2, t.h / 2);
    gl.uniform1f(u('uGrow'), 0);
    gl.uniform2f(u('uTexel'), 1 / t.w, 1 / t.h);
    gl.uniform1f(u('uPx'), px);
    this.bind(3, t.height, u('uHeight'));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** Draws the text softened: how solid it is at a point reads as the glass's thickness there. */
  private castText(el: HTMLElement, b: DOMRect): GlassText {
    const css = window.getComputedStyle(el);
    const text = el.textContent ?? '';
    const key = [text, css.fontFamily, css.fontWeight, css.fontSize, Math.round(b.width), Math.round(b.height)].join('|');
    const old = this.texts.get(el);
    if (old && old.key === key) return old;
    const gl = this.gl;
    const pad = Math.ceil(b.height * 0.16);
    const w = Math.ceil(b.width) + pad * 2;
    const h = Math.ceil(b.height) + pad * 2;
    // The rect can be scaled by a transform (previews); measure the scale rather than assume 1.
    const scale = b.width / Math.max(1, el.offsetWidth);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    ctx.filter = `blur(${Math.max(1.5, b.height * 0.024)}px)`;
    ctx.font = `${css.fontWeight} ${parseFloat(css.fontSize) * scale}px ${css.fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#fff';
    const m = ctx.measureText(text);
    const up = m.fontBoundingBoxAscent ?? m.actualBoundingBoxAscent;
    const down = m.fontBoundingBoxDescent ?? m.actualBoundingBoxDescent;
    ctx.fillText(text, w / 2, h / 2 + (up - down) / 2);
    const height = this.texture(1, 1);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.ALPHA, gl.ALPHA, gl.UNSIGNED_BYTE, c);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    if (old) gl.deleteTexture(old.height);
    const cast: GlassText = { key, height, w, h };
    this.texts.set(el, cast);
    return cast;
  }
}

export const hexRgb = (hex: string): Rgb => {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
