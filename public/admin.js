const list=document.getElementById("feedbackList");
const statusBox=document.getElementById("status");
const searchInput=document.getElementById("searchInput");
const categoryFilter=document.getElementById("categoryFilter");
const refreshButton=document.getElementById("refreshButton");
const loginPanel=document.getElementById("loginPanel");
const dashboard=document.getElementById("dashboard");
const loginForm=document.getElementById("loginForm");
const loginMessage=document.getElementById("loginMessage");
const logoutButton=document.getElementById("logoutButton");
let debounce;
function showStatus(message){statusBox.textContent=message;statusBox.hidden=false;}
function element(tag,className,text){const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node;}
function formatDate(value){const date=new Date(value.replace(" ","T")+"Z");return Number.isNaN(date.getTime())?value:date.toLocaleString();}
function showLogin(message=""){loginPanel.hidden=false;dashboard.hidden=true;loginMessage.textContent=message;}
function showDashboard(){loginPanel.hidden=true;dashboard.hidden=false;loadFeedback();}
async function checkSession(){
  try{
    const response=await fetch("/api/admin/session",{credentials:"same-origin",cache:"no-store"});
    if(response.ok){showDashboard();return;}
    showLogin(response.status===503?"Admin login has not been configured yet. Ask the account administrator to add the Worker secrets.":"Sign in to access the private dashboard.");
  }catch{showLogin("Could not connect to the server. Please try again.");}
}
loginForm.addEventListener("submit",async event=>{
  event.preventDefault();
  const button=loginForm.querySelector("button");
  const password=document.getElementById("adminPassword").value;
  button.disabled=true;loginMessage.textContent="Signing in…";
  try{
    const response=await fetch("/api/admin/login",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({password})});
    const data=await response.json();
    if(!response.ok||!data.ok)throw new Error(data.error||"Sign-in failed.");
    loginForm.reset();showDashboard();
  }catch(error){loginMessage.textContent=error.message;}
  finally{button.disabled=false;}
});
logoutButton.addEventListener("click",async()=>{
  await fetch("/api/admin/logout",{method:"POST",credentials:"same-origin"});
  showLogin("You have been signed out.");
});
async function loadFeedback(){
  refreshButton.disabled=true;list.replaceChildren();showStatus("Loading feedback…");
  const params=new URLSearchParams();
  if(searchInput.value.trim())params.set("search",searchInput.value.trim());
  if(categoryFilter.value)params.set("category",categoryFilter.value);
  try{
    const response=await fetch("/api/admin/feedback?"+params.toString(),{credentials:"same-origin",cache:"no-store"});
    if(response.status===401){showLogin("Your session expired. Please sign in again.");return;}
    const data=await response.json();
    if(!response.ok||!data.ok)throw new Error(data.error||"Could not load feedback.");
    document.getElementById("totalCount").textContent=data.stats.total??0;
    document.getElementById("newCount").textContent=data.stats.new_count??0;
    statusBox.hidden=true;
    if(!data.feedback.length){showStatus("No feedback found.");return;}
    for(const item of data.feedback){
      const card=element("article","feedback-item");
      const head=element("div","item-head");
      const details=element("div","");
      details.append(element("div","item-title",item.name||"Anonymous"));
      details.append(element("div","meta",(item.email||"No email provided")+" · "+formatDate(item.created_at)));
      head.append(details,element("span","category",item.category));
      const message=element("p","message",item.message);
      const actions=element("div","");
      const remove=element("button","delete","Delete");
      remove.type="button";remove.addEventListener("click",()=>deleteFeedback(item.id,remove));
      actions.append(remove);card.append(head,message,actions);list.append(card);
    }
  }catch(error){showStatus(error.message);}
  finally{refreshButton.disabled=false;}
}
async function deleteFeedback(id,button){
  if(!confirm("Delete this feedback permanently?"))return;
  button.disabled=true;
  try{
    const response=await fetch("/api/admin/feedback?id="+encodeURIComponent(id),{method:"DELETE",credentials:"same-origin"});
    const data=await response.json();
    if(!response.ok||!data.ok)throw new Error(data.error||"Delete failed.");
    await loadFeedback();
  }catch(error){showStatus(error.message);button.disabled=false;}
}
refreshButton.addEventListener("click",loadFeedback);
categoryFilter.addEventListener("change",loadFeedback);
searchInput.addEventListener("input",()=>{clearTimeout(debounce);debounce=setTimeout(loadFeedback,300);});
checkSession();
