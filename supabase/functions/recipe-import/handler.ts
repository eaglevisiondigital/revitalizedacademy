import { allowedOrigins, edgeEnvironment, configurationError } from "../_shared/environment.ts";
import { callerClient, assertStaffAction } from "../_shared/authorization.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { unzipSync, strFromU8 } from "npm:fflate@0.8.2";

const MAX_BYTES = 25 * 1024 * 1024;
const BUCKET = "recipe-imports";
// Keep paid vision extraction disabled in this preview until David explicitly approves a provider and usage budget.
const AI_EXTRACTION_ENABLED_FOR_PREVIEW = false;
const MIME_BY_EXT: Record<string,string> = {
  csv:"text/csv", txt:"text/plain", md:"text/markdown", pdf:"application/pdf",
  jpg:"image/jpeg", jpeg:"image/jpeg", png:"image/png", webp:"image/webp",
  doc:"application/msword",
  docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  rtf:"application/rtf"
};
const ALLOWED_MIME = new Set([...Object.values(MIME_BY_EXT),"application/vnd.ms-excel"]);

type IngredientDraft = { name:string; quantity:number|null; unit:string|null; note:string|null };
type NutritionValue = { nutrient_key:string; value:number|null; unit:string|null; basis:string|null };
type RecipeDraft = {
  title:string; description:string|null; meal_type:string; servings:number|null;
  prep_minutes:number|null; cook_minutes:number|null; ingredients:IngredientDraft[];
  steps:string[]; nutrition_values:NutritionValue[]; tags:string[]; warnings:string[];
};

function cors(origin:string|null) {
  const env=edgeEnvironment();
  const safe=origin&&allowedOrigins.has(origin)?origin:env.appOrigin;
  return {
    "Access-Control-Allow-Origin":safe,
    "Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods":"POST, OPTIONS",
    "Vary":"Origin"
  };
}
function json(origin:string|null,data:unknown,status=200) {
  return new Response(JSON.stringify(data),{
    status,headers:{...cors(origin),"Content-Type":"application/json","Cache-Control":"no-store"}
  });
}
function safeName(value:string) {
  return value.replace(/[^A-Za-z0-9._-]+/g,"-").replace(/-+/g,"-").replace(/^-|-$/g,"").slice(0,160)||"recipe-source";
}
function extOf(name:string) { return (name.split(".").pop()||"").toLowerCase(); }
function inferredMime(file:File) {
  const extension=extOf(file.name);
  if(extension==="csv"&&["","application/octet-stream","application/csv","application/vnd.ms-excel"].includes(file.type)){
    return "text/csv";
  }
  return file.type||MIME_BY_EXT[extension]||"application/octet-stream";
}
function sourceKind(mime:string,ext:string):string {
  if(mime==="text/csv"||mime==="application/csv"||ext==="csv")return "cronometer_csv";
  if(mime.startsWith("image/"))return "image";
  if(mime==="application/pdf"||ext==="pdf")return "pdf";
  if(mime==="text/plain"||mime==="text/markdown"||ext==="txt"||ext==="md")return "typed_text";
  return "document";
}
async function signatureMatches(file:File,mime:string) {
  const bytes=new Uint8Array(await file.slice(0,512).arrayBuffer());
  const starts=(sig:number[])=>sig.every((v,i)=>bytes[i]===v);
  if(mime==="application/pdf")return bytes.length>=5&&String.fromCharCode(...bytes.slice(0,5))==="%PDF-";
  if(mime==="image/jpeg")return bytes.length>=3&&starts([0xff,0xd8,0xff]);
  if(mime==="image/png")return bytes.length>=8&&starts([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]);
  if(mime==="image/webp")return bytes.length>=12&&String.fromCharCode(...bytes.slice(0,4))==="RIFF"&&String.fromCharCode(...bytes.slice(8,12))==="WEBP";
  if(mime==="application/msword")return bytes.length>=8&&starts([0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1]);
  if(mime.includes("wordprocessingml"))return bytes.length>=4&&starts([0x50,0x4b,0x03,0x04]);
  if(mime==="application/rtf")return bytes.length>=5&&String.fromCharCode(...bytes.slice(0,5))==="{\\rtf";
  if(mime==="text/csv"||mime==="application/csv"||mime==="application/vnd.ms-excel"||mime==="text/plain"||mime==="text/markdown")return !bytes.includes(0);
  return false;
}
async function sha256(file:File) {
  const digest=await crypto.subtle.digest("SHA-256",await file.arrayBuffer());
  return [...new Uint8Array(digest)].map(v=>v.toString(16).padStart(2,"0")).join("");
}
function numberOrNull(value:unknown):number|null {
  if(value===null||value===undefined||String(value).trim()==="")return null;
  const n=Number(String(value).replace(/,/g,""));
  return Number.isFinite(n)?n:null;
}
function normalizeHeader(value:string) { return value.toLowerCase().replace(/[^a-z0-9]+/g," ").trim(); }
function parseCsv(text:string):string[][] {
  const rows:string[][]=[];let row:string[]=[];let cell="";let quoted=false;
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(ch==='"'&&quoted&&text[i+1]==='"'){cell+='"';i++;continue;}
    if(ch==='"'){quoted=!quoted;continue;}
    if(ch===","&&!quoted){row.push(cell.trim());cell="";continue;}
    if((ch==="\n"||ch==="\r")&&!quoted){
      if(ch==="\r"&&text[i+1]==="\n")i++;
      row.push(cell.trim());cell="";
      if(row.some(v=>v!==""))rows.push(row);
      row=[];continue;
    }
    cell+=ch;
  }
  row.push(cell.trim());if(row.some(v=>v!==""))rows.push(row);
  return rows;
}
function pick(headers:string[],row:string[],aliases:string[]) {
  const index=headers.findIndex(h=>aliases.includes(h));
  return index<0?null:row[index]??null;
}
function csvDraft(text:string,filename:string):RecipeDraft {
  const rows=parseCsv(text);
  const empty:RecipeDraft={title:filename.replace(/\.[^.]+$/,"").replace(/[_-]+/g," ").trim(),description:null,meal_type:"other",servings:null,prep_minutes:null,cook_minutes:null,ingredients:[],steps:[],nutrition_values:[],tags:[],warnings:[]};
  if(rows.length<2){empty.warnings.push("CSV has no data rows; verify that this is a Cronometer custom-recipe export.");return empty;}
  const headers=rows[0].map(normalizeHeader);
  const titleAliases=["recipe","recipe name","title"];
  const ingredientAliases=["ingredient","ingredients","food","food name","item","ingredient name","description"];
  const quantityAliases=["quantity","amount","qty"];
  const unitAliases=["unit","units","measure","serving unit","portion"];
  const noteAliases=["note","notes","preparation note"];
  const stepAliases=["instructions","instruction","directions","direction","method","steps","step"];
  const servingsAliases=["servings","serves","yield","number of servings"];
  const prepAliases=["prep minutes","prep time","preparation time"];
  const cookAliases=["cook minutes","cook time","cooking time"];
  const title=rows.slice(1).map(r=>pick(headers,r,titleAliases)).find(v=>v&&v.trim())||null;
  if(title)empty.title=title.trim();
  empty.servings=numberOrNull(pick(headers,rows[1],servingsAliases));
  empty.prep_minutes=numberOrNull(pick(headers,rows[1],prepAliases));
  empty.cook_minutes=numberOrNull(pick(headers,rows[1],cookAliases));
  for(const row of rows.slice(1)){
    const name=pick(headers,row,ingredientAliases);
    const quantity=numberOrNull(pick(headers,row,quantityAliases));
    const unit=pick(headers,row,unitAliases);
    const note=pick(headers,row,noteAliases);
    if(name&&name.trim())empty.ingredients.push({name:name.trim(),quantity,unit:unit?.trim()||null,note:note?.trim()||null});
    const steps=pick(headers,row,stepAliases);
    if(steps&&steps.trim())empty.steps.push(...steps.split(/\r?\n|\s*\d+[.)]\s*/).map(v=>v.trim()).filter(Boolean));
  }
  const nutrientAliases:[string,string[]][]=[
    ["energy_kcal",["calories","energy","energy kcal","kcal"]],
    ["protein_g",["protein","protein g","protein grams"]],
    ["carbohydrate_g",["carbs","carbohydrates","carbohydrate","carbs g"]],
    ["fat_g",["fat","total fat","fat g"]],
    ["fiber_g",["fiber","fibre","fiber g"]],
    ["sugar_g",["sugar","sugars","sugar g"]],
    ["sodium_mg",["sodium","sodium mg"]],
    ["potassium_mg",["potassium","potassium mg"]],
    ["calcium_mg",["calcium","calcium mg"]],
    ["iron_mg",["iron","iron mg"]]
  ];
  for(const [key,aliases] of nutrientAliases){
    const value=numberOrNull(pick(headers,rows[1],aliases));
    if(value!==null)empty.nutrition_values.push({nutrient_key:key,value,unit:key.endsWith("_kcal")?"kcal":key.endsWith("_g")?"g":"mg",basis:"source-export"});
  }
  if(!empty.ingredients.length)empty.warnings.push("No ingredient rows were recognized. Confirm the CSV header names against Elle's Cronometer export.");
  if(!empty.steps.length)empty.warnings.push("No preparation steps were present in the recognized CSV columns; add them from the source recipe.");
  if(!empty.servings)empty.warnings.push("Serving count or yield was not recognized; staff must confirm it.");
  if(!empty.nutrition_values.length)empty.warnings.push("No explicit nutrient columns were recognized; nutrition will need to be recalculated from linked foods.");
  return empty;
}
function decodeXml(value:string) {
  return value.replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&apos;/g,"'");
}
function rtfToText(value:string) {
  return value.replace(/\\'([0-9a-f]{2})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)))
    .replace(/\\(?:par|line)\b ?/gi,"\\n").replace(/\\tab\b ?/gi,"\\t")
    .replace(/\\[a-z]+-?\d* ?/gi,"").replace(/\\[^a-z{}\\]/gi,"")
    .replace(/[{}]/g,"").replace(/\\\\/g,"\\").replace(/\\n/g,"\n").replace(/\\t/g,"\t")
    .replace(/[ \t]+\n/g,"\n").trim();
}
function docxToText(bytes:Uint8Array) {
  const archive=unzipSync(bytes);
  const documentXml=archive["word/document.xml"];
  if(!documentXml)throw new Error("Word document has no readable document.xml content.");
  const xml=strFromU8(documentXml);
  const paragraphs=[...xml.matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)].map(match=>{
    return [...match[0].matchAll(/<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t>/g)].map(item=>decodeXml(item[1])).join("");
  }).filter(Boolean);
  return paragraphs.join("\n");
}
function textDraft(text:string,filename:string):RecipeDraft {
  const lines=text.split(/\r?\n/).map(v=>v.trim()).filter(Boolean);
  const draft:RecipeDraft={title:lines[0]?.replace(/^#+\s*/,"")||filename.replace(/\.[^.]+$/,""),description:null,meal_type:"other",servings:null,prep_minutes:null,cook_minutes:null,ingredients:[],steps:[],nutrition_values:[],tags:[],warnings:[]};
  let section:"none"|"ingredients"|"steps"="none";
  for(const line of lines.slice(1)){
    const lower=line.toLowerCase().replace(/[:\s]+$/,"");
    if(/^(ingredients?|what you need)$/.test(lower)){section="ingredients";continue;}
    if(/^(instructions?|directions?|method|preparation|steps?)$/.test(lower)){section="steps";continue;}
    const serves=line.match(/(?:serves|servings|yield)\s*[:\-]?\s*(\d+(?:\.\d+)?)/i);
    if(serves)draft.servings=Number(serves[1]);
    const prep=line.match(/prep(?:aration)?\s*time\s*[:\-]?\s*(\d+)/i);if(prep)draft.prep_minutes=Number(prep[1]);
    const cook=line.match(/cook(?:ing)?\s*time\s*[:\-]?\s*(\d+)/i);if(cook)draft.cook_minutes=Number(cook[1]);
    if(section==="ingredients"){
      const value=line.replace(/^[-*•\d.)\s]+/,"").trim();
      if(value)draft.ingredients.push({name:value,quantity:null,unit:null,note:null});
    }else if(section==="steps"){
      const value=line.replace(/^[-*•\d.)\s]+/,"").trim();if(value)draft.steps.push(value);
    }
  }
  if(!draft.ingredients.length)draft.warnings.push("Ingredients section was not reliably identified. Staff must review and complete the ingredient list.");
  if(!draft.steps.length)draft.warnings.push("Preparation steps were not reliably identified. Staff must review and add the steps.");
  if(!draft.servings)draft.warnings.push("Serving count or yield was not identified.");
  return draft;
}
const recipeSchema={
  type:"object",additionalProperties:false,
  properties:{
    title:{type:"string"},description:{type:["string","null"]},
    meal_type:{type:"string",enum:["breakfast","lunch","dinner","snack","other"]},
    servings:{type:["number","null"]},prep_minutes:{type:["integer","null"]},cook_minutes:{type:["integer","null"]},
    ingredients:{type:"array",items:{type:"object",additionalProperties:false,properties:{
      name:{type:"string"},quantity:{type:["number","null"]},unit:{type:["string","null"]},note:{type:["string","null"]}
    },required:["name","quantity","unit","note"]}},
    steps:{type:"array",items:{type:"string"}},
    nutrition_values:{type:"array",items:{type:"object",additionalProperties:false,properties:{
      nutrient_key:{type:"string"},value:{type:["number","null"]},unit:{type:["string","null"]},basis:{type:["string","null"]}
    },required:["nutrient_key","value","unit","basis"]}},
    tags:{type:"array",items:{type:"string"}},warnings:{type:"array",items:{type:"string"}}
  },
  required:["title","description","meal_type","servings","prep_minutes","cook_minutes","ingredients","steps","nutrition_values","tags","warnings"]
};
function outputText(response:any):string {
  if(typeof response?.output_text==="string")return response.output_text;
  for(const item of response?.output||[])for(const content of item?.content||[])if(content?.type==="output_text"&&typeof content.text==="string")return content.text;
  throw new Error("Structured extraction response was empty.");
}
async function aiExtract(file:File,mime:string):Promise<RecipeDraft> {
  const apiKey=Deno.env.get("OPENAI_API_KEY");
  const model=Deno.env.get("RVA_RECIPE_EXTRACTION_MODEL");
  if(!AI_EXTRACTION_ENABLED_FOR_PREVIEW||!apiKey||!model||Deno.env.get("RVA_RECIPE_EXTRACTION_ENABLED")!=="true"||Deno.env.get("RVA_RECIPE_EXTRACTION_BUDGET_APPROVED")!=="true")throw Object.assign(new Error("AI extraction provider, model, feature flag and usage budget must all be explicitly configured."),{code:"extraction_not_enabled"});
  const bytes=new Uint8Array(await file.arrayBuffer());
  let content:any[];
  let binary="";
  for(let offset=0;offset<bytes.length;offset+=0x8000){
    binary+=String.fromCharCode(...bytes.subarray(offset,Math.min(offset+0x8000,bytes.length)));
  }
  const base64=btoa(binary);
  const dataUrl="data:"+mime+";base64,"+base64;
  const prompt="Convert this source into one structured ReVitalized Academy recipe draft. Preserve only facts present in the source. Never invent ingredient quantities, servings, preparation steps, or nutrition values. Use null for unknown quantities and values. Keep each ingredient separate and in source order. Put ambiguous details into warnings. Nutrition values must include their stated basis (per serving, whole recipe, or source unspecified). This is an unpublished staff-review draft, never a client publication.";
  if(mime.startsWith("image/"))content=[{type:"input_text",text:prompt},{type:"input_image",image_url:dataUrl,detail:"high"}];
  else content=[{type:"input_text",text:prompt},{type:"input_file",filename:file.name,file_data:dataUrl,detail:mime==="application/pdf"?"high":"auto"}];
  const response=await fetch("https://api.openai.com/v1/responses",{
    method:"POST",headers:{"Authorization":"Bearer "+apiKey,"Content-Type":"application/json"},
    body:JSON.stringify({model,input:[{role:"user",content}],text:{format:{type:"json_schema",name:"rva_recipe_import",strict:true,schema:recipeSchema}},max_output_tokens:6000})
  });
  if(!response.ok)throw Object.assign(new Error("Recipe extraction provider returned "+response.status),{code:"extraction_provider_error"});
  const data=await response.json();
  const parsed=JSON.parse(outputText(data));
  return normalizeDraft(parsed,file.name);
}
function normalizeDraft(value:any,filename:string):RecipeDraft {
  const draft:RecipeDraft={
    title:String(value?.title||filename.replace(/\.[^.]+$/,"")).trim().slice(0,240),
    description:value?.description?String(value.description).slice(0,2000):null,
    meal_type:["breakfast","lunch","dinner","snack","other"].includes(value?.meal_type)?value.meal_type:"other",
    servings:numberOrNull(value?.servings),
    prep_minutes:numberOrNull(value?.prep_minutes),
    cook_minutes:numberOrNull(value?.cook_minutes),
    ingredients:Array.isArray(value?.ingredients)?value.ingredients.map((i:any)=>({
      name:String(i?.name||"").trim().slice(0,240),quantity:numberOrNull(i?.quantity),
      unit:i?.unit?String(i.unit).trim().slice(0,80):null,note:i?.note?String(i.note).trim().slice(0,500):null
    })).filter((i:IngredientDraft)=>i.name):[],
    steps:Array.isArray(value?.steps)?value.steps.map((s:any)=>String(s||"").trim().slice(0,2000)).filter(Boolean).slice(0,80):[],
    nutrition_values:Array.isArray(value?.nutrition_values)?value.nutrition_values.map((n:any)=>({
      nutrient_key:String(n?.nutrient_key||"").trim().slice(0,100),value:numberOrNull(n?.value),
      unit:n?.unit?String(n.unit).trim().slice(0,30):null,basis:n?.basis?String(n.basis).trim().slice(0,80):null
    })).filter((n:NutritionValue)=>n.nutrient_key):[],
    tags:Array.isArray(value?.tags)?value.tags.map((t:any)=>String(t||"").trim().slice(0,60)).filter(Boolean).slice(0,30):[],
    warnings:Array.isArray(value?.warnings)?value.warnings.map((w:any)=>String(w||"").trim().slice(0,500)).filter(Boolean).slice(0,30):[]
  };
  if(!draft.title)draft.warnings.push("Recipe title is missing.");
  if(!draft.ingredients.length)draft.warnings.push("No ingredients were extracted.");
  if(!draft.steps.length)draft.warnings.push("No preparation steps were extracted.");
  if(!draft.servings)draft.warnings.push("Serving count or yield must be confirmed.");
  return draft;
}
function nutritionObject(values:NutritionValue[]) {
  const out:Record<string,number>={};
  for(const item of values)if(item.value!==null&&Number.isFinite(item.value)&&/per\s+serving/i.test(item.basis||""))out[item.nutrient_key]=item.value;
  return out;
}
function validateDraft(draft:RecipeDraft) {
  if(!draft.title||draft.title.length>240)throw Object.assign(new Error("A recipe title of 1–240 characters is required."),{status:400});
  if(!draft.ingredients.length)throw Object.assign(new Error("At least one ingredient is required before creating a recipe draft."),{status:400});
  if(draft.ingredients.length>200)throw Object.assign(new Error("A recipe may contain no more than 200 ingredients."),{status:400});
  if(draft.steps.length>80)throw Object.assign(new Error("A recipe may contain no more than 80 steps."),{status:400});
  if(draft.servings!==null&&draft.servings<=0)throw Object.assign(new Error("Serving count must be greater than zero."),{status:400});
}
async function handleImport(req:Request,origin:string|null,admin:any,caller:any,user:any) {
  let form:FormData;try{form=await req.formData();}catch{return json(origin,{error:"Multipart form data required."},400);}
  const entry=form.get("file");
  if(!(entry instanceof File)||entry.size===0)return json(origin,{error:"Choose a recipe file to import."},400);
  if(entry.size>MAX_BYTES)return json(origin,{error:"Recipe files must be 25 MB or smaller."},400);
  const mime=inferredMime(entry);
  if(!ALLOWED_MIME.has(mime))return json(origin,{error:"Unsupported recipe format. Use CSV, PDF, image, DOC/DOCX, RTF or typed text."},400);
  if(!(await signatureMatches(entry,mime)))return json(origin,{error:"File contents do not match the declared recipe format."},400);
  const methodologyId=String(form.get("methodology_id")||"").trim()||null;
  if(methodologyId&&!/^[0-9a-f-]{36}$/i.test(methodologyId))return json(origin,{error:"Invalid nutrition methodology."},400);
  const digest=await sha256(entry);
  const {data:duplicate,error:duplicateError}=await admin.from("recipe_import_drafts").select("id,status,source_filename").eq("source_sha256",digest).maybeSingle();
  if(duplicateError)return json(origin,{error:"Unable to check for duplicate imports."},500);
  if(duplicate)return json(origin,{ok:true,replayed:true,draft_id:duplicate.id,status:duplicate.status,source_filename:duplicate.source_filename},200);
  const kind=sourceKind(mime,extOf(entry.name));
  const draftId=crypto.randomUUID();
  const path=user.id+"/"+draftId+"/"+safeName(entry.name);
  const {error:uploadError}=await admin.storage.from(BUCKET).upload(path,entry,{contentType:mime,upsert:false});
  if(uploadError)return json(origin,{error:"Private recipe source upload failed."},500);
  let draft:RecipeDraft={
    title:entry.name.replace(/\.[^.]+$/,"").replace(/[_-]+/g," ").trim(),description:null,meal_type:"other",
    servings:null,prep_minutes:null,cook_minutes:null,ingredients:[],steps:[],nutrition_values:[],tags:[],warnings:[]
  };
  let status="awaiting_extraction",extractionStatus="not_configured",provider:string|null=null,model:string|null=null,errorCode:string|null="extraction_not_configured";
  try {
    if(kind==="cronometer_csv"){
      draft=csvDraft(await entry.text(),entry.name);status="needs_review";extractionStatus="completed";provider="local-cronometer-csv-parser";errorCode=null;
    } else if(kind==="typed_text"&&(mime==="text/plain"||mime==="text/markdown")){
      draft=textDraft(await entry.text(),entry.name);status="needs_review";extractionStatus="completed";provider="local-typed-text-parser";errorCode=null;
    } else if(mime==="application/rtf"){
      draft=textDraft(rtfToText(await entry.text()),entry.name);status="needs_review";extractionStatus="completed";provider="local-rtf-text-parser";errorCode=null;
    } else if(mime.includes("wordprocessingml")){
      draft=textDraft(docxToText(new Uint8Array(await entry.arrayBuffer())),entry.name);status="needs_review";extractionStatus="completed";provider="local-docx-text-parser";errorCode=null;
    } else if(AI_EXTRACTION_ENABLED_FOR_PREVIEW&&Deno.env.get("RVA_RECIPE_EXTRACTION_ENABLED")==="true"&&Deno.env.get("RVA_RECIPE_EXTRACTION_BUDGET_APPROVED")==="true"&&Deno.env.get("OPENAI_API_KEY")&&Deno.env.get("RVA_RECIPE_EXTRACTION_MODEL")){
      draft=await aiExtract(entry,mime);status="needs_review";extractionStatus="completed";provider="openai-responses";model=Deno.env.get("RVA_RECIPE_EXTRACTION_MODEL")||null;errorCode=null;
    } else {
      draft.warnings.push("Source is safely stored in the private review queue. Automatic image/PDF OCR and vision extraction is disabled until its provider and usage budget are explicitly approved.");
    }
  } catch(error) {
    const e=error as Error&{code?:string};
    draft.warnings.push("Automatic extraction did not complete. Staff review is required; no recipe was published.");
    status="awaiting_extraction";extractionStatus="failed";errorCode=e.code||"extraction_failed";
  }
  const {data:row,error:rowError}=await admin.from("recipe_import_drafts").insert({
    id:draftId,source_filename:entry.name,source_mime_type:mime,source_size_bytes:entry.size,
    source_sha256:digest,source_storage_path:path,source_kind:kind,methodology_id:methodologyId,
    status,draft_json:draft,warnings:draft.warnings,extraction_provider:provider,
    extraction_model:model,extraction_status:errorCode==="extraction_not_configured"?"not_configured":extractionStatus,
    error_code:errorCode,created_by:user.id
  }).select("id,status,source_filename,source_kind,warnings").single();
  if(rowError){
    await admin.storage.from(BUCKET).remove([path]);
    return json(origin,{error:"Recipe source was uploaded but its review record could not be created."},500);
  }
  return json(origin,{ok:true,draft_id:row.id,status:row.status,source_filename:row.source_filename,source_kind:row.source_kind,warnings:row.warnings,automatic_extraction:row.status==="needs_review"},201);
}
async function handleSourceUrl(body:any,origin:string|null,admin:any) {
  const id=String(body.draft_id||"");
  const {data:row,error}=await admin.from("recipe_import_drafts").select("source_storage_path,source_filename").eq("id",id).single();
  if(error||!row)return json(origin,{error:"Recipe import draft not found."},404);
  const {data:signed,error:signedError}=await admin.storage.from(BUCKET).createSignedUrl(row.source_storage_path,300);
  if(signedError||!signed?.signedUrl)return json(origin,{error:"Unable to create a temporary source link."},500);
  return json(origin,{ok:true,url:signed.signedUrl,filename:row.source_filename,expires_in_seconds:300});
}
async function handleApprove(body:any,origin:string|null,admin:any,caller:any,user:any) {
  const id=String(body.draft_id||"");
  const methodologyId=String(body.methodology_id||"");
  if(!/^[0-9a-f-]{36}$/i.test(id)||!/^[0-9a-f-]{36}$/i.test(methodologyId))return json(origin,{error:"Draft and nutrition methodology are required."},400);
  const {data:methodology,error:methodologyError}=await admin.from("nutrition_methodologies").select("id,status").eq("id",methodologyId).single();
  if(methodologyError||!methodology||methodology.status!=="published")return json(origin,{error:"Choose a published nutrition methodology."},400);
  const {data:row,error:rowError}=await admin.from("recipe_import_drafts").select("*").eq("id",id).single();
  if(rowError||!row)return json(origin,{error:"Recipe import draft not found."},404);
  if(row.status==="approved"&&row.approved_recipe_id)return json(origin,{ok:true,replayed:true,recipe_id:row.approved_recipe_id,recipe_status:"draft"});
  if(!["needs_review","parsed","awaiting_extraction"].includes(row.status))return json(origin,{error:"This import is not available for review."},409);
  const draft=normalizeDraft(body.draft_json||row.draft_json,row.source_filename);
  validateDraft(draft);
  const phaseId=String(body.phase_id||"").trim()||null;
  if(phaseId){
    const {data:phase}=await admin.from("nutrition_phases").select("id").eq("id",phaseId).eq("methodology_id",methodologyId).eq("active",true).maybeSingle();
    if(!phase)return json(origin,{error:"Selected phase does not belong to the chosen methodology."},400);
  }
  const {data:foods,error:foodsError}=await admin.from("food_catalog").select("id,name").eq("methodology_id",methodologyId).eq("active",true).limit(2000);
  if(foodsError)return json(origin,{error:"Unable to match recipe ingredients to the Food Library."},500);
  const foodMap=new Map((foods||[]).map((f:any)=>[String(f.name).toLowerCase().replace(/[^a-z0-9]+/g," ").trim(),f.id]));
  const recipeNutrition=nutritionObject(draft.nutrition_values);
  const {data:recipe,error:recipeError}=await admin.from("recipes").insert({
    methodology_id:methodologyId,phase_id:phaseId,title:draft.title,meal_type:draft.meal_type,
    servings:draft.servings,prep_minutes:draft.prep_minutes,cook_minutes:draft.cook_minutes,
    instructions:draft.steps.join("\n"),nutrition:recipeNutrition,tags:draft.tags,
    meal_prep_friendly:draft.tags.some(t=>/meal.?prep/i.test(t)),
    freezer_friendly:draft.tags.some(t=>/freezer/i.test(t)),
    status:"draft",created_by:user.id
  }).select("id").single();
  if(recipeError||!recipe)return json(origin,{error:"Unable to create the unpublished recipe draft."},500);
  const ingredientRows=draft.ingredients.map((i,index)=>{
    const key=i.name.toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
    return {
      recipe_id:recipe.id,ingredient:i.name,quantity:i.quantity,unit:i.unit,note:i.note,
      sort_order:index+1,food_id:foodMap.get(key)||null
    };
  });
  const {error:ingredientError}=await admin.from("recipe_ingredients").insert(ingredientRows);
  if(ingredientError){
    await admin.from("recipes").delete().eq("id",recipe.id);
    return json(origin,{error:"Recipe draft could not be completed; the partial recipe was rolled back."},500);
  }
  let calculation:any=null;
  const {data:calculationData,error:calculationError}=await caller.rpc("recalculate_recipe_nutrition",{p_recipe_id:recipe.id});
  if(!calculationError)calculation=calculationData;
  const unmatched=ingredientRows.filter(i=>!i.food_id).length;
  const warnings=[...draft.warnings];
  if(unmatched)warnings.push(unmatched+" ingredient(s) need an exact Food Library match before nutrition is considered complete.");
  if(calculationError)warnings.push("Nutrition recalculation needs staff attention: "+calculationError.message);
  const {error:updateError}=await admin.from("recipe_import_drafts").update({
    status:"approved",draft_json:draft,warnings,methodology_id:methodologyId,
    approved_recipe_id:recipe.id,reviewed_by:user.id,reviewed_at:new Date().toISOString(),
    error_code:null,review_notes:body.review_notes?String(body.review_notes).slice(0,2000):null,updated_at:new Date().toISOString()
  }).eq("id",id);
  if(updateError)return json(origin,{error:"Recipe draft was created but the import review record could not be updated. Contact the administrator before retrying.",recipe_id:recipe.id},500);
  return json(origin,{ok:true,recipe_id:recipe.id,recipe_status:"draft",published:false,unmatched_ingredients:unmatched,nutrition_calculation:calculation,warnings},201);
}
async function handleRequest(req:Request) {
  const configError=configurationError();if(configError)return configError;
  const origin=req.headers.get("origin");
  if(req.method==="OPTIONS")return new Response("ok",{headers:cors(origin)});
  if(req.method!=="POST")return json(origin,{error:"Method not allowed."},405);
  if(origin&&!allowedOrigins.has(origin))return json(origin,{error:"Origin not allowed."},403);
  const env=edgeEnvironment();
  const url=env.supabaseUrl;
  const secretKeys=JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")||"{}");
  const serviceKey=secretKeys.default||Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!serviceKey)return json(origin,{error:"Server configuration unavailable."},503);
  const bearer=(req.headers.get("authorization")||"").replace(/^Bearer\s+/i,"");
  if(!bearer)return json(origin,{error:"Authentication required."},401);
  const admin=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:userData,error:userError}=await admin.auth.getUser(bearer);
  if(userError||!userData.user)return json(origin,{error:"Authentication required."},401);
  const caller=callerClient(url,serviceKey,bearer);
  try{await assertStaffAction(caller,"learning.manage");}
  catch{return json(origin,{error:"Active staff permission learning.manage is required."},403);}
  const user=userData.user;
  const contentType=req.headers.get("content-type")||"";
  if(contentType.includes("multipart/form-data"))return await handleImport(req,origin,admin,caller,user);
  let body:any;try{body=await req.json();}catch{return json(origin,{error:"JSON request required."},400);}
  const action=String(body.action||"");
  if(action==="source_url")return await handleSourceUrl(body,origin,admin);
  if(action==="approve")return await handleApprove(body,origin,admin,caller,user);
  if(action==="reject"){
    const id=String(body.draft_id||"");
    const {error}=await admin.from("recipe_import_drafts").update({
      status:"rejected",reviewed_by:user.id,reviewed_at:new Date().toISOString(),
      review_notes:String(body.review_notes||"").slice(0,2000),updated_at:new Date().toISOString()
    }).eq("id",id).in("status",["uploaded","parsed","awaiting_extraction","needs_review"]);
    if(error)return json(origin,{error:"Unable to reject this import."},500);
    return json(origin,{ok:true,status:"rejected"});
  }
  return json(origin,{error:"Unknown recipe import action."},400);
}
export { csvDraft, handleRequest, inferredMime, nutritionObject, signatureMatches };
