import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import { generateKeyPairSync, createHash } from 'node:crypto';
import worker from '../workers/topwar-data/worker.js';

const require = createRequire(import.meta.url);
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = process.env.TOPWAR_INVESTIGATOR_ROOT;
if (!root) throw Error('Set TOPWAR_INVESTIGATOR_ROOT to the investigator checkout.');
const origin = process.env.CHARACTER_UI_ORIGIN || 'http://127.0.0.1:5678';
const data = process.argv[2] ? JSON.parse((await fs.readFile(process.argv[2], 'utf8')).replace(/^\uFEFF/, '')) : {schemaVersion:'test',account:{nickname:'검증 계정'},heroes:{items:[]},inventory:{items:[]}};
const pair = generateKeyPairSync('rsa', {modulusLength: 3072}), spki = pair.publicKey.export({type:'spki',format:'der'});
const kid = createHash('sha256').update(spki).digest('hex').slice(0,24);
const env = {ALLOWED_ORIGINS: origin, CHARACTER_FILE_KEYS: JSON.stringify({active:kid,keys:[{kid,spki:spki.toString('base64'),pkcs8:pair.privateKey.export({type:'pkcs8',format:'der'}).toString('base64')}]})};
const browser = await chromium.launch({headless:true,...(process.env.CHARACTER_TEST_BROWSER ? {executablePath:process.env.CHARACTER_TEST_BROWSER} : {})});
try {
    const page = await browser.newPage({viewport:{width:1360,height:980}}), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', async route => {
        const r = route.request();
        if (r.url().includes('/character-files/')) {
            const headers = new Headers(r.headers()); headers.set('Origin', origin);
            const response = await worker.fetch(new Request(r.url(), {method:r.method(),headers,...(['POST','PUT'].includes(r.method())?{body:r.postDataBuffer()}: {})}), env, {});
            return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
        }
        if (r.url().startsWith(origin)) return route.continue();
        return route.abort();
    });
    await page.goto(origin + '/ko/account/survey', {waitUntil:'domcontentloaded'});
    await page.getByRole('heading', {name:'캐릭터 조사 결과',exact:true}).waitFor();
    await page.addScriptTag({content:await fs.readFile(root+'/information/result-export.js','utf8')});
    await page.addScriptTag({content:await fs.readFile(root+'/information/character-file.js','utf8')});
    const encoded = await page.evaluate(async data => {
        const parts=[];
        await window.TOPWAR_CHARACTER_FILE.save(data,{picker:async()=>({createWritable:async()=>({write:async b=>parts.push(b),close:async()=>{}})})});
        return await new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(new Blob(parts));});
    },data);
    const bytes = Buffer.from(encoded,'base64');
    await page.locator('input[type=file]').setInputFiles({name:'test.twchar',mimeType:'application/octet-stream',buffer:bytes});
    await page.locator('.cf-account').waitFor({timeout:90000});
    for (const name of ['부대','영웅','동물','메카·HT','군진','외관','아이템']) {
        await page.getByRole('button',{name,exact:true}).click();
        if (await page.evaluate(()=>document.body.scrollWidth>innerWidth)) errors.push('desktop overflow: '+name);
    }
    await page.getByRole('button',{name:'동물',exact:true}).click();
    await fs.mkdir('.secrets',{recursive:true});
    await page.screenshot({path:'.secrets/character-file-desktop.png',fullPage:true});
    await page.setViewportSize({width:390,height:844});
    for (const name of ['부대','동물','메카·HT','외관','아이템']) {
        await page.getByRole('button',{name,exact:true}).click();
        if (await page.evaluate(()=>document.body.scrollWidth>innerWidth)) errors.push('mobile overflow: '+name);
    }
    await page.getByRole('button',{name:'메카·HT',exact:true}).click();
    await page.screenshot({path:'.secrets/character-file-mobile.png',fullPage:true});
    await page.getByRole('button',{name:'닫기',exact:true}).click();
    if (await page.locator('.cf-account').count()) errors.push('close retained account');
    await page.locator('input[type=file]').setInputFiles({name:'raw.json',mimeType:'application/json',buffer:Buffer.from('{}')});
    await page.getByRole('alert').waitFor();
    if (await page.locator('.cf-account').count()) errors.push('plaintext accepted');
    console.log(JSON.stringify({encryptedBytes:bytes.length,errors}));
    if (errors.length) process.exitCode=1;
} finally {await browser.close();}
