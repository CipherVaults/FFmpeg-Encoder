'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const os=require('node:os');
const fs=require('node:fs/promises');
const path=require('node:path');
const {LanguageSettings,validateLanguageRequest}=require('../src/language-settings.cjs');

async function fixture(t){
  const owner=await fs.realpath(process.env.FFMPEG_LOCALE_TEST_ROOT||os.tmpdir());
  const directory=await fs.mkdtemp(path.join(owner,'ffmpeg-language-'));
  t.after(async()=>{
    assert.equal(path.dirname(await fs.realpath(directory)),owner);
    await fs.rm(directory,{recursive:true,force:true});
  });
  return directory;
}

test('writes are durable and separate from existing theme preference',async t=>{
  const directory=await fixture(t);
  const theme=path.join(directory,'appearance-v1');
  await fs.mkdir(theme);
  const themeFile=path.join(theme,'settings.json');
  await fs.writeFile(themeFile,'{"theme":"dark"}');
  const settings=new LanguageSettings({directory});
  assert.equal((await settings.load()).language,'en');
  const a=settings.set({language:'ar'});
  const b=settings.set({language:'pt-BR'});
  settings.closeAdmission();
  assert.throws(()=>settings.set({language:'ja'}),{code:'LANGUAGE_CLOSED'});
  assert.equal((await a).language,'ar');
  assert.equal((await b).language,'pt-BR');
  assert.equal((await settings.flush()).language,'pt-BR');
  const recovered=await new LanguageSettings({directory}).load();
  assert.deepEqual(recovered.persistence,{state:'saved',persisted:true});
  assert.equal(recovered.language,'pt-BR');
  assert.equal(await fs.readFile(themeFile,'utf8'),'{"theme":"dark"}');
});

test('invalid or externally replaced saved bytes are preserved while a session choice remains available',async t=>{
  const directory=await fixture(t);
  const settings=new LanguageSettings({directory});
  await settings.set({language:'ja'});
  await fs.writeFile(settings.filename,'corrupt or replaced');
  const changed=await settings.set({language:'es'});
  assert.equal(changed.language,'es');
  assert.equal(changed.persistence.persisted,false);
  assert.equal(await fs.readFile(settings.filename,'utf8'),'corrupt or replaced');
  const reopen=new LanguageSettings({directory});
  assert.equal((await reopen.load()).language,'en');
  assert.equal((await reopen.set({language:'fr'})).persistence.persisted,false);
  assert.equal(await fs.readFile(settings.filename,'utf8'),'corrupt or replaced');
});

test('request accepts only an exact enumerated language data property',()=>{
  assert.equal(validateLanguageRequest({language:'zh-CN'}),'zh-CN');
  assert.throws(()=>validateLanguageRequest({language:'es-MX'}),{code:'INVALID_LANGUAGE'});
  assert.throws(()=>validateLanguageRequest({language:'en',theme:'dark'}),{code:'INVALID_LANGUAGE'});
  assert.throws(()=>validateLanguageRequest({get language(){throw Error('getter executed');}}),{code:'INVALID_LANGUAGE'});
});

