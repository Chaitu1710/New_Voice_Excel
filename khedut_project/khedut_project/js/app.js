/* ============================================
   Khedut Bill Entry — Application Logic
   Agri Shop Voice Billing System
   Version 1.0
   Dependencies: xlsx.full.min.js (CDN)
============================================ */

// ══════════════════════════════════════════
// STATE
// ══════════════════════════════════════════
let DB = JSON.parse(localStorage.getItem('khedut_db')||'[]');
let pending = null, listening = false, reco = null, tmr;

// Crop definitions
const CROPS = ['ARENDA','RAYDO','BAJRI','WHEAT','GAVAR','MAG','JUVAR','VARI','CHANA','VEPAR'];

// Voice alias → internal crop name
const CMAP = {
  arenda:'ARENDA',arinda:'ARENDA',eranda:'ARENDA',aeranda:'ARENDA',castor:'ARENDA',rendi:'ARENDA',
  bajri:'BAJRI',bajra:'BAJRI',bazri:'BAJRI',bajree:'BAJRI',
  wheat:'WHEAT',ghau:'WHEAT',gehu:'WHEAT',gahu:'WHEAT',godhi:'WHEAT',gauhu:'WHEAT',
  raydo:'RAYDO',raido:'RAYDO',rai:'RAYDO',mustard:'RAYDO',sarson:'RAYDO',
  gavar:'GAVAR',gawar:'GAVAR',guvar:'GAVAR',cluster:'GAVAR',
  mag:'MAG',moong:'MAG',mug:'MAG',mugni:'MAG',
  juvar:'JUVAR',jowar:'JUVAR',jwar:'JUVAR',jwari:'JUVAR',sorghum:'JUVAR',jowari:'JUVAR',
  vari:'VARI',varee:'VARI',vaari:'VARI',
  chana:'CHANA',chena:'CHANA',gram:'CHANA',chane:'CHANA',chickpea:'CHANA',
  vepar:'VEPAR',
};

// ══════════════════════════════════════════
// DATE
// ══════════════════════════════════════════
const today = () => new Date().toISOString().slice(0,10);
const fmtD  = d => new Date(d+'T00:00:00').toLocaleDateString('en-IN',{day:'numeric',month:'long',year:'numeric'});
const tabName = d => { const [y,m,dy]=d.split('-'); return `${+dy}.${+m}.${y.slice(2)}`; };

function updDate(){
  document.getElementById('topDate').textContent = '📅 '+fmtD(today());
}
updDate(); setInterval(updDate,30000);

// ══════════════════════════════════════════
// PAGES
// ══════════════════════════════════════════
function showPg(name,btn){
  document.querySelectorAll('.pg').forEach(p=>p.classList.remove('on'));
  document.querySelectorAll('.tab').forEach(b=>b.classList.remove('on'));
  document.getElementById('pg-'+name).classList.add('on');
  if(btn) btn.classList.add('on');
}

// ══════════════════════════════════════════
// VOICE
// ══════════════════════════════════════════
const SR = window.SpeechRecognition||window.webkitSpeechRecognition;
if(SR){
  reco = new SR(); reco.lang='en-IN'; reco.continuous=false; reco.interimResults=true;
  reco.onstart = () => {
    listening=true;
    const b=document.getElementById('micBtn');
    b.classList.add('rec'); b.textContent='⏹';
    document.getElementById('micLbl').textContent='Listening… speak now';
    document.getElementById('micHint').textContent='Press red button to stop';
    setSbar('rec','Listening…');
  };
  reco.onresult = e => {
    let interim='',final='';
    for(let i=e.resultIndex;i<e.results.length;i++){
      if(e.results[i].isFinal) final+=e.results[i][0].transcript;
      else interim+=e.results[i][0].transcript;
    }
    const txt=final||interim;
    const el=document.getElementById('heardTxt');
    el.textContent=txt; el.classList.remove('empty');
    if(final) processVoice(final);
  };
  reco.onerror = e => {
    stopReco();
    setSbar('warn', e.error==='no-speech'?'No speech heard. Try again.'
      :e.error==='not-allowed'?'Mic blocked — allow it in Chrome settings.'
      :'Error: '+e.error);
  };
  reco.onend = stopReco;
} else {
  document.getElementById('micBtn').style.opacity='.45';
  document.getElementById('micBtn').onclick = ()=>showToast('Voice needs Google Chrome','err');
  setSbar('warn','Use Google Chrome for voice');
}

function toggleMic(){
  if(!reco) return;
  if(listening){reco.stop();return;}
  document.getElementById('heardTxt').textContent='Nothing yet…';
  document.getElementById('heardTxt').classList.add('empty');
  reco.start();
}

function stopReco(){
  listening=false;
  const b=document.getElementById('micBtn');
  b.classList.remove('rec'); b.textContent='🎤';
  document.getElementById('micLbl').textContent='Press to Start Speaking';
  document.getElementById('micHint').textContent='Press again when done';
}

// ══════════════════════════════════════════
// VOICE PARSER — any order, multi-crop
// ══════════════════════════════════════════
function parseVoice(raw){
  let t = raw.toLowerCase()
    .replace(/[,।،]/g,' ')
    .replace(/rupiya|rupee|rupees|rs\.?|₹/gi,' TOTAL ')
    .replace(/\s+/g,' ').trim();

  // spoken numbers → digits
  const nw={zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,
    ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,
    seventeen:17,eighteen:18,nineteen:19,twenty:20,thirty:30,forty:40,fifty:50,
    sixty:60,seventy:70,eighty:80,ninety:90,hundred:100,thousand:1000,lakh:100000};
  Object.entries(nw).forEach(([w,v])=>
    t=t.replace(new RegExp('\\b'+w+'\\b','gi'),' '+v+' ')
  );
  t=t.replace(/\s+/g,' ').trim();

  // find all crop keyword positions
  const hits=[];
  for(const [alias,crop] of Object.entries(CMAP)){
    let idx=0;
    while(true){
      const pos=t.indexOf(alias,idx); if(pos===-1) break;
      const pre = pos>0?t[pos-1]:' ';
      const nxt = pos+alias.length<t.length?t[pos+alias.length]:' ';
      if(/[\s\d]/.test(pre)&&/[\s\d]/.test(nxt))
        hits.push({pos,end:pos+alias.length,crop});
      idx=pos+1;
    }
  }
  hits.sort((a,b)=>a.pos-b.pos);
  // deduplicate overlaps
  const ch=[]; let last=0;
  for(const h of hits){if(h.pos>=last){ch.push(h);last=h.end;}}
  if(!ch.length) return null;

  // extract bill number
  let billNo=null, billUnc=false;
  const bm = t.match(/bill\s*(?:no|number|num|n\.?o\.?)?\s*[#:\-]?\s*(\d+)/i);
  if(bm){
    billNo=bm[1];
  } else {
    // look before first crop for a 3-5 digit number
    const before = t.slice(0, ch[0].pos).trim();
    const bnums  = [...before.matchAll(/\d+(?:\.\d+)?/g)].map(m=>parseFloat(m[0]));
    const cands  = bnums.filter(n=>n>=100&&n<=99999);
    if(cands.length) billNo=String(Math.round(cands[cands.length-1]));
    else {
      const all=[...t.matchAll(/\d+(?:\.\d+)?/g)].map(m=>parseFloat(m[0]));
      const c2=all.filter(n=>n>=100&&n<=99999);
      if(c2.length){billNo=String(Math.round(c2[0]));billUnc=true;}
    }
  }

  // for each crop segment extract numbers
  const entries=[];
  for(let i=0;i<ch.length;i++){
    const ci=ch[i];
    const segStart=ci.end;
    const segEnd=i+1<ch.length?ch[i+1].pos:t.length;
    const seg=t.slice(segStart,segEnd).trim();
    const nums=[...seg.matchAll(/\d+(?:\.\d+)?/g)].map(m=>parseFloat(m[0]));

    let wt=null,tot=null,wtUnc=false,totUnc=false;
    const tm=seg.match(/total\s+(\d+(?:\.\d+)?)/i);
    const wm=seg.match(/(?:weight|wt|kg|kilo)\s+(\d+(?:\.\d+)?)/i);
    if(tm) tot=parseFloat(tm[1]);
    if(wm) wt=parseFloat(wm[1]);

    if(!tot&&!wt){
      if(nums.length===1){tot=nums[0];totUnc=true;}
      else if(nums.length>=2){
        // remove bill number from consideration
        const rem=billNo?nums.filter(n=>String(Math.round(n))!==billNo):nums;
        if(rem.length===1){tot=rem[0];totUnc=true;}
        else if(rem.length>=2){
          const s=[...rem].sort((a,b)=>a-b);
          wt=s[s.length-2]; tot=s[s.length-1];
        } else {
          const s=[...nums].sort((a,b)=>a-b);
          wt=s[s.length-2]; tot=s[s.length-1];
        }
      }
    } else if(!tot&&nums.length){
      const rem=wt?nums.filter(n=>n!==wt):nums;
      if(rem.length) tot=rem[rem.length-1]; else{tot=null;totUnc=true;}
    }

    entries.push({crop:ci.crop,wt,tot,billNo,billUnc,wtUnc:wtUnc||(wt===null),totUnc:totUnc||(tot===null)});
  }

  return {billNo,billUnc,entries};
}

function processVoice(raw){
  const p=parseVoice(raw);
  if(!p||!p.entries.length){setSbar('warn','Crop name not found. Try again or use manual entry.');return;}
  if(!p.billNo){setSbar('warn','Bill number not found. Try again.');return;}

  // speak back
  if('speechSynthesis' in window){
    const txt=p.entries.map(e=>`Bill ${p.billNo}, ${e.crop}, ${e.wt??'weight unknown'} kg, total ${e.tot??'unknown'} rupees`).join('. ');
    window.speechSynthesis.cancel();
    const u=new SpeechSynthesisUtterance(txt);
    u.lang='en-IN'; u.rate=0.92;
    window.speechSynthesis.speak(u);
  }

  showConfirm(raw,p);
}

// ══════════════════════════════════════════
// CONFIRM POPUP
// ══════════════════════════════════════════
function showConfirm(raw,parsed){
  pending=parsed;
  document.getElementById('confRaw').textContent='"'+raw+'"';
  document.getElementById('confEntries').innerHTML=parsed.entries.map((e,i)=>`
    <div class="ce">
      <div class="ce-hdr">Entry ${i+1} &mdash; Crop detected: <strong style="color:var(--blue)">${e.crop}</strong></div>
      <div class="cef">
        <div class="f">
          <label>Bill No ${e.billUnc?'⚠':''}</label>
          <input type="text" id="cfb${i}" value="${e.billNo||''}" class="${e.billUnc?'unc':''}"
            oninput="pending.entries[${i}].billNo=this.value;pending.billNo=this.value">
          ${e.billUnc?'<div class="unc-note">⚠ Verify</div>':''}
        </div>
        <div class="f">
          <label>Crop</label>
          <select id="cfc${i}" onchange="pending.entries[${i}].crop=this.value">
            ${CROPS.map(c=>`<option ${c===e.crop?'selected':''}>${c}</option>`).join('')}
          </select>
        </div>
        <div class="f">
          <label>Weight (kg) ${e.wtUnc?'⚠':''}</label>
          <input type="number" id="cfw${i}" value="${e.wt??''}" step="0.1" placeholder="—"
            class="${e.wtUnc?'unc':''}"
            oninput="pending.entries[${i}].wt=this.value===''?null:parseFloat(this.value)">
          ${e.wtUnc?'<div class="unc-note">⚠ Check weight</div>':''}
        </div>
        <div class="f">
          <label>Total (₹) ${e.totUnc?'⚠':''}</label>
          <input type="number" id="cft${i}" value="${e.tot??''}" placeholder="—"
            class="${e.totUnc?'unc':''}"
            oninput="pending.entries[${i}].tot=this.value===''?null:parseFloat(this.value)">
          ${e.totUnc?'<div class="unc-note">⚠ Check total</div>':''}
        </div>
      </div>
    </div>`).join('');
  document.getElementById('confOv').classList.add('on');
  setSbar('idle','Review popup — red = uncertain');
}

function doSave(){
  document.getElementById('confOv').classList.remove('on');
  if(!pending) return;
  const d=today();
  const time=new Date().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'});
  pending.entries.forEach((e,i)=>{
    const bill = document.getElementById('cfb'+i)?.value?.trim()||e.billNo;
    const crop = document.getElementById('cfc'+i)?.value||e.crop;
    const wt   = document.getElementById('cfw'+i)?.value;
    const tot  = document.getElementById('cft'+i)?.value;
    addEntry({billNo:bill,crop,wt:wt===''||wt==null?null:parseFloat(wt),
      tot:tot===''||tot==null?null:parseFloat(tot),date:d,time});
  });
  setSbar('ok',`✓ ${pending.entries.length} entr${pending.entries.length>1?'ies':'y'} saved`);
  showToast(`Bill ${pending.billNo}: ${pending.entries.map(e=>e.crop).join(', ')} saved!`,'ok');
  pending=null;
}

function doCancel(){
  document.getElementById('confOv').classList.remove('on');
  pending=null;
  setSbar('idle','Cancelled. Try again or use manual entry.');
}

// ══════════════════════════════════════════
// ADD ENTRY
// ══════════════════════════════════════════
function addEntry({billNo,crop,wt,tot,date,time}){
  DB.push({
    id: Date.now()+Math.random(),
    billNo: String(billNo||'').trim(),
    crop: crop||'BAJRI',
    wt: wt, tot: tot,
    date: date||today(),
    time: time||new Date().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'})
  });
  save(); renderPreview();
}

function addManual(){
  const bn=document.getElementById('mBill').value.trim();
  if(!bn){showToast('Enter Bill Number','err');return;}
  const crop=document.getElementById('mCrop').value;
  const wt=parseFloat(document.getElementById('mWt').value)||null;
  const tot=parseFloat(document.getElementById('mTot').value)||null;
  addEntry({billNo:bn,crop,wt,tot});
  setSbar('ok',`✓ Bill ${bn} | ${crop} added`);
  showToast(`Bill ${bn} – ${crop} saved!`,'ok');
  document.getElementById('mWt').value='';
  document.getElementById('mTot').value='';
}

function clearToday(){
  const t=today(), c=DB.filter(e=>e.date===t).length;
  if(!c){showToast('No entries for today','warn');return;}
  if(!confirm(`Delete all ${c} entries for ${fmtD(t)}?`)) return;
  DB=DB.filter(e=>e.date!==t); save(); renderPreview();
}

// ══════════════════════════════════════════
// RENDER EXCEL PREVIEW
// ══════════════════════════════════════════
function renderPreview(){
  const d=today();
  const entries=DB.filter(e=>e.date===d);
  document.getElementById('pvTitle').textContent=
    `${fmtD(d)} — ${entries.length} entr${entries.length===1?'y':'ies'}`;

  // group by crop
  const bc={};
  CROPS.forEach(c=>bc[c]=[]);
  entries.forEach(e=>{if(bc[e.crop])bc[e.crop].push(e);});

  // MAG slots into GAVAR cols if no GAVAR entries
  const gavarE = bc['GAVAR'].length ? bc['GAVAR'] : bc['MAG'];

  const cols={
    ARENDA:bc['ARENDA'], RAYDO:bc['RAYDO'], BAJRI:bc['BAJRI'],
    WHEAT:bc['WHEAT'],   GAVAR:gavarE,      JUVAR:bc['JUVAR'],
    VARI:bc['VARI']
  };
  const variE=bc['VARI'], chanaE=bc['CHANA'], veparE=bc['VEPAR'];
  const maxR=Math.max(...Object.values(cols).map(a=>a.length),12);

  // header
  let h=`<table class="xt"><thead><tr>
    <th>SR</th>
    <th class="ch">BILL NO</th><th class="ch">ARENDA</th><th class="ch">TOTAL</th><th class="sep"></th>
    <th class="ch">BILL NO</th><th class="ch">raydo</th><th class="ch">TOTAL</th><th class="sep"></th>
    <th class="ch">BILL NO</th><th class="ch">BAJRI</th><th class="ch">TOTAL</th><th class="sep"></th>
    <th class="ch">BILL NO</th><th class="ch">WHEAT</th><th class="ch">TOTAL</th><th class="sep"></th>
    <th class="ch">BILL NO</th><th class="ch">GAVAR</th><th class="ch">TOTAL</th><th class="sep"></th>
    <th class="ch">BILL NO</th><th class="ch">JUVAR</th><th class="ch">TOTAL</th><th class="sep"></th>
    <th class="ch">BILL NO</th><th class="ch">vari</th><th class="ch">TOTAL</th><th class="sep"></th>
    <th class="ch">VEPAR GHER</th><th class="ch">WT</th><th class="ch">TOTAL</th>
  </tr></thead><tbody>`;

  let sr=1;
  for(let r=0;r<maxR;r++){
    // row 13 (r=11) — vari subtotal
    if(r===11){
      const v1=variE.slice(0,11).reduce((s,e)=>s+(e.tot||0),0);
      h+=`<tr style="background:#e8f5e9">
        <td class="srno" style="font-size:.6rem;color:var(--green-d)">↑</td>
        ${Array(20).fill('<td></td>').join('')}
        <td colspan="2" style="font-size:.65rem;font-weight:700;color:var(--green-d)">TOTAL</td>
        <td style="font-size:.68rem;font-weight:700;color:var(--green-d)">${v1>0?v1.toLocaleString('en-IN'):''}</td>
        <td colspan="4"></td>
      </tr>`;
    }
    // row 19 (r=17) — chana header
    if(r===17){
      h+=`<tr class="chrow">
        <td class="srno" style="font-size:.6rem;color:#0e7490">↓</td>
        ${Array(20).fill('<td></td>').join('')}
        <td style="font-size:.65rem;font-weight:700;color:#0e7490">BILL NO</td>
        <td style="font-size:.65rem;font-weight:700;color:#0e7490">chana</td>
        <td style="font-size:.65rem;font-weight:700;color:#0e7490">TOTAL</td>
        <td colspan="4"></td>
      </tr>`;
    }
    // chana rows (r=18-22)
    if(r>=18&&r<=22){
      const ce=chanaE[r-18];
      h+=`<tr class="chrow">
        <td class="srno" style="color:#0e7490">${r-17}</td>
        ${Array(20).fill('<td class="empty"></td>').join('')}
        <td>${ce?`<input class="xin" value="${ce.billNo}" onchange="editE(${ce.id},'billNo',this.value)" style="width:50px">`:'&nbsp;'}</td>
        <td>${ce?`<input class="xin" type="number" value="${ce.wt??''}" onchange="editE(${ce.id},'wt',this.value)" step="0.1" style="width:50px">`:'&nbsp;'}</td>
        <td class="xin tot">${ce&&ce.tot!=null?ce.tot.toLocaleString('en-IN'):'&nbsp;'}</td>
        <td colspan="4"></td>
      </tr>`;
      continue;
    }

    const a=cols.ARENDA[r], rd=cols.RAYDO[r], b=cols.BAJRI[r],
          w=cols.WHEAT[r],  g=cols.GAVAR[r],  j=cols.JUVAR[r],
          v=cols.VARI[r],   vp=veparE[r];

    h+=`<tr>
      <td class="srno">${sr++}</td>
      ${cpair(a)} <td class="sep"></td>
      ${cpair(rd)}<td class="sep"></td>
      ${cpair(b)} <td class="sep"></td>
      ${cpair(w)} <td class="sep"></td>
      ${cpair(g)} <td class="sep"></td>
      ${cpair(j)} <td class="sep"></td>
      ${cpair(v)} <td class="sep"></td>
      ${vppair(vp)}
    </tr>`;
  }

  // TOTAL row
  const totals={};
  CROPS.forEach(c=>{
    const arr=c==='GAVAR'?gavarE:(c==='MAG'?[]:bc[c]);
    totals[c]=(arr||[]).reduce((s,e)=>s+(e.tot||0),0);
  });
  const T=totals;
  const vt=T.VARI+T.CHANA;

  h+=`<tr class="totrow">
    <td class="srno" style="font-weight:700">TOT</td>
    <td style="font-weight:700">TOTAL</td><td>—</td>
    <td style="color:var(--green-d);font-weight:700">${T.ARENDA>0?T.ARENDA.toLocaleString('en-IN'):''}</td><td></td>
    <td style="font-weight:700">TOTAL</td><td>—</td>
    <td style="color:var(--green-d);font-weight:700">${T.RAYDO>0?T.RAYDO.toLocaleString('en-IN'):''}</td><td></td>
    <td style="font-weight:700">TOTAL</td><td>—</td>
    <td style="color:var(--green-d);font-weight:700">${T.BAJRI>0?T.BAJRI.toLocaleString('en-IN'):''}</td><td></td>
    <td style="font-weight:700">TOTAL</td><td>—</td>
    <td style="color:var(--green-d);font-weight:700">${T.WHEAT>0?T.WHEAT.toLocaleString('en-IN'):''}</td><td></td>
    <td style="font-weight:700">TOTAL</td><td>—</td>
    <td style="color:var(--green-d);font-weight:700">${(T.GAVAR||0)>0?(T.GAVAR||0).toLocaleString('en-IN'):''}</td><td></td>
    <td style="font-weight:700">TOTAL</td><td>—</td>
    <td style="color:var(--green-d);font-weight:700">${T.JUVAR>0?T.JUVAR.toLocaleString('en-IN'):''}</td><td></td>
    <td style="font-weight:700">TOTAL</td><td>—</td>
    <td style="color:var(--green-d);font-weight:700">${vt>0?vt.toLocaleString('en-IN'):''}</td><td></td>
    <td style="font-weight:700">TOTAL</td><td>—</td>
    <td style="color:var(--green-d);font-weight:700">${T.VEPAR>0?T.VEPAR.toLocaleString('en-IN'):''}</td>
  </tr>`;

  // GENERAL TOTAL
  const grand=Object.values(T).reduce((a,v)=>a+v,0);
  h+=`<tr class="gtrow">
    <td colspan="7"></td>
    <td colspan="2" style="font-weight:700;font-size:.72rem;text-align:right">GENERAL TOTAL →</td>
    <td colspan="4" style="font-weight:700;font-size:.8rem">₹ ${grand.toLocaleString('en-IN')}</td>
    <td colspan="16"></td>
  </tr></tbody></table>`;

  document.getElementById('xprev').innerHTML=h;
}

function cpair(e){
  if(!e) return `<td class="empty"></td><td class="empty"></td><td class="empty"></td>`;
  return `
    <td><input class="xin" value="${e.billNo}" onchange="editE(${e.id},'billNo',this.value)" style="width:48px"></td>
    <td><input class="xin" type="number" value="${e.wt??''}" placeholder="—" step="0.1" onchange="editE(${e.id},'wt',this.value)" style="width:50px"></td>
    <td>
      <input class="xin tot" type="number" value="${e.tot??''}" placeholder="—" onchange="editE(${e.id},'tot',this.value)" style="width:60px">
      <button class="xdel" onclick="delE(${e.id})" title="Delete">✕</button>
    </td>`;
}

function vppair(e){
  if(!e) return `<td class="empty"></td><td class="empty"></td><td class="empty"></td>`;
  return `
    <td class="vp"><input class="xin" value="${e.billNo}" onchange="editE(${e.id},'billNo',this.value)" style="width:48px"></td>
    <td class="vp"><input class="xin" type="number" value="${e.wt??''}" placeholder="—" step="0.1" onchange="editE(${e.id},'wt',this.value)" style="width:50px"></td>
    <td class="vp">
      <input class="xin tot" type="number" value="${e.tot??''}" placeholder="—" onchange="editE(${e.id},'tot',this.value)" style="width:60px">
      <button class="xdel" onclick="delE(${e.id})">✕</button>
    </td>`;
}

function editE(id,field,val){
  const e=DB.find(x=>x.id===id); if(!e) return;
  if(field==='wt'||field==='tot') e[field]=val===''?null:parseFloat(val);
  else e[field]=val.trim();
  save(); renderPreview(); showToast('Updated','ok');
}

function delE(id){DB=DB.filter(e=>e.id!==id);save();renderPreview();}

// ══════════════════════════════════════════
// DOWNLOAD — exact original format
// ══════════════════════════════════════════
function openDl(){
  const dates=[...new Set(DB.map(e=>e.date))].sort();
  if(!dates.length){showToast('No entries to download','err');return;}
  document.getElementById('dlList').innerHTML=dates.map(d=>{
    const de=DB.filter(e=>e.date===d);
    const tot=de.reduce((a,e)=>a+(e.tot||0),0);
    return `<div class="dl-item on" id="dli_${d}" onclick="togDl('${d}')">
      <input type="checkbox" checked id="dlc_${d}" onclick="event.stopPropagation();togDl('${d}')">
      <div>
        <div class="dl-dn">${fmtD(d)}${d===today()?' (Today)':''}</div>
        <div class="dl-ds">${de.length} entries · ₹${tot.toLocaleString('en-IN')}</div>
      </div>
    </div>`;
  }).join('');
  document.getElementById('dlOv').classList.add('on');
}

function togDl(d){
  const item=document.getElementById('dli_'+d);
  const chk=document.getElementById('dlc_'+d);
  const was=item.classList.contains('on');
  item.classList.toggle('on',!was); chk.checked=!was;
}

function selAll(v){
  const dates=[...new Set(DB.map(e=>e.date))].sort();
  dates.forEach(d=>{
    const item=document.getElementById('dli_'+d);
    const chk=document.getElementById('dlc_'+d);
    if(item){item.classList.toggle('on',!!v);chk.checked=!!v;}
  });
}

function closeDl(){document.getElementById('dlOv').classList.remove('on');}

function doDownload(){
  const dates=[...new Set(DB.map(e=>e.date))].sort();
  const sel=dates.filter(d=>document.getElementById('dlc_'+d)?.checked);
  if(!sel.length){showToast('Select at least one date','warn');return;}

  const wb=XLSX.utils.book_new();
  sel.forEach(date=>{
    XLSX.utils.book_append_sheet(wb, buildSheet(DB.filter(e=>e.date===date)), tabName(date));
  });

  const fname=sel.length===1
    ?`Khedut_${tabName(sel[0])}.xlsx`
    :`Khedut_${tabName(sel[0])}_to_${tabName(sel[sel.length-1])}.xlsx`;
  XLSX.writeFile(wb,fname);
  closeDl();
  showToast(`Downloaded ${sel.length} sheet${sel.length>1?'s':''}!`,'ok');
}

function buildSheet(entries){
  const bc={};
  CROPS.forEach(c=>bc[c]=[]);
  entries.forEach(e=>{if(bc[e.crop])bc[e.crop].push(e);});

  const gavarE=bc['GAVAR'].length?bc['GAVAR']:bc['MAG'];
  const variE=bc['VARI'], chanaE=bc['CHANA'], veparE=bc['VEPAR'];

  const cols={ARENDA:bc['ARENDA'],RAYDO:bc['RAYDO'],BAJRI:bc['BAJRI'],
    WHEAT:bc['WHEAT'],GAVAR:gavarE,JUVAR:bc['JUVAR'],VARI:variE};

  // header row
  const hdr=['SR NO',
    'BILL NO','ARENDA','TOTAL',null,
    'BILL NO','raydo','TOTAL',null,
    'BILL NO','BAJRI','TOTAL',null,
    'BILL NO','WHEAT','TOTAL',null,
    'BILL NO','GAVAR','TOTAL',null,
    'BILL NO','JUVAR','TOTAL',null,
    'BILL NO','vari','TOTAL',null,
    'VEPAR GHER',null,null];

  const aoa=[hdr];

  // 33 data rows (rows 2–34)
  let sr=1;
  for(let r=0;r<33;r++){
    const row=new Array(32).fill(null);
    row[0]=sr++;

    const put=(arr,bi,wi,ti)=>{const e=arr[r];if(e){row[bi]=e.billNo;row[wi]=e.wt;row[ti]=e.tot;}};
    put(cols.ARENDA,1,2,3); put(cols.RAYDO,5,6,7);
    put(cols.BAJRI,9,10,11); put(cols.WHEAT,13,14,15);
    put(cols.GAVAR,17,18,19); put(cols.JUVAR,21,22,23); put(cols.VARI,25,26,27);
    const vpe=veparE[r];
    if(vpe){row[29]=vpe.billNo;row[30]=vpe.wt;row[31]=vpe.tot;}

    // row 13 (r=11): vari/vepar sub-totals
    if(r===11){
      row[25]='TOTAL';row[26]='=SUM(AA2:AA12)';row[27]='=SUM(AB2:AB12)';
      row[29]='TOTAL';row[30]='=SUM(AE2:AE12)';row[31]='=SUM(AF2:AF12)';
    }
    // row 14 (r=12): VEPAR GHER label
    if(r===12){row[29]='VEPAR GHER';}
    // row 19 (r=17): chana header
    if(r===17){row[25]='BILL NO';row[26]='chana';row[27]='TOTAL';}
    // rows 20-24 (r=18-22): chana data
    if(r>=18&&r<=22){
      const ce=chanaE[r-18];
      if(ce){row[25]=ce.billNo;row[26]=ce.wt;row[27]=ce.tot;}
    }
    // row 25 (r=23): chana/vepar total
    if(r===23){row[29]='TOTAL';row[30]='=SUM(AE15:AE24)';row[31]='=SUM(AF15:AF24)';}
    // row 26 (r=24): VEPAR GHER 2
    if(r===24){row[29]='VEPAR GHER';}

    aoa.push(row);
  }

  // row 35: TOTAL
  const tot35=new Array(32).fill(null);
  tot35[0]=35; tot35[1]='TOTAL';
  tot35[2]='=SUM(C2:C34)';tot35[3]='=SUM(D2:D34)';
  tot35[5]='TOTAL';tot35[6]='=SUM(G2:G34)';tot35[7]='=SUM(H2:H34)';
  tot35[9]='TOTAL';tot35[10]='=SUM(K2:K34)';tot35[11]='=SUM(L2:L34)';
  tot35[13]='TOTAL';tot35[14]='=SUM(O2:O34)';tot35[15]='=SUM(P2:P34)';
  tot35[17]='TOTAL';tot35[18]='=SUM(S2:S34)';tot35[19]='=SUM(T2:T34)';
  tot35[21]='TOTAL';tot35[22]='=SUM(W2:W34)';tot35[23]='=SUM(X2:X34)';
  tot35[25]='TOTAL';tot35[26]='=SUM(AA20:AA34)';tot35[27]='=SUM(AB20:AB34)';
  aoa.push(tot35);

  // blank rows 36-42
  for(let i=0;i<7;i++) aoa.push(new Array(32).fill(null));

  // row 43: GENERAL TOTAL
  const gt=new Array(32).fill(null);
  gt[6]='GENERAL TOTAL';
  gt[10]='=D35+H35+L35+P35+T35+X35+AB13+AB35+AF13+AF25+AF41';
  aoa.push(gt);

  const ws=XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols']=Array(32).fill({wch:12});
  return ws;
}

// ══════════════════════════════════════════
// TEST SHORTCUT
// ══════════════════════════════════════════
function testV(txt){
  document.getElementById('heardTxt').textContent=txt;
  document.getElementById('heardTxt').classList.remove('empty');
  showPg('entry',document.querySelectorAll('.tab')[0]);
  processVoice(txt);
}

// ══════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════
function setSbar(type,msg){
  const el=document.getElementById('sbar');
  el.className='sbar '+type;
  document.getElementById('sbartxt').textContent=msg;
}

function save(){localStorage.setItem('khedut_db',JSON.stringify(DB));}

function showToast(msg,type=''){
  const el=document.getElementById('toast');
  el.textContent=msg; el.className='on '+type;
  clearTimeout(tmr); tmr=setTimeout(()=>{el.className=type;},3000);
}

// INIT
renderPreview();