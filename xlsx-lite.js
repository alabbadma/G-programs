/* Lightweight XLSX reader for browser: reads shared strings + the required worksheet named البيانات التفصيلية. No external dependencies. */
(function(global){
  'use strict';
  const td = new TextDecoder('utf-8');
  function u16(v,o){return v.getUint16(o,true)}
  function u32(v,o){return v.getUint32(o,true)}
  function findEOCD(v){
    for(let i=v.byteLength-22;i>=Math.max(0,v.byteLength-65557);i--){if(u32(v,i)===0x06054b50)return i;}
    throw new Error('ملف XLSX غير صالح: لم يتم العثور على بنية ZIP.');
  }
  async function unzip(buffer){
    const v=new DataView(buffer), eocd=findEOCD(v), count=u16(v,eocd+10), cdOffset=u32(v,eocd+16);
    const files=new Map(); let p=cdOffset;
    for(let n=0;n<count;n++){
      if(u32(v,p)!==0x02014b50) throw new Error('بنية ZIP غير مدعومة.');
      const method=u16(v,p+10), csize=u32(v,p+20), usize=u32(v,p+24), nlen=u16(v,p+28), xlen=u16(v,p+30), clen=u16(v,p+32), loff=u32(v,p+42);
      const name=td.decode(new Uint8Array(buffer,p+46,nlen));
      if(u32(v,loff)!==0x04034b50) throw new Error('مدخل ZIP غير صالح.');
      const ln=u16(v,loff+26), lx=u16(v,loff+28), start=loff+30+ln+lx;
      const compressed=new Uint8Array(buffer,start,csize);
      let data;
      if(method===0) data=compressed;
      else if(method===8){
        if(typeof DecompressionStream==='undefined') throw new Error('المتصفح قديم ولا يدعم فك الضغط. استخدم Chrome أو Edge حديثًا.');
        const ds=new DecompressionStream('deflate-raw');
        data=new Uint8Array(await new Response(new Blob([compressed]).stream().pipeThrough(ds)).arrayBuffer());
      } else throw new Error('طريقة ضغط غير مدعومة داخل ملف XLSX.');
      if(usize && data.length!==usize){ /* tolerate */ }
      files.set(name,data); p += 46+nlen+xlen+clen;
    }
    return files;
  }
  function xml(bytes){return new DOMParser().parseFromString(td.decode(bytes),'application/xml')}
  function texts(node){return Array.from(node.getElementsByTagName('t')).map(x=>x.textContent||'').join('')}
  function colIndex(ref){let s=(ref.match(/[A-Z]+/i)||['A'])[0].toUpperCase(), n=0; for(const ch of s)n=n*26+ch.charCodeAt(0)-64; return n-1;}
  function normalizePath(base,target){
    if(target.startsWith('/'))return target.slice(1);
    const parts=(base+'/'+target).split('/'), out=[];
    for(const x of parts){if(!x||x==='.')continue; if(x==='..')out.pop(); else out.push(x);} return out.join('/');
  }
  async function read(file){
    const files=await unzip(await file.arrayBuffer());
    const wb=xml(files.get('xl/workbook.xml'));
    const rels=xml(files.get('xl/_rels/workbook.xml.rels'));
    const relMap={}; Array.from(rels.getElementsByTagName('Relationship')).forEach(r=>relMap[r.getAttribute('Id')]=r.getAttribute('Target'));
    const sheetNodes=Array.from(wb.getElementsByTagName('sheet'));
    if(!sheetNodes.length)throw new Error('لا توجد أوراق في ملف الإكسل.');
    const normalizeSheetName=name=>String(name||'').trim().replace(/\s+/g,' ').replace(/[ـ\u064B-\u065F]/g,'').toLowerCase();
    const requiredSheetName='البيانات التفصيلية';
    const selected=sheetNodes.find(sheet=>normalizeSheetName(sheet.getAttribute('name'))===normalizeSheetName(requiredSheetName));
    if(!selected){
      const available=sheetNodes.map(sheet=>sheet.getAttribute('name')).filter(Boolean).join('، ');
      throw new Error(`لم يتم العثور على ورقة باسم «${requiredSheetName}». الأوراق الموجودة: ${available||'لا توجد أسماء ظاهرة'}`);
    }
    const rid=selected.getAttribute('r:id')||selected.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id');
    const sheetPath=normalizePath('xl',relMap[rid]||'worksheets/sheet1.xml');
    let shared=[];
    if(files.has('xl/sharedStrings.xml')){
      const ss=xml(files.get('xl/sharedStrings.xml')); shared=Array.from(ss.getElementsByTagName('si')).map(texts);
    }
    const sx=xml(files.get(sheetPath)); const rows=[];
    Array.from(sx.getElementsByTagName('row')).forEach(r=>{
      const arr=[];
      Array.from(r.getElementsByTagName('c')).forEach(c=>{
        const idx=colIndex(c.getAttribute('r')||'A1'), type=c.getAttribute('t'), v=c.getElementsByTagName('v')[0], inline=c.getElementsByTagName('is')[0];
        let val='';
        if(type==='s'&&v) val=shared[Number(v.textContent)]??'';
        else if(type==='inlineStr'&&inline) val=texts(inline);
        else if(type==='b'&&v) val=v.textContent==='1';
        else if(v){const raw=v.textContent; val=raw!==''&&!isNaN(raw)?Number(raw):raw;}
        arr[idx]=val;
      }); rows.push(arr);
    });
    return {sheetName:selected.getAttribute('name')||requiredSheetName,rows};
  }
  global.XLSXLite={read};
})(window);
