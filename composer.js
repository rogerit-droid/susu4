/* Browser-side multi-scene MV composer. Rendering stays on the user's device. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const audioInput=$('mvAudio'), sceneInput=$('mvScenes'), canvas=$('mvCanvas');
  if(!audioInput||!sceneInput||!canvas) return;
  const ctx=canvas.getContext('2d'), status=$('mvStatus'), download=$('mvDownload');
  const sceneList=$('mvSceneList'), subtitleInput=$('mvSubtitleFile');
  let scenes=[], audioUrl=null, outputUrl=null, subtitleCues=[], renderBusy=false;
  let subtitleName='';
  const audio=new Audio(); audio.preload='auto';

  const setStatus=s=>{status.textContent=s;};
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const dimensions=()=>{
    const q=$('mvQuality').value,r=$('mvRatio').value;
    if(r==='9:16') return q==='1080'?[1080,1920]:[720,1280];
    if(r==='1:1') return q==='1080'?[1080,1080]:[720,720];
    return q==='1080'?[1920,1080]:[1280,720];
  };
  function resizeCanvas(){const [w,h]=dimensions();canvas.width=w;canvas.height=h;drawFrame(0);}
  function fitMedia(media){
    const w=canvas.width,h=canvas.height,mw=media.videoWidth||media.naturalWidth||media.width,mh=media.videoHeight||media.naturalHeight||media.height;
    if(!mw||!mh)return;
    const scale=Math.max(w/mw,h/mh),iw=mw*scale,ih=mh*scale;
    ctx.drawImage(media,(w-iw)/2,(h-ih)/2,iw,ih);
  }
  function fallbackCues(duration){
    if(subtitleCues.length)return subtitleCues;
    const lines=$('mvLyrics').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    if(!lines.length||!duration)return [];
    const slice=duration/lines.length;
    return lines.map((text,i)=>({start:i*slice,end:(i+1)*slice,text}));
  }
  function activeCaption(time,duration){
    const cues=fallbackCues(duration);
    return cues.find(c=>time>=c.start&&time<c.end)?.text||'';
  }
  function drawCaption(text){
    if(!text)return;
    const w=canvas.width,h=canvas.height,font=Math.max(22,Math.round(w*.026));
    ctx.save();ctx.font='600 '+font+'px Arial, sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
    const maxWidth=w*.86,words=text.split(/\s+/),lines=[];let line='';
    for(const word of words){const test=line?line+' '+word:word;if(ctx.measureText(test).width>maxWidth&&line){lines.push(line);line=word;}else line=test;}
    if(line)lines.push(line);
    const visible=lines.slice(-3),lineHeight=font*1.25,pad=font*.65,boxH=visible.length*lineHeight+pad*2;
    const y=h*.84,boxY=y-boxH/2;
    ctx.fillStyle='rgba(0,0,0,.58)';ctx.fillRect(w*.055,boxY,w*.89,boxH);
    ctx.fillStyle='#fff';ctx.shadowColor='#000';ctx.shadowBlur=5;
    visible.forEach((l,i)=>ctx.fillText(l,w/2,boxY+pad+lineHeight*(i+.5),maxWidth));
    ctx.restore();
  }
  function timelineAt(time){
    let cursor=0;
    for(let i=0;i<scenes.length;i++){
      const end=cursor+Math.max(.1,Number(scenes[i].duration)||.1);
      if(time<end)return {scene:scenes[i],index:i,offset:time-cursor,start:cursor};
      cursor=end;
    }
    const last=scenes[scenes.length-1];
    return last?{scene:last,index:scenes.length-1,offset:Math.max(0,time-cursor+Number(last.duration||0)),start:Math.max(0,cursor-Number(last.duration||0))}:null;
  }
  function drawFrame(time){
    const w=canvas.width,h=canvas.height;
    ctx.fillStyle='#080811';ctx.fillRect(0,0,w,h);
    const found=timelineAt(time);
    if(found){
      const media=found.scene.media;
      if(found.scene.type==='video'&&media.readyState>=2)fitMedia(media);
      else if(found.scene.type==='image')fitMedia(media);
    }
    const shade=ctx.createLinearGradient(0,h*.55,0,h);
    shade.addColorStop(0,'rgba(0,0,0,0)');shade.addColorStop(1,'rgba(0,0,0,.64)');
    ctx.fillStyle=shade;ctx.fillRect(0,0,w,h);
    const title=$('mvTitle').value.trim();
    if(title){ctx.save();ctx.textAlign='center';ctx.fillStyle='#fff';ctx.font='700 '+Math.round(w*.035)+'px Arial';ctx.shadowColor='#000';ctx.shadowBlur=18;ctx.fillText(title,w/2,h*.12,w*.84);ctx.restore();}
    const duration=Number.isFinite(audio.duration)?audio.duration:0;
    drawCaption(activeCaption(time,duration));
    ctx.fillStyle='rgba(255,255,255,.55)';ctx.font=Math.max(14,Math.round(w*.009))+'px Arial';ctx.textAlign='right';
    ctx.fillText('Suno Like Studio',w-24,h-22);
  }
  function revokeScene(scene){if(scene.media&&scene.type==='video'){scene.media.pause();scene.media.removeAttribute('src');scene.media.load();}if(scene.url)URL.revokeObjectURL(scene.url);}
  function renderSceneList(){
    if(!sceneList)return;
    sceneList.replaceChildren();
    if(!scenes.length){const p=document.createElement('p');p.className='muted';p.textContent='Chưa có phân cảnh. Thêm ảnh hoặc clip video bên trên.';sceneList.appendChild(p);return;}
    scenes.forEach((scene,index)=>{
      const row=document.createElement('div');row.className='scene-row';
      row.style.cssText='display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:9px;border:1px solid rgba(255,255,255,.12);border-radius:10px;margin:6px 0';
      const label=document.createElement('div');label.style.cssText='flex:1;min-width:130px';
      label.innerHTML='<strong>'+(index+1)+'. '+esc(scene.file.name)+'</strong><div class="muted">'+(scene.type==='video'?'Clip video':'Ảnh tĩnh')+'</div>';
      const duration=document.createElement('input');duration.type='number';duration.min='0.5';duration.step='0.5';duration.value=String(Math.round(scene.duration*10)/10);duration.title='Thời lượng phân cảnh (giây)';duration.setAttribute('aria-label','Thời lượng phân cảnh '+(index+1));duration.style.width='86px';
      duration.addEventListener('change',()=>{scene.duration=Math.max(.5,Math.min(600,Number(duration.value)||.5));duration.value=scene.duration;drawFrame(0);});
      const up=document.createElement('button');up.type='button';up.className='btn-secondary';up.textContent='↑';up.title='Di chuyển lên';up.disabled=index===0;up.addEventListener('click',()=>moveScene(index,-1));
      const down=document.createElement('button');down.type='button';down.className='btn-secondary';down.textContent='↓';down.title='Di chuyển xuống';down.disabled=index===scenes.length-1;down.addEventListener('click',()=>moveScene(index,1));
      const remove=document.createElement('button');remove.type='button';remove.className='btn-secondary';remove.textContent='Xóa';remove.addEventListener('click',()=>{revokeScene(scene);scenes.splice(index,1);renderSceneList();drawFrame(0);});
      const sec=document.createElement('span');sec.className='muted';sec.textContent='giây';
      row.append(label,duration,sec,up,down,remove);sceneList.appendChild(row);
    });
    const total=scenes.reduce((sum,s)=>sum+Number(s.duration||0),0);
    const note=document.createElement('p');note.className='muted';note.textContent='Tổng timeline: '+total.toFixed(1)+' giây · '+scenes.length+' phân cảnh';sceneList.appendChild(note);
  }
  function moveScene(index,delta){const target=index+delta;if(target<0||target>=scenes.length)return;const item=scenes.splice(index,1)[0];scenes.splice(target,0,item);renderSceneList();drawFrame(0);}
  async function addScenes(files){
    for(const file of Array.from(files||[])){
      if(!file.type.startsWith('image/')&&!file.type.startsWith('video/'))continue;
      const url=URL.createObjectURL(file);
      if(file.type.startsWith('image/')){
        const im=new Image();im.src=url;
        try{await im.decode();scenes.push({file,type:'image',url,media:im,duration:6});}
        catch{URL.revokeObjectURL(url);setStatus('Bỏ qua ảnh không đọc được: '+file.name);}
      }else{
        const video=document.createElement('video');video.preload='metadata';video.muted=true;video.playsInline=true;video.loop=true;video.src=url;
        try{
          await new Promise((resolve,reject)=>{video.onloadedmetadata=resolve;video.onerror=()=>reject(new Error('Không đọc được clip'));});
          scenes.push({file,type:'video',url,media:video,duration:Math.max(.5,Math.min(600,Number.isFinite(video.duration)?video.duration:6))});
        }catch{URL.revokeObjectURL(url);setStatus('Bỏ qua video không đọc được: '+file.name);}
      }
    }
    renderSceneList();drawFrame(0);
    setStatus('Đã nạp '+scenes.length+' phân cảnh. Có thể đổi thời lượng và thứ tự trước khi render.');
  }
  audioInput.addEventListener('change',()=>{
    const file=audioInput.files&&audioInput.files[0];if(!file)return;
    if(audioUrl)URL.revokeObjectURL(audioUrl);audioUrl=URL.createObjectURL(file);audio.src=audioUrl;
    setStatus('Đã chọn nhạc: '+file.name);
  });
  sceneInput.addEventListener('change',async()=>{await addScenes(sceneInput.files);sceneInput.value='';});
  $('mvRatio').addEventListener('change',resizeCanvas);$('mvQuality').addEventListener('change',resizeCanvas);
  $('mvPreviewBtn').addEventListener('click',async()=>{
    if(!scenes.length){setStatus('Hãy thêm ít nhất một phân cảnh ảnh hoặc video.');return;}
    const first=scenes[0];if(first.type==='video'){first.media.currentTime=0;await first.media.play().catch(()=>{});}
    drawFrame(0);setStatus('Preview phân cảnh đầu tiên. Khi render, timeline sẽ tự chuyển cảnh theo thời lượng đã đặt.');
  });
  if(subtitleInput)subtitleInput.addEventListener('change',async()=>{
    const file=subtitleInput.files&&subtitleInput.files[0];if(!file)return;
    try{
      const parsed=window.SunoSubtitleTools?window.SunoSubtitleTools.parse(await file.text()):[];
      if(!parsed.length)throw new Error('Không tìm thấy cue phụ đề hợp lệ trong file SRT/VTT.');
      subtitleCues=parsed;subtitleName=file.name;setStatus('Đã nạp '+parsed.length+' cue phụ đề từ '+file.name+'.');
    }catch(e){subtitleCues=[];subtitleName='';setStatus(e.message||'Không đọc được phụ đề.');}
  });
  $('mvRenderBtn').addEventListener('click',render);
  function waitEvent(target,event){return new Promise((resolve,reject)=>{target.addEventListener(event,resolve,{once:true});target.addEventListener('error',()=>reject(new Error('Không thể đọc file nhạc.')),{once:true});});}
  async function render(){
    if(renderBusy)return;
    if(!audio.src){setStatus('Vui lòng chọn file nhạc trước.');return;}
    if(!scenes.length){setStatus('Vui lòng thêm ít nhất một phân cảnh ảnh hoặc video.');return;}
    if(!window.MediaRecorder||!canvas.captureStream){setStatus('Trình duyệt này chưa hỗ trợ ghi video canvas. Hãy dùng Chrome hoặc Edge mới.');return;}
    renderBusy=true;const btn=$('mvRenderBtn');btn.disabled=true;download.classList.add('hidden');
    try{
      resizeCanvas();if(audio.readyState<2)await waitEvent(audio,'loadedmetadata');
      const duration=Number.isFinite(audio.duration)?audio.duration:0;if(!duration)throw new Error('Không xác định được thời lượng audio.');
      if(audio.readyState<3)await waitEvent(audio,'canplay');
      const videoStream=canvas.captureStream(30),tracks=[...videoStream.getVideoTracks()];
      const audioStream=audio.captureStream?audio.captureStream():(audio.mozCaptureStream?audio.mozCaptureStream():null);
      if(audioStream)tracks.push(...audioStream.getAudioTracks());
      if(!tracks.some(t=>t.kind==='audio'))throw new Error('Trình duyệt không cấp audio track. Hãy dùng Chrome/Edge mới.');
      const stream=new MediaStream(tracks);
      const mime=['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
      if(!mime)throw new Error('Trình duyệt không hỗ trợ xuất WebM.');
      const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:8000000}),chunks=[];
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      const stopped=new Promise(resolve=>recorder.onstop=resolve);recorder.start(1000);
      audio.currentTime=0;await audio.play();let activeIndex=-1,startAt=0,lastProgress=-1;
      setStatus('Đang render '+scenes.length+' phân cảnh cùng nhạc'+(subtitleName?' và phụ đề '+subtitleName:'')+'…');
      await new Promise(resolve=>{
        let raf;
        const tick=()=>{
          const elapsed=audio.currentTime||0,found=timelineAt(elapsed);
          if(found&&found.index!==activeIndex){
            activeIndex=found.index;startAt=elapsed;
            scenes.forEach((s,i)=>{if(s.type==='video'){if(i===activeIndex){s.media.currentTime=0;s.media.play().catch(()=>{});}else s.media.pause();}});
          }
          drawFrame(elapsed);
          const progress=Math.min(100,Math.floor(elapsed/duration*100));
          if(progress!==lastProgress){lastProgress=progress;setStatus('Đang render video: '+progress+'% · '+elapsed.toFixed(1)+'/'+duration.toFixed(1)+' giây');}
          if(audio.ended||elapsed>=duration){cancelAnimationFrame(raf);resolve();}
          else raf=requestAnimationFrame(tick);
        };tick();
      });
      audio.pause();recorder.stop();await stopped;videoStream.getTracks().forEach(t=>t.stop());scenes.forEach(s=>{if(s.type==='video')s.media.pause();});
      const webm=new Blob(chunks,{type:'video/webm'});if(!webm.size)throw new Error('File WebM rỗng, trình duyệt đã dừng ghi.');
      setStatus('Render WebM hoàn tất ('+(webm.size/1048576).toFixed(1)+' MB). Đang thử chuyển MP4…');
      let finalBlob=webm,filename='suno-like-studio-mv.webm';
      try{finalBlob=await toMp4(webm);filename='suno-like-studio-mv.mp4';setStatus('Đã xuất MP4 H.264/AAC.');}
      catch(err){setStatus('MP4 chưa khả dụng; vẫn giữ file WebM để tải. Chi tiết: '+err.message);}
      if(outputUrl)URL.revokeObjectURL(outputUrl);outputUrl=URL.createObjectURL(finalBlob);
      download.href=outputUrl;download.download=filename;download.textContent='Tải '+filename.toUpperCase();download.classList.remove('hidden');
    }catch(e){setStatus('Không thể render: '+(e.message||e));}
    finally{btn.disabled=false;renderBusy=false;}
  }
  async function toMp4(webm){
    const {FFmpeg}=await import('https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.10/dist/esm/index.js');
    const {toBlobURL}=await import('https://cdn.jsdelivr.net/npm/@ffmpeg/util@0.12.1/dist/esm/index.js');
    const ff=new FFmpeg(),base='https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/umd';
    await ff.load({coreURL:await toBlobURL(base+'/ffmpeg-core.js','text/javascript'),wasmURL:await toBlobURL(base+'/ffmpeg-core.wasm','application/wasm')});
    await ff.writeFile('input.webm',new Uint8Array(await webm.arrayBuffer()));
    await ff.exec(['-i','input.webm','-c:v','libx264','-preset','ultrafast','-crf','23','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-movflags','+faststart','output.mp4']);
    const data=await ff.readFile('output.mp4');return new Blob([data.buffer],{type:'video/mp4'});
  }
  window.SunoMVComposer = {
    async addRemoteClip(url, name) {
      const response = await fetch(url, { mode: 'cors' });
      if (!response.ok) throw new Error('Không tải được clip từ provider (HTTP ' + response.status + ').');
      const blob = await response.blob();
      if (!blob.size) throw new Error('Provider trả file video rỗng.');
      const file = new File([blob], name || 'ai-video-clip.mp4', { type: blob.type || 'video/mp4' });
      await addScenes([file]);
      return true;
    }
  };
  resizeCanvas();renderSceneList();
})();