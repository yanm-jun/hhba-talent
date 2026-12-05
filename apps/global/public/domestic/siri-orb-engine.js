const VERTEX = `
attribute vec2 aPosition;
varying vec2 vUv;
void main() {
 vUv = aPosition * 0.5 + 0.5;
 gl_Position = vec4(aPosition, 0.0, 1.0);
}`;
const FRAGMENT = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uTexture;
uniform float uTime;
uniform float uFlow;
void main(){
 vec2 p = vUv - vec2(0.5);
 float radius = length(p) * 2.0;
 // Preserve the sphere silhouette and rim; flow is strongest in its centre.
 float inside = 1.0 - smoothstep(0.42, 0.92, radius);
 float slow = uTime * 0.92;
 float drift1 = sin(vUv.y * 11.8 - slow * 0.81 + sin(vUv.x * 5.1 + slow * .25));
 float drift2 = cos(vUv.x * 16.0 + slow * 0.64 + vUv.y * 5.2);
 float drift3 = sin((vUv.x + vUv.y) * 19.2 - slow * 0.51);
 float drift4 = cos((vUv.x - vUv.y) * 12.1 + slow * 0.76);
 vec2 warp = vec2(drift1 * .55 + drift3 * .24, drift2 * .55 + drift4 * .24) * 0.020 * inside * uFlow;
 vec4 c = texture2D(uTexture, clamp(vUv + warp, vec2(.001), vec2(.999)));
 // Multiple soft caustics create liquid light, not mechanical texture rotation.
 float waveA = .5 + .5 * sin(vUv.x * 17.0 + vUv.y * 8.7 + slow * 1.13);
 float waveB = .5 + .5 * sin(vUv.y * 23.2 - vUv.x * 5.9 - slow * .86);
 float caustic = pow(waveA * waveB, 2.4) * inside * uFlow;
 float blush = .5 + .5 * sin(vUv.x * 8.6 + vUv.y * 12.4 - slow * .59);
 c.rgb += (vec3(.075, .13, .15) * caustic + vec3(.012,.006,.018) * blush * inside * uFlow) * c.a;
 gl_FragColor = c;
}`;
function createShader(gl,kind,source){
 const shader=gl.createShader(kind);
 if(!shader)throw new Error('Unable to allocate shader');
 gl.shaderSource(shader,source);gl.compileShader(shader);
 if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){
  const why=gl.getShaderInfoLog(shader);gl.deleteShader(shader);throw new Error(why||'Shader error');
 }
 return shader;
}
/** @returns {{setPhase: (value:string)=>void, destroy:()=>void, webgl:boolean}} */
export function mountSiriOrb(canvas, {imageSrc, phase='exploring', onReady=()=>{}}={}) {
 if(!canvas || !imageSrc)throw new Error('canvas and imageSrc are required');
 let stopped=false, raf=0, isVisible=true, active=phase;
 let observer=null, gl=null, texture=null, program=null, buffer=null;
 let frame=()=>{};
 const fallback=()=>{
  canvas.style.backgroundImage=`url(${JSON.stringify(imageSrc)})`;
  canvas.style.backgroundSize='100% 100%';
  canvas.style.backgroundPosition='center';
  onReady(false);
 };
 const canAnimate=()=>!stopped && isVisible && !document.hidden && active!=='paused' && active!=='completed' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 let mediaQuery=null;
 const render=()=>{
  if(!gl || !program || !texture || stopped)return;
  // Canvas uses a fixed device pixel resolution; CSS handles smooth scaling.
  gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
  gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(program);
  gl.uniform1f(gl.getUniformLocation(program,'uTime'),performance.now()/1000);
  gl.uniform1f(gl.getUniformLocation(program,'uFlow'),active==='verifying'?0.67:active==='writing'?0.84:active==='analyzing'?0.60:1.0);
  gl.drawArrays(gl.TRIANGLES,0,6);
 };
 const tick=()=>{raf=0;render();if(canAnimate())raf=requestAnimationFrame(tick);};
 const start=()=>{if(!raf && canAnimate())raf=requestAnimationFrame(tick);};
 const stop=()=>{if(raf)cancelAnimationFrame(raf);raf=0;};
 const handleVisibility=()=>{stop();if(!document.hidden){render();start();}};
 const handleMotion=()=>{stop();render();start();};
 try{
  gl=canvas.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:false,powerPreference:'low-power',depth:false,stencil:false});
  if(!gl){fallback();return {setPhase(value){active=value},destroy(){stopped=true},webgl:false};}
  const vs=createShader(gl,gl.VERTEX_SHADER,VERTEX);
  const fs=createShader(gl,gl.FRAGMENT_SHADER,FRAGMENT);
  program=gl.createProgram();gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);
  gl.deleteShader(vs);gl.deleteShader(fs);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program)||'Link error');
  const aPosition=gl.getAttribLocation(program,'aPosition');
  buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(aPosition);gl.vertexAttribPointer(aPosition,2,gl.FLOAT,false,0,0);
  gl.useProgram(program);
  texture=gl.createTexture();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.uniform1i(gl.getUniformLocation(program,'uTexture'),0);
  mediaQuery=window.matchMedia('(prefers-reduced-motion: reduce)');
  mediaQuery.addEventListener?.('change',handleMotion);
  document.addEventListener('visibilitychange',handleVisibility);
  const image=new Image();
  image.onload=()=>{
   if(stopped)return;
   // UNPACK_FLIP_Y ensures the source reference is not rendered upside down.
   gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
   gl.bindTexture(gl.TEXTURE_2D,texture);
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
   const dpr=Math.min(window.devicePixelRatio||1,2);
   canvas.width=Math.round(420*dpr);canvas.height=Math.round(420*dpr);
   render();start();onReady(true);
  };
  image.onerror=()=>{if(!stopped)fallback()};
  image.src=imageSrc;
  if(typeof IntersectionObserver!=='undefined'){
   observer=new IntersectionObserver(items=>{
    isVisible=items[0]?.isIntersecting??true;
    stop();if(isVisible){render();start();}
   },{threshold:0.02});observer.observe(canvas);
  }
 }catch(error){stop();console.warn('HHBA Siri orb WebGL fallback:',error);fallback();}
 return {
  setPhase(value){active=value;stop();render();start();},
  destroy(){
   stopped=true;stop();observer?.disconnect();
   document.removeEventListener('visibilitychange',handleVisibility);
   mediaQuery?.removeEventListener?.('change',handleMotion);
   // Canvas context dies on unmount; do not force context loss or share state.
   if(gl){if(texture)gl.deleteTexture(texture);if(buffer)gl.deleteBuffer(buffer);if(program)gl.deleteProgram(program);}
  },
  webgl:!!gl
 };
}

