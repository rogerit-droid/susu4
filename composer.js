/* Browser-side MV composer. No paid API, no server rendering. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const audioInput = $('mvAudio'), imageInput = $('mvImages'), canvas = $('mvCanvas');
  if (!audioInput || !imageInput || !canvas) return;
  const ctx = canvas.getContext('2d');
  const status = $('mvStatus'), download = $('mvDownload');
  let images = [], audioUrl = null, outputUrl = null;
  const audio = new Audio(); audio.preload = 'auto';
  const setStatus = s => { status.textContent = s; };
  const dimensions = () => {
    const q = $('mvQuality').value, r = $('mvRatio').value;
    if (r === '9:16') return q === '1080' ? [1080,1920] : [720,1280];
    if (r === '1:1') return q === '1080' ? [1080,1080] : [720,720];
    return q === '1080' ? [1920,1080] : [1280,720];
  };
  function resizeCanvas(){ const [w,h]=dimensions(); canvas.width=w; canvas.height=h; drawFrame(0); }
  function drawFrame(t){
    const w=canvas.width,h=canvas.height; ctx.fillStyle='#080811';ctx.fillRect(0,0,w,h);
    if(images.length){
      const idx=Math.min(images.length-1,Math.floor(t/Math.max(1,audio.duration||images.length)*images.length));
      const im=images[idx]; const scale=Math.max(w/im.width,h/im.height); const iw=im.width*scale,ih=im.height*scale;
      const drift=Math.sin(t*.22)*w*.012; ctx.drawImage(im,(w-iw)/2+drift,(h-ih)/2,iw,ih);
    }
    const shade=ctx.createLinearGradient(0,h*.55,0,h);shade.addColorStop(0,'rgba(0,0,0,0)');shade.addColorStop(1,'rgba(0,0,0,.78)');ctx.fillStyle=shade;ctx.fillRect(0,0,w,h);
    const title=$('mvTitle').value.trim(); if(title){ctx.textAlign='center';ctx.fillStyle='#fff';ctx.font=`700 ${Math.round(w*.035)}px Arial`;ctx.shadowColor='#000';ctx.shadowBlur=18;ctx.fillText(title,w/2,h*.82,w*.84);ctx.shadowBlur=0;}
    const lines=$('mvLyrics').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    if(lines.length){const line=lines[Math.min(lines.length-1,Math.floor(t/Math.max(1,audio.duration||1)*lines.length))];ctx.textAlign='center';ctx.fillStyle='#fff';ctx.font=`600 ${Math.round(w*.022)}px Arial`;ctx.shadowColor='#000';ctx.shadowBlur=10;ctx.fillText(line,w/2,h*.9,w*.88);ctx.shadowBlur=0;}
    ctx.fillStyle='rgba(255,255,255,.55)';ctx.font=`${Math.max(14,Math.round(w*.009))}px Arial`;ctx.textAlign='right';ctx.fillText('Suno Like Studio',w-24,h-22);
  }
  audioInput.addEventListener('change',()=>{const f=audioInput.files[0];if(!f)return;if(audioUrl)URL.revokeObjectURL(audioUrl);audioUrl=URL.createObjectURL(f);audio.src=audioUrl;setStatus(`Đã chọn nhạc: ${f.name}`);});
  imageInput.addEventListener('change',async()=>{images=[];for(const f of Array.from(imageInput.files||[])){if(!f.type.startsWith('image/'))continue;const u=URL.createObjectURL(f);const im=new Image();im.src=u;await im.decode();images.push(im);}resizeCanvas();setStatus(`Đã tải ${images.length} hình ảnh.`);});
  $('mvRatio').addEventListener('change',resizeCanvas);$('mvQuality').addEventListener('change',resizeCanvas);
  $('mvPreviewBtn').addEventListener('click',()=>{if(!images.length){setStatus('Hãy chọn ít nhất một hình ảnh.');return;}drawFrame(0);setStatus('Đã cập nhật khung hình xem trước.');});
  $('mvRenderBtn').addEventListener('click',render);
  function waitEvent(target,event){return new Promise((resolve,reject)=>{target.addEventListener(event,resolve,{once:true});target.addEventListener('error',()=>reject(new Error('Không thể đọc file nhạc.')),{once:true});});}
  async function render(){
    if(!audio.src){setStatus('Vui lòng chọn file nhạc trước.');return;}if(!images.length){setStatus('Vui lòng chọn ít nhất một hình ảnh.');return;}
    if(!window.MediaRecorder||!canvas.captureStream){setStatus('Trình duyệt này chưa hỗ trợ ghi video canvas. Hãy dùng Chrome hoặc Edge mới.');return;}
    const btn=$('mvRenderBtn');btn.disabled=true;download.classList.add('hidden');
    try{
      resizeCanvas();if(audio.readyState<2)await waitEvent(audio,'loadedmetadata');
      const duration=Number.isFinite(audio.duration)?audio.duration:0;if(!duration)throw new Error('Không xác định được thời lượng audio.');
      const videoStream=canvas.captureStream(30);let tracks=[...videoStream.getVideoTracks()];
      if(audio.captureStream){const astream=audio.captureStream();tracks=tracks.concat(astream.getAudioTracks());}
      const stream=new MediaStream(tracks);const mime=['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
      if(!mime)throw new Error('Trình duyệt không hỗ trợ xuất WebM.');
      const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:8000000});const chunks=[];
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      const stopped=new Promise(resolve=>recorder.onstop=resolve);recorder.start(1000);
      audio.currentTime=0;await audio.play();setStatus('Đang render video 1080p trên thiết bị…');
      await new Promise(resolve=>{let raf;const tick=()=>{drawFrame(audio.currentTime||0);if(audio.ended||audio.currentTime>=duration){cancelAnimationFrame(raf);resolve();}else raf=requestAnimationFrame(tick);};tick();});
      audio.pause();recorder.stop();await stopped;videoStream.getTracks().forEach(t=>t.stop());
      const webm=new Blob(chunks,{type:'video/webm'});setStatus(`Render WebM hoàn tất (${(webm.size/1048576).toFixed(1)} MB). Đang thử chuyển MP4…`);
      let finalBlob=webm,filename='suno-like-studio-mv.webm';
      try{finalBlob=await toMp4(webm);filename='suno-like-studio-mv.mp4';setStatus('Đã xuất MP4 H.264/AAC.');}
      catch(err){setStatus('MP4 chưa khả dụng trong trình duyệt này; đã tạo WebM để không mất kết quả. Chi tiết: '+err.message);}
      if(outputUrl)URL.revokeObjectURL(outputUrl);outputUrl=URL.createObjectURL(finalBlob);download.href=outputUrl;download.download=filename;download.textContent='Tải '+filename.toUpperCase();download.classList.remove('hidden');
    }catch(e){setStatus('Không thể render: '+(e.message||e));}
    finally{btn.disabled=false;}
  }
  async function toMp4(webm){
    const {FFmpeg}=await import('https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.10/dist/esm/index.js');
    const {toBlobURL}=await import('https://cdn.jsdelivr.net/npm/@ffmpeg/util@0.12.1/dist/esm/index.js');
    const ff=new FFmpeg();const base='https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/umd';
    await ff.load({coreURL:await toBlobURL(base+'/ffmpeg-core.js','text/javascript'),wasmURL:await toBlobURL(base+'/ffmpeg-core.wasm','application/wasm')});
    await ff.writeFile('input.webm',new Uint8Array(await webm.arrayBuffer()));
    await ff.exec(['-i','input.webm','-c:v','libx264','-preset','ultrafast','-crf','23','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-movflags','+faststart','output.mp4']);
    const data=await ff.readFile('output.mp4');return new Blob([data.buffer],{type:'video/mp4'});
  }
  resizeCanvas();
})();
