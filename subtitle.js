/* Small SRT/WebVTT parser shared by browser composer and Node tests. */
(function (root) {
  'use strict';
  function toSeconds(value) {
    const token=String(value||'').trim().split(/\s+/)[0].replace(',', '.');
    const parts=token.split(':');
    if(parts.length<2||parts.length>3)return NaN;
    const seconds=Number(parts.pop());
    const minutes=Number(parts.pop());
    const hours=parts.length?Number(parts.pop()):0;
    if(!Number.isFinite(seconds)||!Number.isFinite(minutes)||!Number.isFinite(hours))return NaN;
    return hours*3600+minutes*60+seconds;
  }
  function parse(text) {
    const lines=String(text||'').replace(/^\uFEFF/,'').replace(/\r/g,'').split('\n');
    const cues=[];
    for(let i=0;i<lines.length;i++){
      const arrow=lines[i].indexOf('-->');
      if(arrow<0)continue;
      const start=toSeconds(lines[i].slice(0,arrow));
      const end=toSeconds(lines[i].slice(arrow+3));
      if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)continue;
      const parts=[];
      for(let j=i+1;j<lines.length&&lines[j].trim();j++){
        const line=lines[j].trim();
        if(!/^\d+$/.test(line)&&!/^WEBVTT$/i.test(line))parts.push(line);
      }
      const cueText=parts.join(' ').replace(/<[^>]*>/g,'').replace(/&nbsp;/g,' ').trim();
      if(cueText)cues.push({start,end,text:cueText.slice(0,1000)});
    }
    return cues.sort((a,b)=>a.start-b.start);
  }
  const api={parse,toSeconds};
  root.SunoSubtitleTools=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
