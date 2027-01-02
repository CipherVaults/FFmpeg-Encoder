'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const catalog=require('../ui/locale-catalog.js');
const fresh=()=>{delete require.cache[require.resolve('../ui/locale.js')];return require('../ui/locale.js');};

test('eight language choices share source keys and preserve raw interpolation', async()=>{
  const locale=fresh();
  assert.deepEqual(locale.languages.map(item=>item.code),['en','ar','es','fr','de','pt-BR','zh-CN','ja']);
  assert.deepEqual(locale.languages.filter(item=>item.dir==='rtl').map(item=>item.code),['ar']);
  for(const choice of locale.languages){
    await locale.setLanguage(choice.code);
    const speed = ['es', 'fr', 'de', 'pt-BR'].includes(choice.code) ? '1,50' : '1.50';
    assert.equal(locale.displayDecimal('1.50'), speed);
    assert.equal(locale.displayDecimal('shot.01.mov'), 'shot.01.mov');
    // The result column measures saved or added bytes. The folder button performs an action.
    assert.ok(catalog.messages[choice.code].Difference);
    assert.notEqual(locale.t('Difference'),locale.t('Change'));
    assert.equal(locale.displayDecimal('01:02.750'), '01:02.750');
    assert.deepEqual(Object.keys(catalog.messages[choice.code]),Object.keys(catalog.messages.en));
    assert.ok(Object.values(catalog.messages[choice.code]).every(value=>typeof value==='string'&&value.length>0));
    const raw='C:\\Videos\\ملف {total} 日本語.mkv';
    assert.equal(locale.t(raw),raw);
    assert.equal(locale.isolate(raw),'\u2068'+raw+'\u2069');
    assert.ok(locale.t('File {current} of {total}',{current:raw,total:2}).includes(raw));
    assert.notEqual(locale.t('Start Encode'),choice.code==='en'?'': 'Start Encode');
  }
});

test('Arabic digits and locale decimals normalize only at the input boundary', async()=>{
  const locale=fresh();
  assert.equal(locale.normalizeDecimal(' 1.23 '),'1.23');
  assert.equal(locale.normalizeDecimal('1e3'),null);
  assert.equal(locale.normalizeDecimal('1,23'),null);
  await locale.setLanguage('ar');
  assert.equal(locale.normalizeDecimal('١٢٫٥'),'12.5');
  assert.equal(locale.normalizeDecimal('۱۲٫۵'),'12.5');
  assert.equal(locale.normalizeDecimal('١٬٢٣٤٫٥'),null);
  assert.equal(locale.normalizeTimestamp('٠١:٠٢:٠٣٫٤٥٦'),'01:02:03.456');
  await locale.setLanguage('de');
  assert.equal(locale.normalizeDecimal('1,25'),'1.25');
  assert.equal(locale.normalizeTimestamp('01:02:03,456'),'01:02:03.456');
  assert.equal(locale.normalizeDecimal('1.234,50'),null);
});

test('static translation leaves raw output, app mutations, and DOM control values intact', async()=>{
  const locale=fresh();
  const root={lang:'en',dir:'ltr'};
  const attrs=new Map([['aria-label','Start Encode'],['title','Preview cat.mkv']]);
  const option={value:'preset-native',dir:'ltr',isConnected:true,closest:()=>null,hasAttribute:name=>attrs.has(name),
    getAttribute:name=>attrs.get(name),setAttribute:(name,value)=>attrs.set(name,value)};
  const label={nodeValue:' Start Encode ',isConnected:true,parentElement:option};
  const raw={nodeValue:'Start Encode',isConnected:true,parentElement:{closest:()=>({})}};
  const rawContainer={dir:'auto'};
  const doc={documentElement:root,createTreeWalker:()=>{
    const nodes=[label,raw];
    return {nextNode:()=>nodes.shift()};
  },querySelectorAll:selector=>selector.startsWith('[')?[option]:[rawContainer]};
  locale.mount(doc);
  await locale.setLanguage('ar');
  assert.equal(root.dir,'rtl');
  assert.equal(label.nodeValue,' بدء الترميز ');
  assert.equal(attrs.get('aria-label'),'بدء الترميز');
  assert.equal(option.value,'preset-native');
  assert.equal(attrs.get('title'),'Preview cat.mkv');
  assert.equal(raw.nodeValue,'Start Encode');
  assert.equal(rawContainer.dir,'ltr');
  label.nodeValue='Now authored by the renderer';
  await locale.setLanguage('fr');
  assert.equal(label.nodeValue,'Now authored by the renderer');
  assert.equal(root.dir,'ltr');
  assert.equal(attrs.get('aria-label'),'Lancer l’encodage');
});

test('a slow language load/write never changes a newer choice', async()=>{
  const locale=fresh();
  const pending=[];
  let completeLoad;
  const load=locale.connect({load:()=>new Promise(resolve=>{completeLoad=resolve;}),
    save:language=>new Promise(resolve=>pending.push(()=>resolve({schema:1,language,persistence:{persisted:true}})))});
  const first=locale.setLanguage('ar');
  const second=locale.setLanguage('ja');
  completeLoad({schema:1,language:'en',persistence:{persisted:true}});
  await load;
  pending[1]();
  await second;
  pending[0]();
  await first;
  assert.deepEqual(locale.snapshot(),{language:'ja',dir:'ltr',persisted:true});
  await locale.setLanguage('__proto__');
  assert.equal(locale.current(),'ja');
});


test('all authored translations preserve every template placeholder in every language', () => {
  const placeholders = source => [...new Set([...source.matchAll(/\{([A-Za-z][A-Za-z0-9_]*)\}/g)].map(match => match[1]))].sort();
  for (const [language,messages] of Object.entries(catalog.messages)) {
    for (const [key,translation] of Object.entries(messages)) {
      assert.deepEqual(placeholders(translation), placeholders(key), language + ': ' + key);
    }
  }
});


test('Archive Quality explains its purpose and moves hardware details into help in every language', async () => {
  const fs = require('node:fs/promises');
  const path = require('node:path');
  const html = await fs.readFile(path.join(__dirname, '../ui/index.html'), 'utf8');
  const purpose = /<p id="archive-tradeoff"[^>]*>([^<]+)<\/p>/.exec(html)[1];
  const hardware = /<p id="archive-help-text"[^>]*>([^<]+)<\/p>/.exec(html)[1];
  assert.match(purpose, /^Use this for recordings you plan to keep\./);
  assert.doesNotMatch(purpose, /NVIDIA/);
  const purposes = new Set(), qualifications = new Set();
  for (const translations of Object.values(catalog.messages)) {
    assert.match(translations[purpose], /CQ/);
    assert.match(translations[hardware], /NVIDIA.*Ada.*Blackwell/);
    purposes.add(translations[purpose]);
    qualifications.add(translations[hardware]);
  }
  assert.equal(purposes.size, 8);
  assert.equal(qualifications.size, 8);
});
