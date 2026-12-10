const list=document.getElementById("feedbackList");
const statusBox=document.getElementById("status");
const searchInput=document.getElementById("searchInput");
const categoryFilter=document.getElementById("categoryFilter");
const refreshButton=document.getElementById("refreshButton");
let debounce;
function showStatus(message){statusBox.textContent=message;statusBox.hidden=false;}
function element(tag,className,text){const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node;}
function formatDate(value){const date=new Date(value.replace(" ","T")+"Z");return Number.isNaN(date.getTime())?value:date.toLocaleString();}
async function loadFeedback(){
  refreshButton.disabled=true;list.replaceChildren();showStatus("Loading feedback…");
  const params=new URLSearchParams();
  if(searchInput.value.trim())params.set("search",searchInput.value.trim());
  if(categoryFilter.value)params.set("category",categoryFilter.value);
  try{
    const response=await fetch("/api/admin/feedback?"+params.toString(),{credentials:"same-origin",cache:"no-store"});
    if(response.status===401){document.getElementById("accessNotice").hidden=false;showStatus("Sign in through Cloudflare Access to use the admin dashboard.");return;}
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
      remove.type="button";
      remove.addEventListener("click",()=>deleteFeedback(item.id,remove));
      actions.append(remove);
      card.append(head,message,actions);list.append(card);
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
loadFeedback();
