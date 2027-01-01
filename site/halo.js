// The light of the page: the glow of the icon, burning around whatever stands in front of it. One small canvas behind
// everything, where every pixel is one dot of CELL x CELL, so it costs next to nothing however large the window is.
export const CELL = 4;
const MAX = 14;
export const RAMP = ['#ffffff', '#d6f6f0', '#84e2cf', '#84dc8e', '#f4e866', '#f3a24b', '#cb455b', '#521538', '#000000'];
const AT = [0, .06, .19, .33, .49, .65, .8, .92, 1];

const SHADER = `#version 300 es
precision highp float; out vec4 o;
uniform vec2 grid; uniform float cell, time; uniform int n; uniform mat3 H[${MAX}]; uniform vec4 box_[${MAX}], look[${MAX}], more[${MAX}]; // size + corner + seed · colour (below zero: the ramp) + reach · strength, leaning, cold
uniform vec3 ramp_[9]; uniform vec4 hush; uniform vec3 hand;
const float N[9]=float[9](${AT.map(x => x.toFixed(3)).join(',')});
const vec3 ICE[9]=vec3[9](vec3(1.),vec3(.94,.98,1.),vec3(.80,.925,.99),vec3(.63,.84,.965),vec3(.44,.71,.925),vec3(.26,.525,.81),vec3(.133,.32,.59),vec3(.047,.133,.28),vec3(0.));
const int BY[64]=int[64](0,32,8,40,2,34,10,42,48,16,56,24,50,18,58,26,12,44,4,36,14,46,6,38,60,28,52,20,62,30,54,22,3,35,11,43,1,33,9,41,51,19,59,27,49,17,57,25,15,47,7,39,13,45,5,37,63,31,55,23,61,29,53,21);
float sat(float x){return clamp(x,0.,1.);} vec3 L(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));} vec3 S(vec3 c){return mix(c*12.92,1.055*pow(max(c,0.),vec3(1./2.4))-.055,step(.0031308,c));}
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);} float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y);}
float bayer(vec2 g){ return (float(BY[int(mod(g.x,8.))+8*int(mod(g.y,8.))])+.5)/64.; }
vec3 ramp(float v,float cold){ v=sat(v); for(int i=0;i<8;i++) if(v<=N[i+1]||i==7){ float t=(v-N[i])/(N[i+1]-N[i]); return L(mix(mix(ramp_[i],ramp_[i+1],t),mix(ICE[i],ICE[i+1],t),cold)); } return vec3(0); }
vec3 one(float v,vec3 c){ v=sat(v); return mix(mix(vec3(1.),c,.35),c,smoothstep(0.,.2,v))*pow(1.-v,1.7)*1.1; }
float box(vec2 p,vec2 b,float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
void main(){ vec2 g=floor(gl_FragCoord.xy); g.y=grid.y-1.-g.y; vec2 c=(g+.5)*cell; float by=bayer(g); vec3 sum=vec3(0);
  float quiet=1.; if(hush.z>0.){ vec2 d=max(abs(c-hush.xy-hush.zw*.5)-hush.zw*.5,0.); quiet=1.-.9*(1.-smoothstep(6.,120.,length(d))); }
  float warm=hand.z*exp(-dot(c-hand.xy,c-hand.xy)/(170.*170.));
  for(int i=0;i<n;i++){ vec3 q=H[i]*vec3(c,1.); if(q.z<=0.) continue; vec2 p=q.xy/q.z, s=box_[i].xy; float sd=max(0.,box(p-s*.5,s*.5,box_[i].z)), r=look[i].w; if(sd>r*2.6) continue; float e=box_[i].w;
    float w=vn(p*.0042+vec2(time*.17,-time*.12)+e)*.64+vn(p*.0125+vec2(-time*.21,time*.16)+e)*.36; vec2 f=p/s-.5;
    float a=r*(.22+1.45*w*w+.2*w)*max(.3,1.+more[i].y*f.x-more[i].z*f.y)*(1.+warm*1.15)*quiet;
    float v=max(.05+.95*sd/max(a,1.),smoothstep(1.25,2.5,sd/r)); if(v>=1.) continue; float b=v*15.; b=(floor(b)+step(by,fract(b)))/15.;
    sum=max(sum,(look[i].x<0.?ramp(b,more[i].w)*(1.-.3*b):one(b,look[i].rgb))*more[i].x); }
  o=vec4(S(sum),1.); }`;

const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
/** From the page to a flat thing standing in it: the inverse of its CSS transform, as far as it concerns a plane. */
export const toPlane = m => {
  const [a, b, c, d, e, f, g, h, i] = [m.m11, m.m21, m.m41, m.m12, m.m22, m.m42, m.m14, m.m24, m.m44];
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = 1 / (a * A + b * B + c * C);
  return [A, B, C, c * h - b * i, a * i - c * g, b * g - a * h, b * f - c * e, c * d - a * f, a * e - b * d].map(x => x * D);
};
export const flat = (x, y, k = 1) => [1 / k, 0, 0, 0, 1 / k, 0, -x / k, -y / k, 1];

export function light(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const P = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, '#version 300 es\nin vec2 p; void main(){ gl_Position=vec4(p,0.,1.); }'], [gl.FRAGMENT_SHADER, SHADER]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.error(gl.getShaderInfoLog(s)); return null; } gl.attachShader(P, s); }
  gl.linkProgram(P); gl.useProgram(P);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(P, 0, 'p'); gl.vertexAttribPointer(gl.getAttribLocation(P, 'p'), 2, gl.FLOAT, false, 0, 0);
  const U = {}, u = k => U[k] ??= gl.getUniformLocation(P, k);
  let cols = 0, rows = 0, now = RAMP.map(rgb), want = now;
  const size = () => { const w = Math.ceil(innerWidth / CELL), h = Math.ceil(innerHeight / CELL); if (w === cols && h === rows) return; cols = canvas.width = w; rows = canvas.height = h; canvas.style.width = `${w * CELL}px`; canvas.style.height = `${h * CELL}px`; gl.viewport(0, 0, w, h); };
  return {
    ramp(colours) { want = (colours ?? RAMP).map(rgb); },
    /** list: { H, w, h, r, seed, hue, reach, power, lean: [x, y], cold } */
    draw(time, list, hush, hand) {
      size(); now = now.map((c, i) => c.map((v, j) => v + (want[i][j] - v) * .08)); list = list.slice(0, MAX);
      gl.uniform2f(u('grid'), cols, rows); gl.uniform1f(u('cell'), CELL); gl.uniform1f(u('time'), time); gl.uniform1i(u('n'), list.length);
      if (list.length) {
        gl.uniformMatrix3fv(u('H'), false, list.flatMap(e => e.H)); gl.uniform4fv(u('box_'), list.flatMap(e => [e.w, e.h, e.r ?? 0, e.seed ?? 0]));
        gl.uniform4fv(u('look'), list.flatMap(e => [...(e.hue ?? [-1, 0, 0]), e.reach])); gl.uniform4fv(u('more'), list.flatMap(e => [e.power ?? 1, ...(e.lean ?? [0, 0]), e.cold ?? 0]));
      }
      gl.uniform3fv(u('ramp_'), now.flat()); gl.uniform4f(u('hush'), ...(hush ?? [0, 0, 0, 0])); gl.uniform3f(u('hand'), ...(hand ?? [0, 0, 0]));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
