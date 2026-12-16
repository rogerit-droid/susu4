const test=require('node:test');
const assert=require('node:assert/strict');
const {
  proxyGenerate,
  proxyStatus,
  parseSse,
  makeGradioInput,
  gradioFileFromResult
}=require('../api/_lib/provider');

function responseMock(){
  return {
    statusCode:200,
    headers:{},
    body:null,
    status(code){this.statusCode=code;return this;},
    setHeader(name,value){this.headers[name]=value;return this;},
    send(value){this.body=typeof value==='string'?JSON.parse(value):value;return this;}
  };
}
const original={
  fetch:global.fetch,
  url:process.env.ACESTEP_API_URL,
  protocol:process.env.ACESTEP_API_PROTOCOL,
  token:process.env.HF_TOKEN,
  key:process.env.ACESTEP_API_KEY,
  serviceKey:process.env.SUPABASE_SERVICE_ROLE_KEY
};
test.afterEach(()=>{
  global.fetch=original.fetch;
  for(const [key,value] of Object.entries({
    ACESTEP_API_URL:original.url,
    ACESTEP_API_PROTOCOL:original.protocol,
    HF_TOKEN:original.token,
    ACESTEP_API_KEY:original.key,
    SUPABASE_SERVICE_ROLE_KEY:original.serviceKey
  })){
    if(value===undefined)delete process.env[key];else process.env[key]=value;
  }
});

test('maps Studio fields to Gradio Space inputs and preserves long Vietnamese lyrics',()=>{
  const input=makeGradioInput({
    prompt:'Dòng lời tiếng Việt '.repeat(120),
    style:'acoustic, ballad, lofi',
    lyrics:'',
    duration:180,
    vocal_language:'vi',
    vocal:'female',
    instrumental:false
  });
  assert.equal(input.data.length,6);
  assert.equal(input.data[0],'acoustic, ballad, lofi, female lead vocal');
  assert.equal(input.data[1],'');
  assert.equal(input.data[2],'Dòng lời tiếng Việt '.repeat(120).trim());
  assert.equal(input.data[3],180);
  assert.equal(input.data[4],'vi');
  assert.equal(input.data[5],false);
  assert.equal(input.promptRoutedToLyrics,true);
});

test('keeps normal prompt, style and lyrics in the exact six-input Gradio order',()=>{
  const input=makeGradioInput({
    prompt:'Vietnamese acoustic ballad',
    style:'piano, female vocal',
    lyrics:'Mưa qua hiên nhà',
    duration:20,
    vocal_language:'vi',
    vocal:'female',
    instrumental:false
  });
  assert.deepEqual(input.data,[
    'Vietnamese acoustic ballad',
    'piano, female vocal, female lead vocal',
    'Mưa qua hiên nhà',
    20,
    'vi',
    false
  ]);
});

test('parses Gradio Server-Sent Events and extracts the MP3 FileData output',()=>{
  const events=parseSse(
    'event: status\n' +
    'data: {"msg":"process_starts"}\n\n' +
    'event: complete\n' +
    'data: [{"path":"/tmp/gradio/result.mp3","url":"/gradio_api/file=/tmp/gradio/result.mp3","orig_name":"result.mp3","mime_type":"audio/mpeg"},{"actual_duration_seconds":21.4}]\n\n'
  );
  assert.equal(events.length,2);
  assert.equal(events[1].event,'complete');
  const output=gradioFileFromResult(events[1].data);
  assert.equal(output.file.orig_name,'result.mp3');
  assert.equal(output.metadata.actual_duration_seconds,21.4);
});

test('submits to the private Gradio endpoint with the HF token only in server-side headers',async()=>{
  const calls=[];
  global.fetch=async(url,options)=>{
    calls.push({url:String(url),options});
    return {
      ok:true,status:200,
      text:async()=>JSON.stringify({event_id:'evt-abc-123'})
    };
  };
  const res=responseMock();
  await proxyGenerate(
    {method:'POST',body:{
      prompt:'Vietnamese ballad',
      style:'acoustic',
      lyrics:'Đêm nay trăng sáng',
      duration:20,
      vocal:'female',
      instrumental:false
    }},
    res,
    'music',
    {
      env:{
        url:'https://private-ace-step.hf.space',
        protocol:'gradio',
        token:'hf_server_side_test_token'
      },
      wrapJob:id=>'signed:'+id
    }
  );

  assert.equal(res.statusCode,202);
  assert.equal(res.body.job_id,'signed:evt-abc-123');
  assert.equal(calls[0].url,'https://private-ace-step.hf.space/gradio_api/call/generate');
  assert.equal(calls[0].options.headers.Authorization,undefined);
  assert.equal(calls[0].options.headers['X-HF-Authorization'],'Bearer hf_server_side_test_token');
  const submitted=JSON.parse(calls[0].options.body);
  assert.deepEqual(submitted.data,[
    'Vietnamese ballad',
    'acoustic, female lead vocal',
    'Đêm nay trăng sáng',
    20,
    'vi',
    false
  ]);
  assert.equal(JSON.stringify(res.body).includes('hf_server_side_test_token'),false);
});

test('polls Gradio SSE, resolves the MP3 URL, and lets the API sign the media link',async()=>{
  process.env.ACESTEP_API_URL='https://private-ace-step.hf.space';
  process.env.ACESTEP_API_PROTOCOL='gradio';
  process.env.HF_TOKEN='hf_preview_read_token';
  let captured;
  global.fetch=async(url,options)=>{
    captured={url:String(url),options};
    return {
      ok:true,status:200,
      text:async()=>[
        'event: status',
        'data: {"msg":"process_starts"}',
        '',
        'event: complete',
        'data: [{"path":"/tmp/gradio/song.mp3","url":"/gradio_api/file=/tmp/gradio/song.mp3","orig_name":"song.mp3","mime_type":"audio/mpeg"},{"actual_duration_seconds":22.25}]',
        ''
      ].join('\n')
    };
  };
  const res=responseMock();
  await proxyStatus(
    {method:'GET',query:{kind:'music',jobId:'evt-1'},upstreamJobId:'evt-1'},
    res,
    {wrapMediaUrl:url=>'/api/music/download?media='+encodeURIComponent(url)}
  );

  assert.equal(captured.url,'https://private-ace-step.hf.space/gradio_api/call/generate/evt-1');
  assert.equal(captured.options.headers.Authorization,undefined);
  assert.equal(captured.options.headers['X-HF-Authorization'],'Bearer hf_preview_read_token');
  assert.equal(res.statusCode,200);
  assert.equal(res.body.status,'completed');
  assert.match(res.body.url,/^\/api\/music\/download\?/);
  assert.equal(res.body.metadata.actual_duration_seconds,22.25);
  assert.equal(res.body.format,'mp3');
});

test('Gradio failure SSE is returned as a failed job, not a fake completed result',async()=>{
  process.env.ACESTEP_API_URL='https://private-ace-step.hf.space';
  process.env.ACESTEP_API_PROTOCOL='gradio';
  global.fetch=async()=>({
    ok:true,status:200,
    text:async()=>'event: error\ndata: "GPU quota exceeded"\n\n'
  });
  const res=responseMock();
  await proxyStatus(
    {method:'GET',query:{kind:'music',jobId:'evt-failed'},upstreamJobId:'evt-failed'},
    res
  );
  assert.equal(res.statusCode,200);
  assert.equal(res.body.status,'failed');
  assert.match(res.body.error,/quota exceeded/i);
});

test('private ACE-Step Space scaffold pins MIT source and requests only ZeroGPU',()=>{
  const fs=require('node:fs');
  const path=require('node:path');
  const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
  const app=read('hf-space-acestep/app.py');
  const deploy=read('hf-space-acestep/deploy_space.py');
  const readme=read('hf-space-acestep/README.md');
  assert.match(app,/@spaces\.GPU\(duration=180\)/);
  assert.match(app,/GenerationConfig\([\s\S]*audio_format="mp3"/);
  assert.match(app,/vocal_language=language/);
  assert.match(app,/actual_duration_seconds/);
  assert.match(deploy,/private=True/);
  assert.match(deploy,/space_hardware="zero-a10g"/);
  assert.match(deploy,/api\.update_repo_settings/);
  assert.match(deploy,/hardware="zero-a10g"/);
  assert.doesNotMatch(deploy,/hf_[A-Za-z0-9]{20,}/);
  assert.match(readme,/ACE-Step 1\.5/);
  const requirements=read('hf-space-acestep/requirements.txt');
  assert.match(readme,/python_version: "3\.12"/);
  assert.doesNotMatch(requirements,/^\s*(spaces|gradio|huggingface[-_]hub)\s*(?:[<=>~!]|$)/mi);
});
