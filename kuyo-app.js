/* KUYO parent onboarding — frontend, Xano is authoritative for accounts and child access. */
(()=>{'use strict';
const CONFIG=window.KUYO_CONFIG||{};
let API=(CONFIG.apiBaseUrl||localStorage.getItem('kuyo_api_base')||'').replace(/\/+$/,'');
const TRIAL=Number(CONFIG.trialSessionsPerChild)||5;
const state={token:localStorage.getItem('kuyo_parent_token')||'',user:null,children:[],subscription:null,seats:[],grades:[],mobile:sessionStorage.getItem('kuyo_verification_mobile')||'',invite:sessionStorage.getItem('kuyo_pending_invitation')||'',testCode:sessionStorage.getItem('kuyo_test_verification_code')||'',busy:false,invitationUrl:''};
const $=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pretty=(value)=>value?String(value).replace(/_/g,' ').replace(/\b\w/g,c=>c.toUpperCase()):'Pending';
const backButton='<button type="button" class="back" data-go="home" aria-label="Back to your family"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m15 18-6-6 6-6"/></svg></button>';
const h=(right='',back=true)=>'<header class="top">'+(back?backButton:'<div class="brand">KUYO</div>')+(back?'<div class="brand">KUYO</div>':'')+(right||'<span style="width:41px"></span>')+'</header>';
const title=(eyebrow,heading,copy)=>'<span class="eyebrow">'+eyebrow+'</span><h2 class="section-title">'+heading+'</h2><p class="section-copy">'+copy+'</p>';
const button=(label,action='home',cls='secondary')=>'<button type="button" class="'+cls+'" data-go="'+action+'">'+label+'</button>';
const message=(id)=>'<div class="full-error" role="alert" id="'+id+'" hidden></div>';
const formview=(id,head,body)=>{const section=document.createElement('section');section.id=id;section.className='view view--app';section.hidden=true;section.innerHTML=head+'<div class="app-body">'+body+'</div>';document.querySelector('.site').appendChild(section);};
function notify(text,isError=false){const box=$('app-alert');if(!box)return;box.textContent=text;box.className=isError?'full-error':'banner';box.hidden=false;}
function clearAlert(){const box=$('app-alert');if(box)box.hidden=true;}
function showError(id,err){const box=$(id);if(box){box.textContent=err?.message||String(err);box.hidden=false;}else notify(err?.message||String(err),true);}
function setBusy(v){state.busy=v;document.querySelectorAll('button[type=submit],button[data-action]').forEach(x=>x.disabled=v);}
function tokenHeaders(){return state.token?{'Authorization':'Bearer '+state.token}:{};}
async function api(path,{method='GET',body=null,auth=true}={}){
 if(!API)throw Error('KUYO is not connected to the Xano API group yet. Add its base URL to kuyo-config.js before using real accounts.');
 const opts={method,headers:{'Accept':'application/json',...(auth?tokenHeaders():{})}};
 if(body!==null){opts.headers['Content-Type']='application/json';opts.body=JSON.stringify(body);}
 let response;
 try{response=await fetch(API+'/'+path.replace(/^\/+/,'') ,opts);}catch{throw Error('Could not reach KUYO. Please check your connection and the Xano API URL.');}
 const raw=await response.text();let data={};try{data=raw?JSON.parse(raw):{};}catch{throw Error('The KUYO server returned an unreadable response.');}
 if(!response.ok||data?.code?.startsWith('ERROR')||data?.success===false){const err=new Error(data?.message||data?.error||('Request failed ('+response.status+').'));err.status=response.status;err.code=data?.code||'';err.route=path;throw err;}
 return data;
}
async function verificationApi(type,body){
 const routes=['auth/mobile_verification_'+type,'_auth/mobile_verification_'+type];
 let notFound=null;
 for(const path of routes){
   try{return await api(path,{method:'POST',body,auth:false});}
   catch(err){
     if(err.status===404||err.code==='ERROR_CODE_NOT_FOUND'){notFound=err;continue;}
     throw err;
   }
 }
 const err=new Error('The verification endpoint was not found in the configured KUYO Xano API group. Checked /'+routes.join(' and /')+'. Please copy the full API request URL from Xano so we can connect it exactly.');
 err.code='VERIFICATION_ROUTE_NOT_FOUND';err.cause=notFound;throw err;
}
function showVerificationCode(data){
 const value=data?.test_code??data?.verification_code??data?.dev_verification_code??data?.sms_message?.verification_code??data?.sms_result?.test_code??data?.sms_result?.verification_code;
 const code=value===undefined||value===null?'':String(value).trim();
 const box=$('verify-test-panel'),display=$('verify-test-code'),input=$('verify-code');
 if(!box||!display||!input)return;
 if(/^\d{6}$/.test(code)){
   display.textContent=code;
   input.value=code;
   state.testCode=code;
   sessionStorage.setItem('kuyo_test_verification_code',code);
   box.hidden=false;
   $('verify-code-unavailable').hidden=true;
 }else{
   display.textContent='';
   input.value='';
   state.testCode='';
   sessionStorage.removeItem('kuyo_test_verification_code');
   box.hidden=true;
   $('verify-code-unavailable').hidden=false;
 }
}
function bodyList(data){if(Array.isArray(data))return data;if(Array.isArray(data?.items))return data.items;if(Array.isArray(data?.children))return data.children;if(Array.isArray(data?.records))return data.records;return [];}
const student=g=>g?g._la_student||g.student||g:{};
const seatFor=id=>state.seats.find(seat=>Number(seat.student_id)===Number(id));
function childName(g){const s=student(g);return s.display_name||s.first_name||s.name||'Your child';}
function gradeName(s){const found=state.grades.find(g=>Number(g.id)===Number(s.grade_level_id));return found?.grade_name||s.grade_name||(s.grade_level_id?'Grade information saved':'Grade not set');}
function navigate(id){if(!$(id))return;document.querySelectorAll('.view').forEach(section=>section.hidden=section.id!==id);if(id==='home')renderHome();if(id==='subscriptions')renderSubscription();if(id==='acceptinvite')renderAcceptance();if(id==='learn')renderLearn();clearAlert();const dest=id==='home'?'#home':'#'+id;history.replaceState(null,'',dest);window.scrollTo(0,0);}
function storeInviteFromLocation(){if(location.hash.startsWith('#invite=')){const token=decodeURIComponent(location.hash.slice(8));if(token.length>6&&token.length<500){state.invite=token;sessionStorage.setItem('kuyo_pending_invitation',token);}history.replaceState(null,'','#welcome');}}
async function loadGrades(){
 if(state.grades.length)return state.grades;
 try{const resp=await fetch(CONFIG.gradeApiUrl,{headers:{Accept:'application/json'}});if(!resp.ok)throw Error('Grade directory unavailable');const data=await resp.json();const grades=bodyList(data).filter(g=>g&&g.id!==undefined&&g.active!==false&&['K','G1','G2','G3','G4','G5','G6'].includes(g.grade_code));grades.sort((a,b)=>Number(a.grade_number)-Number(b.grade_number));state.grades=grades;return grades;}
 catch{state.grades=[{id:17,grade_code:'G2',grade_name:'Grade 2 (confirmed test grade)',grade_number:2,active:true}];return state.grades;}
}
function gradeOptions(){if(!state.grades.length)return '<option value="">Grade choices are unavailable — please check the connection</option>';return '<option value="">Select your child’s grade</option>'+state.grades.map(g=>'<option value="'+esc(g.id)+'">'+esc(g.grade_name)+'</option>').join('');}
async function openChildAdd(){await loadGrades();$('grade-level').innerHTML=gradeOptions();navigate('childadd');}
async function refreshFamily(){
 const results=await Promise.allSettled([api('auth/me'),api('parent/children'),api('parent/subscription')]);
 if(results[0].status==='fulfilled')state.user=results[0].value?.user||results[0].value?.parent||results[0].value;
 else if((results[0].reason?.message||'').toLowerCase().includes('authorization'))throw results[0].reason;
 if(results[1].status==='fulfilled')state.children=bodyList(results[1].value);
 else throw results[1].reason;
 if(results[2].status==='fulfilled'){const data=results[2].value;state.subscription=data?.subscription||null;state.seats=bodyList(data?.children||data?.seats||[]);}
 else{state.subscription=null;state.seats=[];const err=results[2].reason?.message||'';if(!/no subscription found/i.test(err))console.warn('Subscription could not load:',err);}
}
function userLabel(){return state.user?.full_name?.split(' ')[0]||state.user?.name?.split(' ')[0]||'there';}
function renderHome(){
 const body=$('home-body');const kids=state.children;
 const greeting=state.user?.full_name?'Hello, '+esc(userLabel())+'!':'Your family is growing!';
 let markup=title('A place for your family',greeting,'Every little learning journey starts here.');
 if(!kids.length){markup+='<div class="nothing"><div style="font-size:36px;margin-bottom:10px">🌱</div><h3>Who will learn with KUYO?</h3><p>Let’s introduce your first child.</p><div style="margin-top:19px">'+button('Add your first child','childadd','primary')+'</div></div>';}
 else{markup+='<div class="stack">'+kids.map((g,i)=>{const s=student(g),seat=seatFor(s.id||g.student_id),name=esc(childName(g));
 return '<div class="panel"><div class="card-row"><div class="avatar '+(i%2?'peach':'blue')+'">'+esc(childName(g).charAt(0).toUpperCase())+'</div><div class="card-text"><strong>'+name+'</strong><small>'+esc(gradeName(s))+'</small><small>'+esc(g.relationship||'Authorized guardian')+'</small></div></div><div class="card-actions"><button class="primary small" type="button" data-action="select-child" data-student-id="'+esc(s.id||g.student_id)+'">Start Learning</button>'+(state.subscription&&!seat?'<button class="secondary small" type="button" data-action="add-seat" data-student-id="'+esc(s.id||g.student_id)+'">Add to subscription</button>':'')+'</div>'+(seat?'<div style="margin-top:10px"><span class="pill '+esc(seat.status||'pending')+'">Subscription: '+esc(pretty(seat.status))+'</span></div>':'')+'</div>';}).join('')+'</div><div style="margin-top:13px">'+button('＋ Add another child','childadd')+'</div>';}
 markup+='<div style="height:23px"></div><h3 style="color:var(--green-dark);font-size:16px;margin:0 0 12px">Your family settings</h3><div class="actions-list">';
 markup+='<button class="action-row" type="button" data-go="subscriptions"><span class="action-icon">♡</span><span class="action-details"><strong>Family subscription</strong><small>'+(state.subscription?'Manage children and subscription seats':'Set up your family subscription')+'</small></span><span class="chevron">›</span></button>';
 markup+='<button class="action-row" type="button" data-go="invites"><span class="action-icon">✉</span><span class="action-details"><strong>Family invitations</strong><small>Invite a guardian to add their child to your plan</small></span><span class="chevron">›</span></button>';
 if(state.invite)markup+='<button class="action-row" type="button" data-go="acceptinvite"><span class="action-icon">✓</span><span class="action-details"><strong>You have an invitation</strong><small>Choose your child and accept the shared plan</small></span><span class="chevron">›</span></button>';
 markup+='<button class="action-row" type="button" data-go="account"><span class="action-icon">⚙</span><span class="action-details"><strong>My account</strong><small>Account information and sign out</small></span><span class="chevron">›</span></button></div>';
 body.innerHTML=markup;
}
function renderSubscription(){
 let markup=title('KUYO family plan','Your subscription','Keep the family together while each child learns in their own space.');
 if(!state.subscription){markup+='<div class="panel"><h3>Create your family subscription</h3><p>Your subscription begins in pending status. No payment will be collected yet.</p><div style="margin-top:17px"><button class="primary" data-action="create-subscription" type="button">Create Family Subscription</button></div></div>';}
 else{const s=state.subscription;markup+='<div class="panel panel--green"><div class="card-row"><div class="card-text"><strong>Family subscription #'+esc(s.id)+'</strong><small>'+esc(s.plan_code||'family_monthly')+'</small></div><span class="pill '+esc(s.status||'pending')+'">'+esc(pretty(s.status))+'</span></div><div class="divider-line"></div><div class="info-line"><span>Children on plan</span><b>'+state.seats.length+' / '+esc(s.max_children??8)+'</b></div><div class="info-line"><span>Billing</span><b>'+esc(pretty(s.billing_interval||'monthly'))+'</b></div><div class="info-line"><span>Pricing</span><b>Not configured yet</b></div></div>';
 markup+='<div style="height:21px"></div><h3 style="font-size:17px;color:var(--green-dark)">Subscription seats</h3>';
 if(state.seats.length){markup+='<div class="stack">'+state.seats.map(seat=>{const matched=state.children.find(g=>Number(g.student_id)===Number(seat.student_id));const name=matched?childName(matched):'Student '+seat.student_id;return '<div class="panel"><div class="card-row"><div class="avatar">#'+esc(seat.seat_number||'?')+'</div><div class="card-text"><strong>'+esc(name)+'</strong><small>Seat '+esc(seat.seat_number)+' · Student ID '+esc(seat.student_id)+'</small></div><span class="pill '+esc(seat.status||'pending')+'">'+esc(pretty(seat.status))+'</span></div></div>';}).join('')+'</div>';}else markup+='<div class="nothing"><h3>No child seats yet</h3><p>Add your child to reserve a place in this subscription.</p></div>';
 const available=state.children.filter(g=>!seatFor(g.student_id));
 if(available.length){markup+='<div style="height:16px"></div><h3 style="font-size:17px;color:var(--green-dark)">Add an authorized child</h3><div class="stack">'+available.map(g=>'<button class="secondary" type="button" data-action="add-seat" data-student-id="'+esc(g.student_id)+'">＋ Add '+esc(childName(g))+' to this subscription</button>').join('')+'</div>';}
 markup+='<div style="height:14px"></div>'+button('Invite another parent to share your plan','invites');}
 markup+='<div class="subtle-note"><strong>Payments are not enabled yet.</strong> The pricing and GCash/Maya connection will be added later. Creating a pending subscription does not activate paid learning access.</div>';
 $('subscription-body').innerHTML=markup;
}
function renderAcceptance(){
 const target=$('accept-body');
 let markup=title('An invitation for you','Share a family plan','Choose a child for whom you are an authorized guardian. The subscription owner will pay; your child’s learning records stay private.');
 if(!state.invite){markup+='<div class="panel"><h3>Enter your invitation</h3><p>Paste the invitation token you received.</p><form id="invite-token-form"><div class="field" style="margin-top:15px"><label for="invite-token-entry">Invitation token</label><input id="invite-token-entry" name="invitation_token" required placeholder="Paste invitation token"></div><button class="primary" type="submit">Continue</button></form></div>';}
 else if(!state.children.length){markup+='<div class="nothing"><h3>Introduce your child first</h3><p>Only an authorized guardian can attach a child to this plan.</p><div style="margin-top:16px">'+button('Add your child','childadd','primary')+'</div></div>';}
 else{markup+='<form id="accept-form"><div class="field"><label for="accept-student">Which child will join the plan?</label><select id="accept-student" name="student_id" required><option value="">Choose your child</option>'+state.children.map(g=>'<option value="'+esc(g.student_id)+'">'+esc(childName(g))+'</option>').join('')+'</select></div><button class="primary" type="submit">Accept Invitation</button></form><p class="helper">The invitation can only be used once. Child access permissions do not change.</p>';}
 target.innerHTML=markup;
}
function renderLearn(){
 const id=Number(sessionStorage.getItem('kuyo_selected_child'));const g=state.children.find(c=>Number(c.student_id)===id)||state.children[0];const name=childName(g||{display_name:'there'});
 $('learn-body').innerHTML='<div class="welcome-child"><div class="child-emoji" aria-hidden="true">📖</div><h2>Hi, '+esc(name)+'!</h2><p>I’m so happy you’re here! Would you like to try something fun together?</p><button class="primary" type="button" data-action="begin-learning">Let’s Begin →</button></div><div class="subtle-note" style="margin-top:21px">Our plan is to give each child '+TRIAL+' completed learning sessions free. The actual lessons and trial tracking are the next build phase. No sessions have been used here.</div>';
}
function renderAccount(){
 const u=state.user||{};$('account-body').innerHTML=title('Your account','Hello, '+esc(userLabel())+'!','Your parent account keeps your family’s learning access organized.')+'<div class="panel"><div class="info-line"><span>Name</span><b>'+esc(u.full_name||'—')+'</b></div><div class="info-line"><span>Mobile number</span><b>'+esc(u.mobile_number||state.mobile||'—')+'</b></div><div class="info-line"><span>Account status</span><b>'+esc(pretty(u.status||'active'))+'</b></div></div><div style="margin-top:19px"><button class="secondary" type="button" data-action="signout">Sign out</button></div><div class="subtle-note">Changing passwords and recovering accounts require a separate verified recovery API. We have not connected that yet.</div>';
}
function renderInvites(){
 let markup=title('Share a subscription','Family invitations','Invite another parent or authorized guardian to place their own child on your subscription. This does not give them access to your children’s learning records.');
 if(!state.subscription)markup+='<div class="nothing"><h3>Set up a subscription first</h3><p>You need a family subscription before creating an invitation.</p><div style="margin-top:17px">'+button('Set up subscription','subscriptions','primary')+'</div></div>';
 else{markup+='<div class="panel"><h3>Invite someone to your plan</h3><p>They’ll sign in to their own KUYO account, select their authorized child, then accept. Invitations expire after seven days.</p><div style="margin-top:16px"><button class="primary" type="button" data-action="generate-invite">Create Invitation Link</button></div></div>';
 if(state.invitationUrl)markup+='<div class="panel" style="margin-top:14px"><h3>Invitation link</h3><p>Copy and send this link privately.</p><div class="link-box" id="share-url">'+esc(state.invitationUrl)+'</div><div style="margin-top:13px"><button class="secondary" type="button" data-action="copy-invite">Copy link</button></div></div>';}
 $('invites-body').innerHTML=markup;}
function createScreens(){
 formview('setup',h().replace('data-go="home"','data-go="welcome"'),'<div class="form-wrap"><p class="kicker">Developer connection</p><h2 class="form-title">Connect KUYO to Xano</h2><p class="intro">Paste the Base URL for your KUYO API group (#53). This is a one-time browser setup for testing.</p><form id="setup-form"><div class="field"><label for="setup-api">KUYO API base URL</label><input type="url" id="setup-api" name="api_base" required placeholder="https://your-host.xano.io/api:YOUR-GROUP-ID"></div><button class="primary" type="submit">Save connection</button></form><div class="subtle-note">Use the KUYO API group URL, not the older curriculum group. This URL is public API routing information, never a private key or token.</div></div>');
 formview('verify',h('<span style="width:41px"></span>').replace('data-go="home"','data-go="signup"'),'<div class="form-wrap"><p class="kicker">One more little step</p><h2 class="form-title">Let’s make sure it’s you.</h2><p class="intro">Enter the verification code for your mobile number. SMS delivery is currently in test mode.</p><p class="helper" id="verify-number"></p><div class="test-code-panel" id="verify-test-panel" hidden><span>YOUR TEST VERIFICATION CODE</span><strong id="verify-test-code" aria-live="polite"></strong><small>The code is already entered below. Just tap Verify & Continue.</small></div><div class="subtle-note" id="verify-code-unavailable" hidden>KUYO has not received a test code from Xano. The test verification endpoint must return a <code>test_code</code> field before this screen can show it.</div><form id="verify-form"><div class="field"><label for="verify-code">Verification code</label><input id="verify-code" type="text" name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" placeholder="6-digit code" required></div><button class="primary" type="submit">Verify & Continue</button></form><div style="margin-top:15px"><button class="secondary" type="button" data-action="resend-code">Request a new code</button></div>'+message('verify-error')+'<p class="helper" style="margin-top:13px">During testing, KUYO will display and prefill the verification code supplied by Xano. Live SMS delivery will replace this before launch.</p></div>');
 formview('home',h('<button class="icon-btn" type="button" data-go="account" aria-label="My account">⚙</button>',false),'<div id="home-body"></div>');
 formview('childadd',h(),'<div class="form-wrap" style="justify-content:flex-start;padding-top:30px"><p class="kicker">Meet your child</p><h2 class="form-title">Who will be learning with KUYO?</h2><p class="intro">Every child learns a little differently. Let’s get to know yours.</p><form id="child-form"><div class="field"><label for="child-name">Your child’s first name</label><input id="child-name" name="display_name" maxlength="80" autocomplete="off" placeholder="What should KUYO call them?" required></div><div class="field"><label for="grade-level">What grade is your child in?</label><select id="grade-level" name="grade_level_id" required><option value="">Loading grade choices…</option></select></div><button class="primary" type="submit">Add Child</button></form>'+message('child-error')+'<div class="subtle-note">We only need a familiar name and grade to start. Your child’s learning level will be established through their actual work, not assumed from grade alone.</div></div>');
 formview('subscriptions',h(),'<div id="subscription-body"></div>');
 formview('invites',h(),'<div id="invites-body"></div>');
 formview('acceptinvite',h(),'<div id="accept-body"></div>');
 formview('learn',h(),'<div id="learn-body"></div>');
 formview('account',h(),'<div id="account-body"></div>');
 const alert=document.createElement('div');alert.id='app-alert';alert.hidden=true;alert.style.position='fixed';alert.style.bottom='18px';alert.style.left='50%';alert.style.transform='translateX(-50%)';alert.style.width='min(410px,calc(100vw - 35px))';alert.style.zIndex='99';alert.style.boxShadow='0 12px 28px rgba(0,0,0,.16)';document.body.appendChild(alert);
}
async function startSession(token){state.token=token;localStorage.setItem('kuyo_parent_token',token);sessionStorage.removeItem('kuyo_verification_mobile');sessionStorage.removeItem('kuyo_test_verification_code');state.mobile='';state.testCode='';await loadGrades();await refreshFamily();navigate(state.invite?'acceptinvite':state.children.length?'home':'childadd');if(!state.children.length)await openChildAdd();}
function signout(){state.token='';state.user=null;state.children=[];state.subscription=null;state.seats=[];localStorage.removeItem('kuyo_parent_token');navigate('welcome');}
async function callSafe(fn,errorId){if(state.busy)return;try{setBusy(true);await fn();}catch(err){showError(errorId,err);}finally{setBusy(false);}}
async function handleSubmit(e){
 const form=e.target;if(!form?.id)return;
 if(!['signup-form','signin-form','verify-form','child-form','accept-form','invite-token-form','setup-form'].includes(form.id))return;e.preventDefault();
 if(form.id==='setup-form'){const next=$('setup-api').value.trim().replace(/\/+$/,'');if(!/^https:\/\/[a-z0-9.-]+\/api:[a-zA-Z0-9_-]+$/i.test(next)){showError('app-alert',Error('Enter the base URL shown for your KUYO Xano API group, ending with /api:YOUR-GROUP-ID.'));return;}localStorage.setItem('kuyo_api_base',next);API=next;navigate('welcome');notify('KUYO is configured for this browser. You can now create your parent account.');return;}
 if(form.id==='signup-form')return callSafe(async()=>{
 const full_name=$('signup-name').value.trim(),mobile_number=$('signup-email').value.trim(),password=$('signup-password').value;
 if(!/^\+?[0-9]{10,15}$/.test(mobile_number))throw Error('Enter a valid mobile number, for example 09XXXXXXXXX.');
 const data=await api('auth/signup',{method:'POST',body:{full_name,mobile_number,password},auth:false});
 state.mobile=mobile_number;sessionStorage.setItem('kuyo_verification_mobile',mobile_number);$('verify-number').textContent=mobile_number;
 navigate('verify');$('verify-error').hidden=true;
 try{const verification=await verificationApi('request',{mobile_number});showVerificationCode(verification);}
 catch(error){showError('verify-error',Error('Your account was created, but the verification code was not requested: '+error.message+' Use Request a new code to retry.'));}
 },'signup-notice');
 if(form.id==='signin-form')return callSafe(async()=>{const mobile_number=$('signin-email').value.trim(),password=$('signin-password').value;const data=await api('auth/login',{method:'POST',body:{mobile_number,password},auth:false});const token=data.authToken||data.auth_token||data.token;if(!token)throw Error('Login succeeded but Xano did not return an authentication token.');state.mobile=mobile_number;await startSession(token);},'signin-notice');
 if(form.id==='verify-form')return callSafe(async()=>{if(!state.mobile)throw Error('Mobile number missing. Return to signup first.');const data=await verificationApi('confirm',{mobile_number:state.mobile,verification_code:$('verify-code').value.trim()});const token=data.authToken||data.auth_token||data.token;if(!token)throw Error('Verification did not return a login token.');await startSession(token);},'verify-error');
 if(form.id==='child-form')return callSafe(async()=>{const display_name=$('child-name').value.trim(),grade_level_id=Number($('grade-level').value);if(!grade_level_id)throw Error('Please select a grade from the KUYO grade directory.');const request_key=crypto.randomUUID?crypto.randomUUID():String(Date.now())+'-'+Math.random().toString(36).slice(2);await api('parent/child_add',{method:'POST',body:{display_name,grade_level_id,request_key}});await refreshFamily();if(state.invite)navigate('acceptinvite');else navigate('home');},'child-error');
 if(form.id==='invite-token-form'){const token=$('invite-token-entry').value.trim();if(!token)return;state.invite=token;sessionStorage.setItem('kuyo_pending_invitation',token);navigate('acceptinvite');return;}
 if(form.id==='accept-form')return callSafe(async()=>{const student_id=Number($('accept-student').value);if(!student_id||!state.invite)throw Error('Choose a child and provide the invitation.');await api('parent/subscription_invite_accept',{method:'POST',body:{student_id,invitation_token:state.invite}});state.invite='';sessionStorage.removeItem('kuyo_pending_invitation');await refreshFamily();navigate('home');notify('Invitation accepted! Your child has been added to the shared subscription.');},'app-alert');
}
async function handleAction(button){
 const action=button.dataset.action;
 if(action==='signout'){signout();return;}
 if(action==='select-child'){sessionStorage.setItem('kuyo_selected_child',button.dataset.studentId);navigate('learn');return;}
 if(action==='begin-learning'){notify('The learning screen is our next build phase. No trial session has been used.');return;}
 if(action==='copy-invite'){try{await navigator.clipboard.writeText(state.invitationUrl);notify('Invitation link copied.');}catch{notify('Copy the invitation link shown above.',true);}return;}
 if(action==='resend-code'){return callSafe(async()=>{const verification=await verificationApi('request',{mobile_number:state.mobile});showVerificationCode(verification);$('verify-error').hidden=true;},'verify-error');}
 if(action==='create-subscription'){return callSafe(async()=>{await api('parent/subscription_create',{method:'POST',body:{}});await refreshFamily();renderSubscription();notify('Family subscription created in pending status.');},'app-alert');}
 if(action==='add-seat'){return callSafe(async()=>{await api('parent/subscription_child_add',{method:'POST',body:{student_id:Number(button.dataset.studentId)}});await refreshFamily();navigate('subscriptions');notify('Child added to your subscription.');},'app-alert');}
 if(action==='generate-invite'){return callSafe(async()=>{const data=await api('parent/subscription_invite',{method:'POST',body:{}});const tok=data.invitation_token;if(!tok)throw Error('The server did not return an invitation token.');state.invitationUrl=location.origin+location.pathname+'#invite='+encodeURIComponent(tok);renderInvites();notify('Invitation created. Copy the link and send it privately.');},'app-alert');}
}
function bind(){
 document.addEventListener('click',e=>{const action=e.target.closest('[data-action]');if(action){e.preventDefault();handleAction(action);return;}const target=e.target.closest('[data-go]');if(!target)return;e.preventDefault();const id=target.dataset.go;if(id==='childadd'){openChildAdd();return;}if(id==='invites')renderInvites();if(id==='account')renderAccount();navigate(id);});
 document.addEventListener('submit',handleSubmit);
 document.querySelectorAll('[data-password]').forEach(button=>button.addEventListener('click',()=>{const field=$(button.dataset.password);const show=field.type==='password';field.type=show?'text':'password';button.textContent=show?'Hide':'Show';button.setAttribute('aria-label',(show?'Hide':'Show')+' password');}));
}
async function init(){
 storeInviteFromLocation();createScreens();bind();if(API&&$('setup-api'))$('setup-api').value=API;
 $('signup-email').type='tel';$('signup-email').inputMode='tel';$('signup-email').autocomplete='tel';$('signup-email').placeholder='09XXXXXXXXX';$('signup-email').previousElementSibling.textContent='Mobile number';
 $('signin-email').type='tel';$('signin-email').inputMode='tel';$('signin-email').autocomplete='tel';$('signin-email').placeholder='09XXXXXXXXX';$('signin-email').previousElementSibling.textContent='Mobile number';
 $('signup-email').required=true;$('signin-email').required=true;
 document.querySelector('#signup .legal').textContent='KUYO uses mobile verification to protect your account. We will add the final privacy and consent documents before public launch.';
 const initial=location.hash.replace('#','');
 if(state.token){try{await loadGrades();await refreshFamily();navigate(state.invite?'acceptinvite':'home');}catch(err){if(/auth|token|unauthorized|expired|active/i.test(err.message)){signout();}else{navigate('home');notify('We could not load your family information: '+err.message,true);}}}
 else if(state.mobile && !['signin','signup','setup'].includes(initial)){
   $('verify-number').textContent=state.mobile;
   if(state.testCode)showVerificationCode({test_code:state.testCode});
   navigate('verify');
 }
 else if(initial==='verify')navigate('signup');
 else if(['signin','signup','welcome','setup'].includes(initial))navigate(initial);
 else navigate('welcome');
}
init();
})();