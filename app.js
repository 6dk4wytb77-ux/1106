import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { getAI, getGenerativeModel, GoogleAIBackend } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-ai.js";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app-check.js";
import { initGeminiAssistant } from "./gemini-assistant.js";
let firebaseConfig;
try {
  ({ firebaseConfig } = await import("./firebase-config.js"));
} catch (error) {
  console.warn("Firebase config is missing. Create firebase-config.js from the provided template.", error);
  firebaseConfig = { apiKey: "REPLACE_WITH_FIREBASE_API_KEY", authDomain: "REPLACE_WITH_PROJECT.firebaseapp.com", projectId: "REPLACE_WITH_PROJECT_ID", appId: "REPLACE_WITH_FIREBASE_APP_ID" };
}

const requiredConfig = ["apiKey", "authDomain", "projectId", "appId"];
const authGate = document.getElementById("authGate");
const appShell = document.getElementById("appShell");
const authMessage = document.getElementById("authMessage");
const googleButton = document.getElementById("googleSignIn");
let currentUser = null;
let appStarted = false;
let generateGeminiContent = null;
let geminiSetupMessage = "Gemini 尚未啟用：請設定 App Check 網站金鑰並完成 Firebase AI Logic 啟用。";

function setAuthMessage(message = "") { authMessage.textContent = message; }
function setBusy(busy) {
  googleButton.disabled = busy;
  googleButton.innerHTML = busy ? '<span class="google-icon">…</span><span>正在連線…</span>' : '<span class="google-icon" aria-hidden="true">G</span><span>使用 Google 帳戶登入</span>';
}
function showLogin(message = "") {
  appShell.hidden = true;
  authGate.hidden = false;
  setBusy(false);
  setAuthMessage(message);
}
function showApp(user) {
  currentUser = user;
  authGate.hidden = true;
  appShell.hidden = false;
  const name = user.displayName || user.email || "Google 使用者";
  document.getElementById("userName").textContent = name;
  const photo = document.getElementById("userPhoto");
  if (user.photoURL) { photo.src = user.photoURL; photo.hidden = false; }
  else { photo.removeAttribute("src"); photo.hidden = true; }
  if (!appStarted) { appStarted = true; startPlanner(user); }
}

try {
  if (requiredConfig.some(key => !firebaseConfig[key] || firebaseConfig[key].startsWith("REPLACE_"))) {
    throw new Error("Firebase 尚未設定。請先填寫 firebase-config.js，再啟用登入。");
  }
  const app = initializeApp(firebaseConfig);
  if (firebaseConfig.appCheckSiteKey && !firebaseConfig.appCheckSiteKey.startsWith("REPLACE_")) {
    try {
      initializeAppCheck(app, {
        provider: new ReCaptchaEnterpriseProvider(firebaseConfig.appCheckSiteKey),
        isTokenAutoRefreshEnabled: true
      });
      const ai = getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true });
      const model = getGenerativeModel(ai, {
        model: "gemini-3.8-flash",
        generationConfig: { responseMimeType: "application/json", temperature: 0.5, maxOutputTokens: 1800 }
      });
      generateGeminiContent = async prompt => {
        const result = await model.generateContent(prompt);
        return result.response.text();
      };
      geminiSetupMessage = "";
    } catch (error) {
      console.error("Firebase AI Logic setup failed", error);
      geminiSetupMessage = `Gemini 設定失敗：${error.message || "請檢查 Firebase AI Logic 與 App Check 設定。"}`;
    }
  }
  const auth = getAuth(app);
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });

  googleButton.addEventListener("click", async () => {
    setAuthMessage(""); setBusy(true);
    try {
      await signInWithPopup(auth, provider);
    } catch (error) {
      if (error.code === "auth/popup-blocked" || error.code === "auth/operation-not-supported-in-this-environment") {
        try { await signInWithRedirect(auth, provider); return; }
        catch (redirectError) { error = redirectError; }
      }
      console.error("Google sign-in failed", error);
      setAuthMessage(authErrorMessage(error)); setBusy(false);
    }
  });
  document.getElementById("signOut").addEventListener("click", async () => {
    try {
      await signOut(auth);
      // Recreate the planner on the next sign-in so it cannot retain the
      // previous user's in-memory workspace or event handlers.
      window.location.reload();
    }
    catch (error) { console.error("Sign-out failed", error); }
  });
  getRedirectResult(auth).catch(error => {
    console.error("Redirect sign-in failed", error);
    setAuthMessage(authErrorMessage(error));
  });
  onAuthStateChanged(auth, user => user ? showApp(user) : showLogin());
} catch (error) {
  console.error("Firebase setup error", error);
  showLogin(error.message);
  googleButton.disabled = true;
}

function authErrorMessage(error) {
  const messages = {
    "auth/unauthorized-domain": "這個網域尚未加入 Firebase 授權網域。請至 Firebase Authentication 設定新增目前網站網域。",
    "auth/popup-closed-by-user": "登入視窗已關閉，尚未完成登入。",
    "auth/cancelled-popup-request": "登入程序已取消，請再試一次。",
    "auth/network-request-failed": "網路連線失敗，請檢查網路後再試。",
    "auth/operation-not-allowed": "Firebase 尚未啟用 Google 登入提供者。請至 Authentication 的登入方式啟用 Google。",
    "auth/invalid-api-key": "Firebase API Key 無效，請檢查 firebase-config.js 設定。"
  };
  return messages[error?.code] || `登入失敗：${error?.message || "請稍後再試。"}`;
}

function startPlanner(user) {
  const $=id=>document.getElementById(id),rank={high:0,medium:1,low:2},labels={high:'高優先',medium:'中優先',low:'低優先'},palette=['#7eaa8c','#e5a57d','#9584b8','#d2ae5e','#6e9ead','#d28292'];
  const KEY=`shiguang.studyPlanner.v1:${user.uid}`,subjectsDefault=['一般學習','英文','程式設計','考試準備'];
  const demo=[{id:'seed-1',name:'複習線性代數：特徵值與特徵向量',subject:'一般學習',date:offset(0),start:'09:00',end:'10:30',duration:90,priority:'high',notes:'完成課本例題 4.2–4.5',done:false},{id:'seed-2',name:'英文單字複習 — Unit 08',subject:'英文',date:offset(0),start:'11:00',end:'11:30',duration:30,priority:'medium',notes:'用例句加深記憶',done:false},{id:'seed-3',name:'完成 JavaScript 非同步課程',subject:'程式設計',date:offset(0),dueDate:offset(2),start:'14:00',end:'15:30',duration:90,priority:'high',notes:'整理 Promise 與 async/await 筆記',done:false},{id:'seed-4',name:'準備統計學小考：抽樣分配',subject:'考試準備',date:offset(1),dueDate:offset(4),start:'10:00',end:'11:00',duration:60,priority:'high',done:false},{id:'seed-5',name:'閱讀英文文章並摘錄生字',subject:'英文',date:offset(2),start:'16:00',end:'16:45',duration:45,priority:'low',done:false},{id:'seed-6',name:'整理本週課堂筆記',subject:'一般學習',date:offset(3),start:'13:30',end:'14:30',duration:60,priority:'medium',done:false}];
  let state=read(),selected=offset(0),weekOffset=0,view='today',toastTimer;
  function local(d){return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}function offset(n){const d=new Date();d.setDate(d.getDate()+n);return local(d)}function read(){try{const v=JSON.parse(localStorage.getItem(KEY));if(v&&Array.isArray(v.tasks)&&Array.isArray(v.subjects))return v}catch{}return{tasks:demo,subjects:subjectsDefault}}function save(){localStorage.setItem(KEY,JSON.stringify(state))}function date(s){const[y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)}function fmt(s){const d=date(s);return`${d.getMonth()+1}月${d.getDate()}日`}function dow(s,short=false){return(short?['日','一','二','三','四','五','六']:['星期日','星期一','星期二','星期三','星期四','星期五','星期六'])[date(s).getDay()]}function monday(s){const d=date(s);d.setDate(d.getDate()-(d.getDay()+6)%7);return d}function week(){const m=monday(offset(weekOffset*7));return Array.from({length:7},(_,i)=>{let d=new Date(m);d.setDate(d.getDate()+i);return local(d)})}function esc(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}function sort(a){return [...a].sort((x,y)=>(x.start||'99:99').localeCompare(y.start||'99:99')||rank[x.priority]-rank[y.priority])}
  function render(){renderHeader();renderSubjects();renderStats();renderWeek();renderDay();renderWeekOverview();renderAll();document.querySelectorAll('.workspace-page').forEach(p=>p.hidden=p.dataset.page!==view);$('breadcrumbCurrent').textContent=view==='all'?'所有任務':view==='week'?'週行程':'今日學習';document.querySelectorAll('.nav-item').forEach(b=>b.classList.toggle('active',b.dataset.view===view))}
  function renderHeader(){const d=date(offset(0)),h=new Date().getHours();$('todayLabel').textContent=`${d.getMonth()+1} 月 ${d.getDate()} 日 · ${dow(offset(0))}`;$('pageTitle').textContent=h<11?'早安，今天也一起前進。':h<18?'午安，今天也一起前進。':'晚安，為今天的努力點個讚。';$('pageSubtitle').textContent=view==='all'?'把每一個學習目標，安排成可完成的小步驟。':view==='week'?'看看整週節奏，留一點空間給自己。':'把注意力放在眼前，一步一步就很好。';$('eyebrow').textContent=view==='all'?'YOUR LEARNING TASKS':view==='week'?'YOUR WEEK AT A GLANCE':'YOUR LEARNING JOURNAL'}
  function renderSubjects(){const list=$('subjectList');list.innerHTML=state.subjects.map((s,i)=>`<button class="subject-item" data-subject="${esc(s)}"><span class="subject-color" style="background:${palette[i%palette.length]}"></span>${esc(s)}<small>${state.tasks.filter(t=>t.subject===s&&!t.done).length}</small></button>`).join('');const old=$('taskSubject').value;$('taskSubject').innerHTML=state.subjects.map(s=>`<option value="${esc(s)}">${esc(s)}</option>`).join('');if(state.subjects.includes(old))$('taskSubject').value=old;const val=$('subjectFilter').value;$('subjectFilter').innerHTML='<option value="all">所有科目</option>'+state.subjects.map(s=>`<option value="${esc(s)}">${esc(s)}</option>`).join('');if(state.subjects.includes(val))$('subjectFilter').value=val}
  function renderStats(){const today=offset(0),todays=state.tasks.filter(t=>t.date===today),done=state.tasks.filter(t=>week().includes(t.date)&&t.done).length,high=todays.filter(t=>t.priority==='high'&&!t.done).length,min=todays.filter(t=>!t.done).reduce((n,t)=>n+(Number(t.duration)||0),0);$('todayCount').textContent=todays.length;$('statToday').innerHTML=`${todays.length} <small>項</small>`;$('statDone').innerHTML=`${done} <small>項</small>`;$('statHigh').innerHTML=`${high} <small>項</small>`;$('statTime').textContent=min?`約 ${min>=60?`${Math.floor(min/60)} 小時${min%60?` ${min%60} 分`:''}`:`${min} 分鐘`}的專注時間`:'今天從容開始';const n=todays.length,c=todays.filter(t=>t.done).length,p=n?Math.round(c/n*100):0;$('progressPercent').textContent=`${p}%`;$('progressRing').style.background=`conic-gradient(#77a787 ${p*3.6}deg,#eaf1eb ${p*3.6}deg)`;$('focusDone').textContent=`${c} / ${n}`;$('focusMessage').innerHTML=p===100&&n?'今天的目標都完成了，<br>好好肯定自己的努力。':n?'專注當下，<br>每一小步都很重要。':'安排好第一步，<br>就已經開始了。'}
  function renderWeek(){const ds=week(),a=date(ds[0]),b=date(ds[6]);$('weekHeading').textContent=weekOffset===0?'本週行程':`${a.getMonth()+1}/${a.getDate()} — ${b.getMonth()+1}/${b.getDate()}`;$('weekStrip').innerHTML=ds.map(d=>`<button class="week-day ${d===selected?'selected':''} ${d===offset(0)?'today':''}" data-date="${d}"><span class="weekday">${dow(d,true)}</span><span class="day-number">${date(d).getDate()}</span>${state.tasks.some(t=>t.date===d&&!t.done)?'<i class="day-dot"></i>':''}</button>`).join('');$('weekStrip').querySelectorAll('[data-date]').forEach(x=>x.onclick=()=>{selected=x.dataset.date;if(!week().includes(selected))weekOffset=Math.round((date(selected)-date(offset(0)))/604800000);render()});$('selectedDateKicker').textContent=selected===offset(0)?'TODAY · SELECTED DAY':'SELECTED DAY';$('selectedDateTitle').textContent=`${fmt(selected)} ${dow(selected)}`;$('selectedDayCount').textContent=`${state.tasks.filter(t=>t.date===selected).length} 項安排`}
  function renderWeekOverview(){const ds=week();$('weekOverview').innerHTML=ds.map(d=>{const tasks=sort(state.tasks.filter(t=>t.date===d));return `<section class="week-day-column ${d===offset(0)?'is-today':''}"><button class="week-column-heading" data-open-day="${d}"><span>${dow(d,true)}</span><strong>${date(d).getDate()}</strong><small>${tasks.length} 項</small></button><div class="week-column-tasks">${tasks.length?tasks.map(t=>`<button class="week-event ${t.priority} ${t.done?'is-done':''}" data-event-id="${esc(t.id)}"><strong>${esc(t.start||'彈性')}</strong><span>${esc(t.name)}</span><small>${esc(t.subject)}</small></button>`).join(''):'<span class="week-empty">—</span>'}</div></section>`}).join('');$('weekOverview').querySelectorAll('[data-open-day]').forEach(b=>b.onclick=()=>{selected=b.dataset.openDay;changeView('today')});$('weekOverview').querySelectorAll('[data-event-id]').forEach(b=>b.onclick=()=>{const t=state.tasks.find(x=>x.id===b.dataset.eventId);if(t)modal(t)})}
  function row(t,showDate=false){const cls={'英文':'subject-english','程式設計':'subject-programming','考試準備':'subject-exam'}[t.subject]||'',meta=[esc(t.subject),t.duration?`${t.duration} 分鐘`:null].filter(Boolean).join('<span class="meta-sep"></span>'),time=t.start?`${t.start}${t.end?` – ${t.end}`:''}`:showDate?fmt(t.date):'彈性安排';return`<article class="task-row ${t.done?'completed':''}" data-id="${esc(t.id)}"><span class="task-accent ${cls}"></span><button class="check-btn" data-action="toggle" aria-label="${t.done?'標記未完成':'標記完成'}">${t.done?'✓':''}</button><div class="task-main"><div class="task-title">${esc(t.name)}</div><div class="task-meta">${meta}${t.dueDate?`<span class="meta-sep"></span>截止 ${fmt(t.dueDate)}`:''}</div></div><span class="task-time">${time}</span><span class="priority ${t.priority}">${labels[t.priority]}</span><div class="row-actions"><button class="more-btn" data-action="edit" aria-label="編輯任務">···</button></div></article>`}
  function bind(root){root.querySelectorAll('[data-action]').forEach(b=>b.onclick=()=>{const t=state.tasks.find(x=>x.id===b.closest('[data-id]').dataset.id);if(!t)return;if(b.dataset.action==='toggle'){t.done=!t.done;save();render();toast(t.done?'已完成，做得很好！':'已移回未完成')}else modal(t)})}function renderDay(){const tasks=sort(state.tasks.filter(t=>t.date===selected));$('dayTasks').innerHTML=tasks.length?tasks.map(t=>row(t)).join(''):'<div class="empty-state"><div class="empty-icon">✦</div><strong>這天還沒有安排</strong><p>留白也很好，或新增一個小小的學習目標。</p></div>';bind($('dayTasks'))}function renderAll(){let tasks=state.tasks.filter(t=>($('subjectFilter').value==='all'||t.subject===$('subjectFilter').value)&&($('statusFilter').value==='all'||($('statusFilter').value==='done'?t.done:!t.done)));tasks.sort((a,b)=>a.date.localeCompare(b.date)||rank[a.priority]-rank[b.priority]||(a.start||'').localeCompare(b.start||''));$('allTasks').innerHTML=tasks.length?tasks.map(t=>row(t,true)).join(''):'<div class="empty-state"><div class="empty-icon">✦</div><strong>沒有符合條件的任務</strong><p>調整篩選條件，或新增一個學習目標。</p></div>';bind($('allTasks'))}
  function modal(t=null){$('taskForm').reset();$('formError').textContent='';$('taskId').value=t?.id||'';$('modalTitle').textContent=t?'編輯學習任務':'新增學習任務';$('taskName').value=t?.name||'';$('taskSubject').value=t?.subject||state.subjects[0]||'';$('taskPriority').value=t?.priority||'medium';$('taskDate').value=t?.date||selected||offset(0);$('taskDueDate').value=t?.dueDate||'';$('taskStart').value=t?.start||'';$('taskEnd').value=t?.end||'';$('taskDuration').value=t?.duration||'';$('taskNotes').value=t?.notes||'';$('taskModal').hidden=false;document.body.style.overflow='hidden';setTimeout(()=>$('taskName').focus(),50)}function closeModal(){$('taskModal').hidden=true;document.body.style.overflow=''}function toast(s){const e=$('toast');e.textContent=s;e.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>e.classList.remove('show'),2200)}function changeView(v){view=v;if(v==='today')selected=offset(0);render();window.scrollTo({top:0,behavior:'smooth'})}
  $('addTaskSide').onclick=$('addTaskTop').onclick=()=>modal();$('closeModal').onclick=$('cancelModal').onclick=closeModal;$('taskModal').onclick=e=>{if(e.target===$('taskModal'))closeModal()};document.onkeydown=e=>{if(e.key==='Escape'&&!$('taskModal').hidden)closeModal()};document.querySelectorAll('.nav-item').forEach(b=>b.onclick=()=>changeView(b.dataset.view));const shiftWeek=n=>{weekOffset+=n;selected=week()[0];render()};const resetWeek=()=>{weekOffset=0;selected=offset(0);render()};$('prevWeek').onclick=$('prevWeekFull').onclick=()=>shiftWeek(-1);$('nextWeek').onclick=$('nextWeekFull').onclick=()=>shiftWeek(1);$('thisWeek').onclick=$('thisWeekFull').onclick=resetWeek;$('viewAllFromFocus').onclick=()=>changeView('all');$('subjectFilter').onchange=renderAll;$('statusFilter').onchange=renderAll;$('addSubject').onclick=()=>{const v=prompt('新增科目／分類名稱：');if(!v)return;const name=v.trim().slice(0,24);if(!name)return;if(state.subjects.some(s=>s.toLowerCase()===name.toLowerCase()))return toast('這個科目已經存在');state.subjects.push(name);save();render();toast('科目已新增')};$('subjectList').onclick=e=>{const b=e.target.closest('[data-subject]');if(!b)return;view='all';$('subjectFilter').value=b.dataset.subject;render()};
  $('taskForm').onsubmit=e=>{e.preventDefault();const id=$('taskId').value,d=$('taskDate').value,start=$('taskStart').value,end=$('taskEnd').value,due=$('taskDueDate').value;if(start&&end&&end<=start)return $('formError').textContent='結束時間需要晚於開始時間。';if(due&&due<d)return $('formError').textContent='截止日期不能早於學習日期。';const value={id:id||`task-${Date.now()}`,name:$('taskName').value.trim(),subject:$('taskSubject').value,date:d,dueDate:due,start,end,duration:Number($('taskDuration').value)||'',priority:$('taskPriority').value,notes:$('taskNotes').value.trim(),done:false},i=state.tasks.findIndex(t=>t.id===id);if(i>=0){value.done=state.tasks[i].done;state.tasks[i]=value}else state.tasks.push(value);selected=d;const m=monday(offset(weekOffset*7)),diff=Math.round((date(d)-m)/86400000);if(diff<0||diff>6)weekOffset=Math.round((date(d)-date(offset(0)))/604800000);save();closeModal();render();toast(i>=0?'任務已更新':'任務已新增，開始你的學習計畫吧！')};
  initGeminiAssistant({getContext:()=>({subjects:[...state.subjects],tasks:state.tasks.filter(t=>!t.done)}),addTask:task=>{task.id=`task-${Date.now()}-${Math.random().toString(36).slice(2,7)}`;state.tasks.push(task);selected=task.date;save();render()},notify:toast,generateContent:generateGeminiContent,setupMessage:geminiSetupMessage});render();
}
function offset(n){const d=new Date();d.setDate(d.getDate()+n);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}


