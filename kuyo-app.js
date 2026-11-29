/* KUYO parent application — family-first onboarding. */
(()=>{'use strict';
const cfg=window.KUYO_CONFIG||{},base=String(cfg.apiBaseUrl||'').replace(/\/+$/,'');
const $=id=>document.getElementById(id);
const read=(k,store=sessionStorage)=>store.getItem(k)||'';
const state={token:read('kuyo_parent_token',localStorage),mobile:read('kuyo_verification_mobile'),code:read('kuyo_test_verification_code'),invite:read('kuyo_pending_invitation'),user:null,children:[],subscription:null,seats:[],grades:[],selectedChild:null,shareLink:'',busy:false,planSyncing:false,lastSyncKey:''};
const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cap=v=>String(v||'').replace(/_/g,' ').replace(/\b[a-z]/g,s=>s.toUpperCase());
const firstName=u=>String(u?.full_name||u?.name||'').trim().split(/\s+/)[0]||'there';
const head=(back='home',right='')=>'<header class="app-header"><button type="button" class="icon-button" aria-label="Back" data-nav="'+E(back)+'">‹</button><strong class="app-logo">KUYO</strong>'+(right||'<span style="width:43px"></span>')+'</header>';
const heading=(k,title,copy)=>'<p class="kicker">'+E(k)+'</p><h1 class="page-title">'+E(title)+'</h1><p class="page-copy">'+E(copy)+'</p>';
const btn=(label,go,css='action action-light')=>'<button type="button" class="'+css+'" data-nav="'+E(go)+'">'+label+'</button>';
const error=id=>'<div class="error" id="'+id+'" role="alert" hidden></div>';
const childrenOf=v=>Array.isArray(v)?v:Array.isArray(v?.children)?v.children:Array.isArray(v?.items)?v.items:Array.isArray(v?.records)?v.records:[];
const record=g=>g?g._la_student||g.la_student||g.student||g.child||g.student_record||g:{};
const sid=g=>Number(g?.student_id??record(g)?.id??g?.id);
const childName=g=>{const r=record(g),v=r.display_name||r.preferred_name||r.first_name||r.name||g?.display_name||g?.name;return v?String(v):'Student '+(sid(g)||'');};
const gradeText=g=>{const s=record(g),id=s.grade_level_id||g.grade_level_id;const match=state.grades.find(x=>Number(x.id)===Number(id));return s.grade_name||match?.grade_name||match?.name||(id?'Grade '+id:'')};
const seatFor=id=>state.seats.find(s=>Number(s.student_id)===Number(id));
function notice(message,isError=false){
 let el=$('global-toast');
 if(!el){el=document.createElement('div');el.id='global-toast';document.body.appendChild(el);}
 el.className=isError?'is-error':'';el.textContent=message;el.hidden=false;
 clearTimeout(notice.timer);notice.timer=setTimeout(()=>el.hidden=true,5000);
}
function showError(id,err){const el=$(id);if(el){el.textContent=err?.message||String(err);el.hidden=false;}else notice(err?.message||String(err),true);}
function busy(on){state.busy=on;document.querySelectorAll('button[type="submit"],button[data-task]').forEach(el=>el.disabled=on);}
async function request(path,{method='GET',body=null,auth=true}={}){
 if(!base)throw Error('KUYO service is unavailable.');
 const headers={Accept:'application/json'};
 if(auth&&state.token)headers.Authorization='Bearer '+state.token;
 if(body!==null)headers['Content-Type']='application/json';
 let response;
 try{response=await fetch(base+'/'+path.replace(/^\/+/,''),{method,headers,body:body===null?undefined:JSON.stringify(body)});}
 catch{throw Error('Unable to connect. Check your internet connection and try again.');}
 let payload;try{payload=await response.json();}catch{throw Error('There was a problem contacting KUYO. Please try again.');}
 if(!response.ok||payload?.success===false||String(payload?.code||'').startsWith('ERROR')){
 const e=new Error(payload?.message||payload?.error||'Something went wrong. Please try again.');
 e.status=response.status;e.code=payload?.code||'';throw e;
 }
 return payload;
}
async function verification(type,body){
 const names=['_auth/mobile_verification_'+type,'auth/mobile_verification_'+type];
 let last;
 for(const path of names){
 try{return await request(path,{method:'POST',body,auth:false});}
 catch(err){
 last=err;
 if(err.status===404||/unable to locate request/i.test(err.message))continue;
 throw err;
 }}
 throw new Error('KUYO could not request a verification code right now. Please try again.');
}
function restoreCode(result){
 const v=result?.test_code??result?.verification_code??result?.dev_verification_code??result?.sms_result?.test_code??result?.sms_result?.verification_code;
 const code=String(v??'').trim();
 if(/^\d{6}$/.test(code)){
 state.code=code;sessionStorage.setItem('kuyo_test_verification_code',code);$('verify-code').value=code;
 }else{
 state.code='';sessionStorage.removeItem('kuyo_test_verification_code');$('verify-code').value='';
 }
}
function view(id,html){
 const el=document.createElement('section');el.id=id;el.className='view view--app';el.hidden=true;el.innerHTML=html;document.querySelector('.site').appendChild(el);
}
function navigate(id){
 if(id==='childadd')setTimeout(loadGrades,0);
 if(id==='home')renderHome();
 if(id==='subscription'){renderSubscription();void syncPlanChildrenOnView();}
 if(id==='invites')renderInvites();
 if(id==='acceptinvite')renderAccept();
 if(id==='account')renderAccount();
 if(id==='learn')renderLearn();
 if(!$(id))return;
 document.querySelectorAll('.view').forEach(x=>x.hidden=x.id!==id);
 history.replaceState(null,'','#'+id);window.scrollTo(0,0);
}
function storeInviteLink(){
 if(!location.hash.startsWith('#invite='))return;
 const token=decodeURIComponent(location.hash.slice(8));
 if(token.length>5&&token.length<800){state.invite=token;sessionStorage.setItem('kuyo_pending_invitation',token);}
 history.replaceState(null,'','#welcome');
}
async function loadGrades(){
 if(state.grades.length)return;
 try{
 const response=await fetch(cfg.gradeApiUrl,{headers:{Accept:'application/json'}});
 if(!response.ok)throw Error('Grades unavailable');
 const raw=await response.json(),arr=childrenOf(raw);
 state.grades=arr.filter(g=>g&&g.id!=null&&g.active!==false).sort((a,b)=>Number(a.grade_number??a.sort_order??a.id)-Number(b.grade_number??b.sort_order??b.id));
 }catch{state.grades=[];}
 const select=$('child-grade');if(!select)return;
 select.innerHTML='<option value="">Choose a grade</option>'+state.grades.map(g=>'<option value="'+E(g.id)+'">'+E(g.grade_name||g.name||g.grade_code||'Grade '+g.id)+'</option>').join('');
 if(!state.grades.length){$('child-grade-error').textContent='Grades are not available at the moment. Please try again.';$('child-grade-error').hidden=false;}
}
async function loadFamily(){
 const r=await Promise.allSettled([request('auth/me'),request('parent/children'),request('parent/subscription')]);
 if(r[0].status==='fulfilled')state.user=r[0].value?.user||r[0].value?.parent||r[0].value;
 if(r[1].status==='fulfilled')state.children=childrenOf(r[1].value);
 else throw r[1].reason;
 if(r[2].status==='fulfilled'){
 const data=r[2].value;state.subscription=data.subscription||null;state.seats=childrenOf(data.children||data.seats||[]);
 }else{
 state.subscription=null;state.seats=[];
 // This is normal for parents who have not created a paid family plan.
 }
}
function renderHome(){
 const greeting=firstName(state.user),kids=state.children;
 let html=heading('Welcome home','Hi, '+greeting+'!','A happy place for your family to learn and grow.');
 html+='<div class="section-heading"><h3>Your children</h3><button class="text-button" type="button" data-nav="childadd">＋ Add child</button></div>';
 if(!kids.length){
 html+='<div class="empty"><div class="symbol">🌱</div><h3>Let’s meet your child</h3><p>Add their name and grade to begin.</p>'+btn('Add your child','childadd','action')+'</div>';
 }else{
 for(const [i,g] of kids.entries()){
 const name=childName(g),grade=gradeText(g),id=sid(g),avatar=E(name.charAt(0).toUpperCase());
 html+='<div class="sheet child-card"><div class="child-top"><div class="child-avatar">'+avatar+'</div><div class="child-main"><h3>'+E(name)+'</h3><small>'+E(grade||'Ready to learn')+'</small></div></div><button type="button" class="action" data-task="open-child" data-id="'+E(id)+'">Start learning <span aria-hidden="true">→</span></button></div>';
 }
 }
 html+='<div class="section-heading"><h3>Family & account</h3></div><div class="quick-actions">';
 html+='<button class="quick" data-nav="childadd"><span>＋</span><strong>Add another child</strong></button>';
 html+='<button class="quick" data-nav="invites"><span>✉</span><strong>Family invitations</strong></button>';
 html+='</div><div style="margin-top:11px">';
 html+='<button class="option" data-nav="subscription"><span class="option-mark">♧</span><span class="option-main"><strong>Family subscription</strong><small>Children, plan and billing</small></span><span class="arrow">›</span></button>';
 html+='<button class="option" data-nav="account"><span class="option-mark">⚙</span><span class="option-main"><strong>My account</strong><small>Account details and sign out</small></span><span class="arrow">›</span></button></div>';
 if(state.invite)html+='<button class="action action-light" data-nav="acceptinvite">View your family invitation</button>';
 $('home-content').innerHTML=html;
}
function renderSubscription(){
 let html=heading('Family plan','Your subscription','One family plan for your children, with each child’s learning kept private.');
 if(!state.subscription){
 html+='<div class="sheet"><h3>Your family plan</h3><p>Your children are already part of your family account. A plan lets you manage their subscription together.</p><div style="margin-top:16px"><button class="action" data-task="create-plan">Create family plan</button></div></div>';
 }else{
 const s=state.subscription,cap=s.max_children||8;
 html+='<div class="sheet sheet--soft"><div style="display:flex;align-items:center;justify-content:space-between;gap:10px"><h3 style="margin:0">Family subscription</h3><span class="tag '+(s.status==='pending'?'tag--pending':'')+'">'+E(capitalStatus(s.status))+'</span></div>';
 html+='<div class="separator"></div><div class="row-detail"><span>Children included</span><b>'+state.seats.length+' of '+E(cap)+'</b></div><div class="row-detail"><span>Billing</span><b>Monthly</b></div></div>';
 html+='<div class="section-heading"><h3>Your children</h3></div>';
 const shown=new Set();
 for(const g of state.children){
 const id=sid(g),seat=seatFor(id);if(!Number.isFinite(id)||id<=0)continue;shown.add(id);
 const label=seat?capitalStatus(seat.status):state.planSyncing?'Adding to plan…':'Not included yet';
 const indicator=seat?'✓':'·';
 html+='<div class="sheet" style="margin-bottom:10px"><div class="child-top"><div class="child-avatar" style="width:43px;height:43px;border-radius:13px;font-size:16px">'+indicator+'</div><div class="child-main"><h3 style="font-size:14px">'+E(childName(g))+'</h3><small>'+E(label)+'</small></div></div>';
 if(!seat&&!state.planSyncing)html+='<div style="margin-top:12px"><button type="button" class="action action-light action-mini" data-task="add-seat" data-id="'+E(id)+'">Include in subscription</button></div>';
 html+='</div>';
 }
 for(const seat of state.seats){
 const id=Number(seat.student_id);if(shown.has(id))continue;
 // A payer may cover a child whose guardian is another parent. Do not expose that child’s private profile.
 html+='<div class="sheet" style="margin-bottom:10px"><div class="child-top"><div class="child-avatar" style="width:43px;height:43px;border-radius:13px;font-size:16px">✓</div><div class="child-main"><h3 style="font-size:14px">Student '+E(id)+'</h3><small>Included · '+E(capitalStatus(seat.status))+'</small></div></div></div>';
 }
 if(!state.children.length&&!state.seats.length)html+='<div class="sheet"><p>Children you add to your family will appear here.</p></div>';
 if(state.planSyncing)html+='<p class="note">Updating your family plan…</p>';
 html+='<div style="margin-top:13px">'+btn('Invite another parent','invites','action action-light')+'</div>';
 }
 html+='<p class="small-footer">Pricing and payment will be available when subscriptions launch.</p>';
 $('subscription-content').innerHTML=html;
}
function capitalStatus(value){return cap(value||'pending')}
function renderInvites(){
 let html=heading('Family invitations','Invite a parent','Share a family subscription without sharing passwords or private learning records.');
 if(state.subscription){
 html+='<div class="sheet"><h3>Send an invitation</h3><p>The parent will sign in to their own KUYO account and choose the child they’re authorized to add to your subscription.</p><div style="margin-top:16px"><button class="action" data-task="invite">Create invitation link</button></div></div>';
 }else{
 html+='<div class="sheet"><h3>Start sharing</h3><p>We’ll create your family plan first, then prepare a private invitation link you can send to another parent.</p><div style="margin-top:16px"><button class="action" data-task="invite">Create family invitation</button></div></div>';
 }
 if(state.shareLink)html+='<div class="sheet" style="margin-top:13px"><h3>Your invitation is ready</h3><p>Send this privately to the invited parent.</p><div class="share-link">'+E(state.shareLink)+'</div><button class="action action-light" data-task="copy-invite">Copy invitation link</button></div>';
 html+='<p class="note">An invitation only adds a child to the shared subscription. It does not give the subscription owner access to that child’s learning records.</p>';
 $('invites-content').innerHTML=html;
}
function renderAccept(){
 let html=heading('Family invitation','Join a shared family plan','Choose the child who will be included in the invitation.');
 if(!state.invite){
 html+='<form id="token-form"><div class="field"><label for="invite-token">Invitation token</label><input id="invite-token" required placeholder="Paste your invitation token"></div><button type="submit" class="action">Continue</button></form>'+error('accept-error');
 }else if(!state.children.length){
 html+='<div class="sheet"><h3>Add your child first</h3><p>Once your child is on your account, you can accept the family invitation.</p><div style="margin-top:15px">'+btn('Add child','childadd','action')+'</div></div>';
 }else{
 html+='<form id="accept-form"><div class="field"><label for="accept-child">Choose your child</label><select id="accept-child" required><option value="">Select a child</option>'+state.children.map(g=>'<option value="'+E(sid(g))+'">'+E(childName(g))+'</option>').join('')+'</select></div><button type="submit" class="action">Accept invitation</button></form>'+error('accept-error');
 }
 $('accept-content').innerHTML=html;
}
function renderAccount(){
 const u=state.user||{};
 let html=heading('Account','Your account','Your information and sign-in details.');
 html+='<div class="sheet"><div class="row-detail"><span>Name</span><b>'+E(u.full_name||'—')+'</b></div><div class="row-detail"><span>Mobile number</span><b>'+E(u.mobile_number||state.mobile||'—')+'</b></div></div>';
 html+='<div style="margin-top:20px"><button class="action action-light" data-task="signout">Sign out</button></div>';
 $('account-content').innerHTML=html;
}
function renderLearn(){
 const g=state.children.find(x=>sid(x)===Number(state.selectedChild));
 const n=childName(g||{display_name:'there'});
 $('learn-content').innerHTML='<div class="child-welcome"><div class="symbol">📖</div><h2>Hi, '+E(n)+'!</h2><p>I’m so happy you’re here! Would you like to try something fun together?</p><button class="action" data-task="begin">Let’s Begin →</button></div>';
}
function createViews(){
 view('verify',head('signup')+'<div class="app-content">'+heading('Almost there','Verify your number','Enter the six-digit code to finish setting up your account.')+'<p class="note" id="verify-number"></p><form id="verify-form"><div class="field"><label for="verify-code">Verification code</label><input id="verify-code" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" required placeholder="6-digit code"></div><button type="submit" class="action">Continue</button></form><div style="margin-top:12px"><button type="button" class="action action-light" data-task="resend">Get a new code</button></div>'+error('verify-error')+'</div>');
 view('childadd',head('home')+'<div class="app-content">'+heading('Your family','Let’s meet your child','Just a name and grade to get started.')+'<form id="child-form"><div class="field"><label for="child-name">Child’s first name</label><input id="child-name" name="display_name" required maxlength="80" placeholder="What should KUYO call them?"></div><div class="field"><label for="child-grade">Grade level</label><select id="child-grade" required><option value="">Loading grades…</option></select></div>'+error('child-grade-error')+'<button type="submit" class="action">Add child & continue</button></form>'+error('child-error')+'</div>');
 view('home','<header class="app-header"><strong class="app-logo">KUYO</strong><button type="button" class="icon-button" data-nav="account" aria-label="My account">☰</button></header><div class="app-content" id="home-content"></div>');
 view('subscription',head()+'<div class="app-content" id="subscription-content"></div>');
 view('invites',head()+'<div class="app-content" id="invites-content"></div>');
 view('acceptinvite',head()+'<div class="app-content" id="accept-content"></div>');
 view('account',head()+'<div class="app-content" id="account-content"></div>');
 view('learn',head()+'<div class="app-content" id="learn-content"></div>');
}
async function withBusy(action,errorTarget){
 if(state.busy)return;
 busy(true);
 try{await action();}
 catch(err){showError(errorTarget,err);}
 finally{busy(false);}
}
async function startSession(token){
 state.token=token;localStorage.setItem('kuyo_parent_token',token);
 state.mobile='';state.code='';
 sessionStorage.removeItem('kuyo_verification_mobile');sessionStorage.removeItem('kuyo_test_verification_code');
 await loadFamily();
 if(state.invite)navigate('acceptinvite');
 else if(state.children.length)navigate('home');
 else navigate('childadd');
}
function signOut(){
 state.token='';state.user=null;state.children=[];state.subscription=null;state.seats=[];
 localStorage.removeItem('kuyo_parent_token');navigate('welcome');
}
async function syncPlanChildrenOnView(){
 if(!state.subscription||state.planSyncing)return;
 const remaining=state.children.filter(g=>{const id=sid(g);return Number.isFinite(id)&&id>0&&!seatFor(id);});
 if(!remaining.length)return;
 const signature=state.subscription.id+':'+remaining.map(g=>sid(g)).sort((a,b)=>a-b).join(',');
 if(state.lastSyncKey===signature)return;
 state.lastSyncKey=signature;
 state.planSyncing=true;renderSubscription();
 const failed=[];
 try{
 for(const child of remaining){
   try{await request('parent/subscription_child_add',{method:'POST',body:{student_id:sid(child)}});}
   catch(err){failed.push(childName(child)+': '+err.message);}
 }
 await loadFamily();
 }catch(err){failed.push(err.message);}
 finally{
   state.planSyncing=false;
   renderSubscription();
   if(failed.length)notice('Some children could not be included automatically. Their names remain visible, so you can review them.',true);
 }
}
async function addOneSeat(id){
 if(!state.subscription)throw Error('A family subscription is required.');
 if(seatFor(id))return;
 await request('parent/subscription_child_add',{method:'POST',body:{student_id:id}});
 await loadFamily();renderSubscription();
}
async function createPlan(){
 if(state.subscription)return;
 await request('parent/subscription_create',{method:'POST',body:{}});
 await loadFamily();
 if(!state.subscription)throw Error('Your plan was created, but could not be loaded. Please reopen the subscription page.');
 await syncPlanChildrenOnView();
}
async function addAllSeats(){
 const remaining=state.children.filter(x=>!seatFor(sid(x)));
 let added=0;const failures=[];
 for(const g of remaining){
 try{await request('parent/subscription_child_add',{method:'POST',body:{student_id:sid(g)}});added++;}
 catch(err){failures.push(childName(g)+': '+err.message);}
 }
 await loadFamily();renderSubscription();
 if(failures.length)notice('Some children could not be added: '+failures.join('; '),true);
 else if(added)notice(added===1?'Child added to the family plan.':'Children added to the family plan.');
}
async function createInvite(){
 if(!state.subscription)await createPlan();
 const result=await request('parent/subscription_invite',{method:'POST',body:{}});
 if(!result.invitation_token)throw Error('The invitation could not be created.');
 state.shareLink=location.origin+location.pathname+'#invite='+encodeURIComponent(result.invitation_token);
 renderInvites();
}
async function task(btn){
 const name=btn.dataset.task;
 if(name==='signout'){signOut();return;}
 if(name==='open-child'){state.selectedChild=Number(btn.dataset.id);navigate('learn');return;}
 if(name==='begin'){notice('Your learning adventure will begin here.');return;}
 if(name==='copy-invite'){
 try{await navigator.clipboard.writeText(state.shareLink);notice('Invitation link copied.');}
 catch{notice('Select and copy the invitation link above.',true);}
 return;
 }
 if(name==='resend')return withBusy(async()=>{
 if(!state.mobile)throw Error('Your mobile number is missing. Please return to signup.');
 const result=await verification('request',{mobile_number:state.mobile});
 restoreCode(result);
 $('verify-error').hidden=true;
 },'verify-error');
 if(name==='create-plan')return withBusy(async()=>{await createPlan();renderSubscription();},'global-toast');
 if(name==='add-seat')return withBusy(async()=>{await addOneSeat(Number(btn.dataset.id));},'global-toast');
 if(name==='add-all-seats')return withBusy(addAllSeats,'global-toast');
 if(name==='invite')return withBusy(createInvite,'global-toast');
}
async function formSubmit(e){
 const id=e.target.id;
 if(!['signup-form','signin-form','verify-form','child-form','accept-form','token-form'].includes(id))return;
 e.preventDefault();
 if(id==='signup-form')return withBusy(async()=>{
 const full_name=$('signup-name').value.trim(),mobile_number=$('signup-email').value.trim(),password=$('signup-password').value;
 if(!/^\+?[0-9]{10,15}$/.test(mobile_number))throw Error('Please enter a valid mobile number.');
 await request('auth/signup',{method:'POST',body:{full_name,mobile_number,password},auth:false});
 state.mobile=mobile_number;sessionStorage.setItem('kuyo_verification_mobile',mobile_number);
 $('verify-number').textContent=mobile_number;navigate('verify');
 try{restoreCode(await verification('request',{mobile_number}));}
 catch(err){showError('verify-error',err);}
 },'signup-notice');
 if(id==='signin-form')return withBusy(async()=>{
 const mobile_number=$('signin-email').value.trim(),password=$('signin-password').value;
 const r=await request('auth/login',{method:'POST',body:{mobile_number,password},auth:false});
 const token=r.authToken||r.auth_token||r.token;
 if(!token)throw Error('We could not complete sign-in. Please try again.');
 await startSession(token);
 },'signin-notice');
 if(id==='verify-form')return withBusy(async()=>{
 if(!state.mobile)throw Error('Please enter your mobile number again.');
 const r=await verification('confirm',{mobile_number:state.mobile,verification_code:$('verify-code').value.trim()});
 const token=r.authToken||r.auth_token||r.token;
 if(!token)throw Error('Your number was verified, but KUYO could not sign you in. Please use Sign in.');
 await startSession(token);
 },'verify-error');
 if(id==='child-form')return withBusy(async()=>{
 const display_name=$('child-name').value.trim(),grade_level_id=Number($('child-grade').value);
 if(!display_name||!grade_level_id)throw Error('Please enter a name and select a grade.');
 const request_key=crypto.randomUUID?.()||String(Date.now())+'-'+Math.random().toString(36).slice(2);
 const r=await request('parent/child_add',{method:'POST',body:{display_name,grade_level_id,request_key}});
 if(r?.success===false)throw Error('Your child could not be added.');
 await loadFamily();
 if(state.subscription){const child=state.children.find(g=>childName(g)===display_name&&!seatFor(sid(g)));if(child){try{await addOneSeat(sid(child));}catch{ /* Child is saved; family plan can be reconciled from the subscription screen. */ }}}
 if(state.invite)navigate('acceptinvite');else navigate('home');
 },'child-error');
 if(id==='token-form'){state.invite=$('invite-token').value.trim();sessionStorage.setItem('kuyo_pending_invitation',state.invite);navigate('acceptinvite');return;}
 if(id==='accept-form')return withBusy(async()=>{
 const student_id=Number($('accept-child').value);
 if(!student_id||!state.invite)throw Error('Please choose a child and check the invitation.');
 await request('parent/subscription_invite_accept',{method:'POST',body:{student_id,invitation_token:state.invite}});
 state.invite='';sessionStorage.removeItem('kuyo_pending_invitation');
 await loadFamily();navigate('home');notice('Invitation accepted.');
 },'accept-error');
}
function click(e){
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.password){
   const field=$(b.dataset.password);if(!field)return;
   const reveal=field.type==='password';field.type=reveal?'text':'password';
   b.textContent=reveal?'Hide':'Show';
   b.setAttribute('aria-label',reveal?'Hide password':'Show password');
   return;
 }
 if(b.dataset.nav){
 e.preventDefault();
 const id=b.dataset.nav;
 if(id==='childadd'){$('child-name').value='';$('child-error').hidden=true;}
 navigate(id);return;
 }
 if(b.dataset.task){e.preventDefault();task(b);return;}
 if(b.dataset.go){e.preventDefault();navigate(b.dataset.go);}
}
function prepareOriginalForms(){
 for(const prefix of ['signup','signin']){
 const input=$(prefix+'-email'),label=input?.previousElementSibling;
 if(input){input.type='tel';input.inputMode='tel';input.autocomplete='tel';input.placeholder='09XXXXXXXXX';}
 if(label)label.textContent='Mobile number';
 }
 const legal=document.querySelector('#signup .legal');
 if(legal)legal.textContent='Your account helps us keep your family’s learning private and secure.';
}
async function init(){
 storeInviteLink();createViews();prepareOriginalForms();
 document.addEventListener('submit',formSubmit);
 document.addEventListener('click',click);
 const current=location.hash.slice(1);
 if(state.token){
 try{await Promise.all([loadGrades(),loadFamily()]);navigate(state.invite?'acceptinvite':state.children.length?'home':'childadd');}
 catch(err){if(err.status===401||err.status===403){signOut();}else{navigate('home');notice('Could not load your family. Please try again.',true);}}
 }else if(state.mobile&&current!=='signin'&&current!=='signup'){
 $('verify-number').textContent=state.mobile;
 if(/^\d{6}$/.test(state.code))$('verify-code').value=state.code;
 navigate('verify');
 }else if(['signup','signin','welcome'].includes(current))navigate(current);
 else navigate('welcome');
}
init();
})();