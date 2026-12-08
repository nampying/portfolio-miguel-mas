'use strict';

const root = document.documentElement;
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const pointer = matchMedia('(pointer: fine)');
const hero = document.querySelector('.hero');
let viewportFrame = 0;

function updateViewport() {
  viewportFrame = 0;
  const max = root.scrollHeight - innerHeight;
  root.style.setProperty('--progress', max > 0 ? Math.min(1, scrollY / max) : 0);
  root.style.setProperty('--scroll', `${reduce.matches ? 0 : Math.min(scrollY, innerHeight)}px`);
}

function queueViewport() {
  if (!viewportFrame) viewportFrame = requestAnimationFrame(updateViewport);
}

addEventListener('scroll', queueViewport, { passive: true });
addEventListener('resize', queueViewport, { passive: true });
reduce.addEventListener('change', queueViewport);
updateViewport();

let targetX = 0;
let targetY = 0;
let x = 0;
let y = 0;
let trackingFrame = 0;
function trackPointer() {
  trackingFrame = 0;
  x += (targetX - x) * 0.13;
  y += (targetY - y) * 0.13;
  hero.style.setProperty('--mx', `${x.toFixed(2)}px`);
  hero.style.setProperty('--my', `${y.toFixed(2)}px`);
  if (Math.abs(targetX - x) + Math.abs(targetY - y) > 0.12) scheduleTracking();
}
function scheduleTracking() {
  if (!trackingFrame) trackingFrame = requestAnimationFrame(trackPointer);
}
hero.addEventListener('pointermove', (event) => {
  if (reduce.matches || !pointer.matches) return;
  const box = hero.getBoundingClientRect();
  targetX = ((event.clientX - box.left) / box.width - 0.5) * 36;
  targetY = ((event.clientY - box.top) / box.height - 0.5) * 25;
  scheduleTracking();
});
hero.addEventListener('pointerleave', () => {
  targetX = targetY = 0;
  scheduleTracking();
});

for (const link of document.querySelectorAll('.magnetic')) {
  link.addEventListener('pointermove', (event) => {
    if (reduce.matches || !pointer.matches) return;
    const rect = link.getBoundingClientRect();
    link.style.setProperty('--bx', `${(event.clientX - rect.x - rect.width / 2) * 0.11}px`);
    link.style.setProperty('--by', `${(event.clientY - rect.y - rect.height / 2) * 0.17}px`);
  });
  link.addEventListener('pointerleave', () => {
    link.style.removeProperty('--bx');
    link.style.removeProperty('--by');
  });
}

for (const tile of document.querySelectorAll('.project')) {
  tile.addEventListener('click', (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || reduce.matches) return;
    const destination = document.getElementById(tile.hash.slice(1));
    if (!destination || !document.startViewTransition) return;
    event.preventDefault();
    const from = tile.querySelector('h3');
    const to = destination.querySelector('h2');
    from.style.viewTransitionName = 'case-heading';
    const transition = document.startViewTransition(() => {
      from.style.removeProperty('view-transition-name');
      to.style.viewTransitionName = 'case-heading';
      history.pushState(null, '', tile.hash);
      destination.setAttribute('tabindex', '-1');
      destination.focus({ preventScroll: true });
      destination.scrollIntoView({ behavior: 'instant' });
      destination.classList.add('is-selected');
    });
    transition.finished.catch(() => {}).finally(() => {
      from.style.removeProperty('view-transition-name');
      to.style.removeProperty('view-transition-name');
      destination.classList.remove('is-selected');
    });
  });
}

const surface = document.querySelector('.energy');
const allowShader = () => !reduce.matches && pointer.matches && !navigator.connection?.saveData;
let visible = false;
let shaderFrame = 0;
let renderer;
let lastDraw = 0;

function makeRenderer() {
  const gl = surface.getContext('webgl', { alpha: true, antialias: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const program = gl.createProgram();
  const sources = [
    [gl.VERTEX_SHADER, 'attribute vec2 p; void main(){ gl_Position=vec4(p,0.,1.); }'],
    [gl.FRAGMENT_SHADER, `
      precision mediump float;
      uniform vec2 size;
      uniform vec2 cursor;
      uniform float time;
      void main(){
        vec2 uv=gl_FragCoord.xy/size;
        vec2 p=(uv-vec2(.73,.52)-cursor)*vec2(size.x/size.y,1.);
        float r=length(p);
        float a=atan(p.y,p.x);
        float spiral=sin(21.*r-1.6*time+1.25*sin(a*4.+time));
        float waves=pow(max(0.,spiral),18.);
        float spokes=pow(max(0.,cos(20.*a+2.*r-time*.22)),16.);
        float glow=exp(-3.7*r)*(.16+.48*waves+.08*spokes);
        float core=.14*exp(-19.*abs(r-.31+.008*sin(time+a*5.)));
        vec3 col=mix(vec3(.21,.60,1.),vec3(.39,1.,.79),smoothstep(.2,.8,sin(a*2.)*.5+.5));
        gl_FragColor=vec4(col,clamp(glow+core,0.,.75));
      }`]
  ];
  for (const [type, source] of sources) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return null;
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const uniforms = Object.fromEntries(['size','cursor','time'].map(name => [name, gl.getUniformLocation(program, name)]));
  return (time) => {
    const fit = Math.min(0.7, 960 / surface.clientWidth);
    const width = Math.max(1, Math.round(surface.clientWidth * fit));
    const height = Math.max(1, Math.round(surface.clientHeight * fit));
    if (surface.width !== width || surface.height !== height) {
      surface.width = width;
      surface.height = height;
      gl.viewport(0, 0, width, height);
    }
    gl.uniform2f(uniforms.size, width, height);
    gl.uniform2f(uniforms.cursor, x / 1500, -y / 1000);
    gl.uniform1f(uniforms.time, (time / 1000) % 120);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

function animate(time) {
  shaderFrame = 0;
  if (!visible || document.hidden || !allowShader()) return;
  if (renderer === undefined) renderer = makeRenderer();
  if (!renderer) return;
  if (time - lastDraw >= 32) {
    renderer(time);
    lastDraw = time;
  }
  scheduleShader();
}
function scheduleShader() {
  if (!shaderFrame && visible && !document.hidden && allowShader()) shaderFrame = requestAnimationFrame(animate);
}
if ('IntersectionObserver' in window) {
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    scheduleShader();
  }).observe(surface);
}
document.addEventListener('visibilitychange', scheduleShader);
reduce.addEventListener('change', () => {
  if (reduce.matches) {
    targetX = targetY = 0;
    scheduleTracking();
  }
  scheduleShader();
});
surface.addEventListener('webglcontextlost', () => {
  renderer = null;
  surface.hidden = true;
});

const catalogue = document.querySelector('.app-grid');
let activePreview = null;
let previewFrame = 0;
let previewPosition;

function clearPreview() {
  if (previewFrame) cancelAnimationFrame(previewFrame);
  previewFrame = 0;
  if (!activePreview) return;
  for (const prop of ['--spot', '--preview-x', '--preview-y', '--tilt-x', '--tilt-y']) {
    activePreview.style.removeProperty(prop);
  }
  activePreview = null;
}

catalogue.addEventListener('pointermove', (event) => {
  if (reduce.matches || !pointer.matches || event.pointerType === 'touch') return;
  const link = event.target.closest('.app-set li a');
  if (link !== activePreview) clearPreview();
  if (!link) return;
  activePreview = link;
  previewPosition = { x: event.clientX, y: event.clientY };
  if (previewFrame) return;
  previewFrame = requestAnimationFrame(() => {
    previewFrame = 0;
    const rect = link.parentElement.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (previewPosition.x - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (previewPosition.y - rect.top) / rect.height));
    link.style.setProperty('--spot', `${100 * x}%`);
    link.style.setProperty('--preview-x', `${100 * x}%`);
    link.style.setProperty('--preview-y', `${100 * y}%`);
    link.style.setProperty('--tilt-x', `${(0.5 - y) * 13}deg`);
    link.style.setProperty('--tilt-y', `${(x - 0.5) * 16}deg`);
  });
}, { passive: true });

catalogue.addEventListener('pointerout', (event) => {
  if (activePreview && !activePreview.contains(event.relatedTarget)) clearPreview();
});
catalogue.addEventListener('pointerleave', clearPreview);
reduce.addEventListener('change', clearPreview);
