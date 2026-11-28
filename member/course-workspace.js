/* RVA course workspace: presentation-only, no auth or persistence bypass. */
(function(root){
"use strict";
function youtubeEmbed(value){
 try {const u=new URL(value);if(u.protocol!=="https:")return null;let id;
 if(u.hostname==="youtu.be")id=u.pathname.slice(1);
 else if(["youtube.com","www.youtube.com","m.youtube.com","www.youtube-nocookie.com"].includes(u.hostname))id=u.pathname==="/watch"?u.searchParams.get("v"):u.pathname.match(/^\/(?:embed|shorts)\/([^/]+)$/)?.[1];
 return /^[A-Za-z0-9_-]{11}$/.test(id||"")?"https://www.youtube-nocookie.com/embed/"+id+"?playsinline=1":null;
 }catch{return null;}
}
function render(container,lesson,actions={}){
 const d=container.ownerDocument;const make=(tag,text,cls)=>{const n=d.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
 const safeLink=(url)=>{try{const u=new URL(url);return u.protocol==="https:"?u.href:null;}catch{return null;}};
 const shell=make("div",null,"rva-course-workspace"),media=make("aside",null,"rva-course-media"),body=make("article",null,"rva-course-teaching");
 const embed=youtubeEmbed(lesson.media_url);if(embed){const frame=make("iframe");frame.src=embed;frame.title=lesson.lesson_title||"Lesson video";frame.allow="encrypted-media; picture-in-picture; fullscreen";frame.allowFullscreen=true;frame.referrerPolicy="strict-origin-when-cross-origin";media.append(frame);}
 else {media.append(make("p",lesson.media_url?"Recording available separately":"Written lesson"));const url=safeLink(lesson.media_url);if(url){const a=make("a","Open recording");a.href=url;a.target="_blank";a.rel="noopener noreferrer";media.append(a);}}
 body.append(make("h2",lesson.lesson_title||"Lesson"),make("p",lesson.lesson_description||""),make("div",lesson.written_content||"","rva-course-written"));
 for(const q of lesson.questions||[]){const label=make("label",q.prompt);const input=make("textarea");input.value=q.answer||"";input.disabled=typeof actions.saveAnswer!=="function";input.addEventListener("change",()=>actions.saveAnswer?.(q.id,input.value));label.append(input);body.append(label);}
 if(typeof actions.saveNotes==="function"){const label=make("label","Personal notes");const notes=make("textarea");notes.value=lesson.notes||"";notes.addEventListener("change",()=>actions.saveNotes(notes.value));label.append(notes);body.append(label);}
 for(const resource of lesson.resources||[]){const url=safeLink(resource.url);if(url){const a=make("a",resource.title||"Resource");a.href=url;a.target="_blank";a.rel="noopener noreferrer";body.append(a);}}
 if(typeof actions.complete==="function"){const button=make("button","Mark complete");button.type="button";button.addEventListener("click",()=>actions.complete());body.append(button);}
 shell.append(media,body);container.replaceChildren(shell);return shell;
}
const api={youtubeEmbed,render};if(typeof module==="object"&&module.exports)module.exports=api;else root.RVACourseWorkspace=api;
})(typeof window==="object"?window:globalThis);
