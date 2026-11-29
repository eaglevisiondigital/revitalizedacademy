(()=>{
  "use strict";
  const client=window.RA_MEMBER_CLIENT;
  const root=document.getElementById("rm-recipes-card");
  if(!client||!root)return;
  const el=id=>document.getElementById(id);
  let rows=[],loaded=false,loading=false,request=0,active=null,detailRequest=0,diaryRequest=0,readyListener=null,diaryTimer=null;
  const node=(tag,text,className)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(className)n.className=className;return n;};
  const safeImage=value=>{try{const u=new URL(value);return u.protocol==="https:"?u.href:null;}catch{return null;}};
  const nutritionSummary=nutrition=>{
    const n=nutrition||{};
    const known=v=>typeof v==="number"&&Number.isFinite(v)||typeof v==="string"&&v.trim()!==""&&Number.isFinite(Number(v));
    return [
      known(n.energy_kcal)?Math.round(Number(n.energy_kcal))+" kcal":null,
      known(n.protein_g)?Number(n.protein_g).toFixed(1)+" g protein":null,
      known(n.carbohydrate_g)?Number(n.carbohydrate_g).toFixed(1)+" g carbs":null,
      known(n.fat_g)?Number(n.fat_g).toFixed(1)+" g fat":null
    ].filter(Boolean).join(" · ")||"Nutrition details available in the recipe";
  };
  function render(){
    const query=(el("rm-recipes-search").value||"").trim().toLowerCase();
    const type=el("rm-recipes-filter").value;
    const visible=rows.filter(row=>{
      const matchesText=!query||[row.title,row.meal_type,...(row.tags||[])].join(" ").toLowerCase().includes(query);
      const matchesType=type==="all"||row.meal_type===type;
      return matchesText&&matchesType;
    });
    const list=el("rm-recipes-list");list.replaceChildren();
    el("rm-recipes-count").textContent=visible.length+" Recipes";
    if(!visible.length){
      list.append(node("div",rows.length?"No recipes match those filters.":"Your approved recipe library is being prepared.","rm-recipes-empty"));
      return;
    }
    visible.forEach(row=>{
      const card=node("article",undefined,"rm-recipes-item");
      const imageUrl=safeImage(row.image_url);
      if(imageUrl){const image=node("img");image.src=imageUrl;image.alt=row.image_alt||row.title;image.loading="lazy";card.append(image);}
      const body=node("div",undefined,"rm-recipes-copy");
      body.append(node("p",String(row.meal_type||"recipe").replaceAll("_"," ").toUpperCase(),"rm-recipes-kicker"));
      body.append(node("h3",row.title));
      body.append(node("p",nutritionSummary(row.nutrition),"rm-recipes-nutrition"));
      const meta=[row.servings?row.servings+" servings":null,row.prep_minutes?row.prep_minutes+" min prep":null,row.cook_minutes?row.cook_minutes+" min cook":null].filter(Boolean).join(" · ");
      if(meta)body.append(node("small",meta));
      if(row.instructions)body.append(node("p",String(row.instructions).split(/\\r?\\n/)[0].slice(0,180),"rm-recipes-description"));
      const actions=node("div",undefined,"rm-recipes-actions");
      const detail=node("button","View Recipe");detail.type="button";detail.addEventListener("click",()=>openDetail(row));
      const log=node("button","Log to Diary");log.type="button";log.className="primary";log.addEventListener("click",()=>logRecipe(row));
      actions.append(detail,log);body.append(actions);card.append(body);list.append(card);
    });
  }
  async function load(force=false){
    if(loading||loaded&&!force)return;
    const token=++request;loading=true;
    el("rm-recipes-status").textContent="Loading approved recipes...";
    const {data,error}=await client.from("recipes")
      .select("id,title,meal_type,servings,prep_minutes,cook_minutes,instructions,nutrition,tags,image_url,image_alt,nutrition_calculated_at")
      .eq("status","published").order("title").limit(150);
    if(token!==request)return;
    loading=false;
    if(error){el("rm-recipes-status").textContent="Recipes could not be loaded right now. Please try again.";return;}
    rows=data||[];loaded=true;render();
    el("rm-recipes-status").textContent=rows.length?"Approved recipes from your ReVitalized library.":"No published recipes are available yet.";
  }
  async function openDetail(row){
    const token=++detailRequest;
    active=row;
    const modal=el("rm-recipe-detail-modal");
    el("rm-recipe-detail-title").textContent=row.title||"Recipe";
    el("rm-recipe-detail-meta").textContent=[row.servings?row.servings+" servings":null,row.prep_minutes?row.prep_minutes+" min prep":null,row.cook_minutes?row.cook_minutes+" min cook":null].filter(Boolean).join(" · ");
    el("rm-recipe-detail-nutrition").textContent=nutritionSummary(row.nutrition);
    el("rm-recipe-detail-description").textContent=row.description||"";
    const instructions=el("rm-recipe-detail-steps");instructions.replaceChildren();
    const steps=String(row.instructions||"").split(/\r?\n/).map(v=>v.trim()).filter(Boolean);
    if(steps.length)steps.forEach((step,index)=>instructions.append(node("li",step)));
    else instructions.append(node("li","Preparation instructions are being reviewed."));
    const ingredients=el("rm-recipe-detail-ingredients");ingredients.replaceChildren(node("li","Loading ingredients..."));
    modal.classList.remove("hidden");modal.setAttribute("aria-hidden","false");
    const {data,error}=await client.from("recipe_ingredients").select("ingredient,quantity,unit,note,sort_order").eq("recipe_id",row.id).order("sort_order");
    if(token!==detailRequest||active!==row)return;
    if(error){ingredients.replaceChildren(node("li","Ingredients could not be loaded."));return;}
    ingredients.replaceChildren();
    if(!data?.length)ingredients.append(node("li","Ingredient details are being prepared."));
    else data.forEach(item=>{
      const amount=[item.quantity,item.unit].filter(Boolean).join(" ");
      ingredients.append(node("li",[amount,item.ingredient,item.note].filter(Boolean).join(" · ")));
    });
  }
  function closeDetail(){detailRequest++;el("rm-recipe-detail-modal").classList.add("hidden");el("rm-recipe-detail-modal").setAttribute("aria-hidden","true");active=null;}
  function cancelDiary(){diaryRequest++;if(readyListener)document.removeEventListener("ra:member-nutrition-sources-ready",readyListener);if(diaryTimer!==null)window.clearTimeout(diaryTimer);readyListener=null;diaryTimer=null;}
  function logRecipe(row){
    cancelDiary();const token=diaryRequest;
    const nav=document.querySelector('[data-member-screen="meal-plans"]');
    const apply=()=>{
      if(token!==diaryRequest)return false;
      const source=el("rm-nutrition-source");
      if(!source)return false;
      const value="recipe:"+row.id;
      if(![...source.options].some(option=>option.value===value))return false;
      source.value=value;source.dispatchEvent(new Event("change",{bubbles:true}));
      el("rm-nutrition-quantity").value="1";
      el("rm-nutrition-slot").focus();
      return true;
    };
    const onReady=()=>{if(token!==diaryRequest)return;if(!apply())el("rm-nutrition-diary-status").textContent="This recipe is not currently available for diary logging. Refresh the Meal Plans screen or ask your coach.";};
    readyListener=onReady;document.addEventListener("ra:member-nutrition-sources-ready",onReady,{once:true});
    if(nav)nav.click();
    if(!apply())diaryTimer=window.setTimeout(()=>{
      if(token!==diaryRequest)return;
      document.removeEventListener("ra:member-nutrition-sources-ready",onReady);
      if(!apply())el("rm-nutrition-diary-status").textContent="This recipe is not currently available for diary logging. Refresh the Meal Plans screen or ask your coach.";
    },2500);else cancelDiary();
    closeDetail();
  }
  el("rm-recipes-search").addEventListener("input",render);
  el("rm-recipes-filter").addEventListener("change",render);
  el("rm-recipes-refresh").addEventListener("click",()=>load(true));
  document.querySelectorAll("[data-recipe-detail-close]").forEach(n=>n.addEventListener("click",closeDetail));
  document.addEventListener("ra:member-screen-changed",event=>{if(event.detail?.screen==="recipes")void load();});
  document.addEventListener("ra:member-dashboard-loaded",()=>{loaded=false;if(document.getElementById("rm-member-content")?.dataset.activeScreen==="recipes")void load(true);});
  document.addEventListener("ra:member-access-reset",()=>{request++;loading=false;loaded=false;rows=[];cancelDiary();closeDetail();el("rm-recipes-search").value="";el("rm-recipes-filter").value="all";render();el("rm-recipes-status").textContent="";for(const id of ["rm-recipe-detail-title","rm-recipe-detail-meta","rm-recipe-detail-nutrition","rm-recipe-detail-description","rm-recipe-detail-steps","rm-recipe-detail-ingredients"])el(id).replaceChildren();});
  if(document.getElementById("rm-member-content")?.dataset.activeScreen==="recipes")void load();
})();
