const test=require('node:test');
const assert=require('node:assert/strict');
const {parse,toSeconds}=require('../subtitle');

test('SRT subtitles parse cue timings and multiline text',()=>{
  const cues=parse('1\n00:00:01,250 --> 00:00:03,500\nXin chào\nthế giới\n\n2\n00:00:04,000 --> 00:00:05,000\nTạm biệt');
  assert.equal(cues.length,2);
  assert.deepEqual(cues[0],{start:1.25,end:3.5,text:'Xin chào thế giới'});
  assert.equal(cues[1].text,'Tạm biệt');
});

test('WebVTT settings and fractional timestamp are accepted',()=>{
  const cues=parse('WEBVTT\n\n00:01.500 --> 00:03.250 align:start\n<c.vocal>Đêm nay</c>\n\n00:04.000 --> 00:06.000\nÁnh trăng');
  assert.equal(cues.length,2);
  assert.deepEqual(cues[0],{start:1.5,end:3.25,text:'Đêm nay'});
});

test('Invalid, empty and reversed subtitle cues are ignored',()=>{
  assert.deepEqual(parse('00:00:03,000 --> 00:00:02,000\nSai\n\nabc --> 00:00:04,000\nBad'),[]);
  assert.equal(toSeconds('00:02:10.125'),130.125);
});

test('MV Composer exposes multiple image/video scenes and timed subtitle support',()=>{
  const fs=require('node:fs');
  const html=fs.readFileSync(require('node:path').join(__dirname,'..','index.html'),'utf8');
  const composer=fs.readFileSync(require('node:path').join(__dirname,'..','composer.js'),'utf8');
  assert.match(html,/id="mvScenes"[^>]*multiple/);
  assert.match(html,/id="mvSubtitleFile"/);
  assert.match(composer,/sceneInput\.addEventListener/);
  assert.match(composer,/timelineAt/);
  assert.match(composer,/SunoSubtitleTools/);
});
