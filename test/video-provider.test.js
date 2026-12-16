const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

test('Video Studio exposes a direct free LTX-2.3 ZeroGPU provider',()=>{
  const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
  const app=fs.readFileSync(path.join(__dirname,'..','app.js'),'utf8');
  const composer=fs.readFileSync(path.join(__dirname,'..','composer.js'),'utf8');
  assert.match(html,/id="hfLtxGenerateBtn"/);
  assert.match(html,/id="hfLtxImage"/);
  assert.match(app,/Client\.connect\('Lightricks\/LTX-2-3'/);
  assert.match(app,/client\.submit\(endpoint/);
  assert.match(app,/handle_file\(imageFile\)/);
  assert.match(composer,/addRemoteClip\(url, name\)/);
});
