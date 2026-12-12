import { allowedOrigins, edgeEnvironment, configurationError, assertSyntheticRecipient } from "../_shared/environment.ts";
import { callerClient } from "../_shared/authorization.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const roles=new Set(["owner","admin","coach","financial","support"]);

function cors(origin:string|null){
  const safe=origin&&allowedOrigins.has(origin)?origin:edgeEnvironment().appOrigin;
  return {
    "Access-Control-Allow-Origin":safe,
    "Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods":"POST, OPTIONS",
    "Vary":"Origin"
  };
}
function json(origin:string|null,data:unknown,status=200){
  return new Response(JSON.stringify(data),{
    status,
    headers:{...cors(origin),"Content-Type":"application/json","Cache-Control":"no-store"}
  });
}
function clean(v:unknown,max=5000){return String(v||"").trim().slice(0,max);}
function splitName(name:string){
  const parts=name.trim().split(/\s+/).filter(Boolean);
  return {first:parts[0]||name,last:parts.slice(1).join(" ")||null};
}

export async function handleRequest(req:Request){
  const configError=configurationError();if(configError)return configError;
  const origin=req.headers.get("origin");
  if(req.method==="OPTIONS")return new Response("ok",{headers:cors(origin)});
  if(req.method!=="POST")return json(origin,{error:"Method not allowed"},405);
  if(origin&&!allowedOrigins.has(origin))return json(origin,{error:"Origin not allowed"},403);

  const supabaseUrl=Deno.env.get("SUPABASE_URL");
  const secretKeys=JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")||"{}");
  const secretKey=secretKeys.default||Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!supabaseUrl||!secretKey)return json(origin,{error:"Service configuration unavailable"},500);

  const admin=createClient(supabaseUrl,secretKey,{auth:{persistSession:false,autoRefreshToken:false}});
  const bearer=(req.headers.get("authorization")||"").replace(/^Bearer\s+/i,"");
  const {data:userData,error:userError}=await admin.auth.getUser(bearer);
  if(userError||!userData.user)return json(origin,{error:"Authentication required"},401);

  const actor=userData.user;
  const caller=callerClient(supabaseUrl,secretKey,bearer);
  const {data:actorStaff,error:actorStaffError}=await caller.from("staff_access")
    .select("user_id,role,display_name,status")
    .eq("user_id",actor.id).maybeSingle();
  if(actorStaffError||!actorStaff||actorStaff.status!=="active")return json(origin,{error:"Active staff access required"},403);

  async function hasPermission(permissionKey:string){
    const {data,error}=await caller.rpc("staff_action_allowed",{p_permission_key:permissionKey,p_contact_id:null});
    return !error&&data===true;
  }

  if(!(await hasPermission("staff.manage"))){
    return json(origin,{error:"You do not have permission to manage staff access."},403);
  }

  async function audit(staffUserId:string|null,action:string,previousValue:any,newValue:any,reason:string|null){
    const {error}=await admin.from("staff_access_audit").insert({
      staff_user_id:staffUserId,
      action,
      actor_user_id:actor.id,
      previous_value:previousValue||{},
      new_value:newValue||{},
      reason
    });
    if(error)throw error;
  }

  async function ensureStaffContact(userId:string,email:string,displayName:string){
    const normalizedEmail=email.trim().toLowerCase();
    const {data:profile,error:profileReadError}=await admin.from("profiles").select("contact_id").eq("user_id",userId).maybeSingle();
    if(profileReadError)throw profileReadError;
    let contact=null;
    if(profile?.contact_id){
      const {data,error}=await admin.from("contacts").select("id,first_name,last_name,email,lifecycle_stage,follow_up_status").eq("id",profile.contact_id).single();
      if(error)throw error;contact=data;
    }else{
      // Escape ILIKE metacharacters: email matching must never select a different identity.
      const exactEmail=normalizedEmail.replace(/[\\%_]/g,"\\$&");
      const {data:matches,error}=await admin.from("contacts").select("id,first_name,last_name,email,lifecycle_stage,follow_up_status").ilike("email",exactEmail).limit(2);
      if(error)throw error;
      if((matches||[]).length>1)throw Error("Multiple contacts use this email. Resolve the duplicate contact before inviting staff.");
      contact=matches?.[0]||null;
      if(contact){
        const {data:bindings,error:bindingError}=await admin.from("profiles").select("user_id").eq("contact_id",contact.id);
        if(bindingError)throw bindingError;
        if((bindings||[]).some(binding=>binding.user_id!==userId))throw Error("This contact belongs to another account. Staff invitation was not applied.");
      }else{
        const names=splitName(displayName);
        const {data:created,error:createError}=await admin.from("contacts").insert({first_name:names.first,last_name:names.last,email:normalizedEmail,lifecycle_stage:"inactive",follow_up_status:"closed",consultation_status:"not_scheduled",first_source:"staff_invite",last_source:"staff_invite"}).select("id,first_name,last_name,email,lifecycle_stage,follow_up_status").single();
        if(createError)throw createError;contact=created;
      }
      const {error:profileError}=await admin.from("profiles").insert({user_id:userId,contact_id:contact.id});
      if(profileError)throw profileError;
    }
    // Existing client lifecycle and existing profile ownership are never rewritten by a staff invite.

    const {error:tagError}=await admin.from("contact_tags").upsert({
      contact_id:contact.id,
      tag:"staff",
      source:"system",
      rule_key:"staff-access",
      updated_at:new Date().toISOString()
    },{onConflict:"contact_id,tag"});
    if(tagError)throw tagError;

    return contact;
  }

  try{
    const body=await req.json();
    const action=String(body.action||"");
    const reason=clean(body.reason,2000)||null;

    if(action==="reconcile_pending_email"){
      const userId=clean(body.user_id,80);
      const email=clean(body.email,320).toLowerCase();
      if(actorStaff.role!=="owner")return json(origin,{error:"Only an Owner can reconcile a pending staff email."},403);
      if(!userId||!email||!/^\S+@\S+\.\S+$/.test(email))return json(origin,{error:"A valid staff email is required."},400);
      if(!reason)return json(origin,{error:"Enter a reason before changing a staff email."},400);
      assertSyntheticRecipient(email);

      const {data:target,error:targetError}=await admin.from("staff_access")
        .select("user_id,role,display_name,status,onboarding_status,contact_scope")
        .eq("user_id",userId).maybeSingle();
      if(targetError)throw targetError;
      if(!target)return json(origin,{error:"Staff member not found."},404);
      if(target.role==="owner")return json(origin,{error:"Owner email changes are not available from this recovery workflow."},409);
      if(target.onboarding_status==="complete"||target.onboarding_status==="waived"){
        return json(origin,{error:"This staff account already completed onboarding. Use the staff member's Account settings instead."},409);
      }

      const {data:userResult,error:userReadError}=await admin.auth.admin.getUserById(userId);
      if(userReadError||!userResult.user)throw userReadError||new Error("Staff Auth account was not found.");
      const previousEmail=String(userResult.user.email||"").trim().toLowerCase();

      let page=1;
      let conflictingUser=null;
      for(let i=0;i<10&&!conflictingUser;i++){
        const {data:listData,error:listError}=await admin.auth.admin.listUsers({page,perPage:100});
        if(listError)throw listError;
        conflictingUser=(listData.users||[]).find((candidate)=>
          candidate.id!==userId&&String(candidate.email||"").toLowerCase()===email
        )||null;
        if((listData.users||[]).length<100)break;
        page+=1;
      }
      if(conflictingUser)return json(origin,{error:"That email already belongs to another ReVitalized account."},409);

      const {data:profile,error:profileError}=await admin.from("profiles")
        .select("contact_id").eq("user_id",userId).maybeSingle();
      if(profileError)throw profileError;
      if(!profile?.contact_id)return json(origin,{error:"The staff account is missing its linked contact."},409);

      const exactEmail=email.replace(/[\\%_]/g,"\\$&");
      const {data:contactConflicts,error:contactConflictError}=await admin.from("contacts")
        .select("id").ilike("email",exactEmail).neq("id",profile.contact_id).limit(1);
      if(contactConflictError)throw contactConflictError;
      if((contactConflicts||[]).length)return json(origin,{error:"That email already belongs to another contact."},409);

      if(previousEmail!==email){
        const {error:authUpdateError}=await admin.auth.admin.updateUserById(userId,{
          email,
          email_confirm:false
        });
        if(authUpdateError)throw authUpdateError;

        try{
          const {error:contactError}=await admin.from("contacts")
            .update({email,updated_at:new Date().toISOString()})
            .eq("id",profile.contact_id);
          if(contactError)throw contactError;

          const {error:inviteError}=await admin.from("staff_invitations")
            .update({email,updated_at:new Date().toISOString()})
            .eq("auth_user_id",userId)
            .in("status",["invited","pending"]);
          if(inviteError)throw inviteError;

          await audit(userId,"staff_email_reconciled",{
            email:previousEmail,
            contact_id:profile.contact_id
          },{
            email,
            contact_id:profile.contact_id,
            preserved_user_id:userId
          },reason);
        }catch(error){
          await admin.auth.admin.updateUserById(userId,{
            email:previousEmail,
            email_confirm:Boolean(userResult.user.email_confirmed_at)
          });
          await admin.from("contacts").update({email:previousEmail}).eq("id",profile.contact_id);
          await admin.from("staff_invitations").update({email:previousEmail})
            .eq("auth_user_id",userId).in("status",["invited","pending"]);
          throw error;
        }
      }

      const staffSetupRedirect=edgeEnvironment().staffRedirect+"?setup=staff";
      const {error:resendError}=await admin.auth.resend({
        type:"signup",
        email,
        options:{emailRedirectTo:staffSetupRedirect}
      });
      if(resendError)throw resendError;

      await audit(userId,"staff_invitation_resent",{},
        {email,contact_id:profile.contact_id,preserved_user_id:userId},reason);
      return json(origin,{
        ok:true,
        user_id:userId,
        contact_id:profile.contact_id,
        email,
        invitation_sent:true,
        email_changed:previousEmail!==email
      });
    }

    if(action==="check_invite"||action==="invite"){
      const email=typeof body.email==="string"?body.email.trim().toLowerCase():"";
      if(email.length>320||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){
        return json(origin,{error:"A valid staff email is required."},400);
      }
      const displayName=clean(body.display_name,240);
      const role=String(body.role||"support");
      const contactScope=String(body.contact_scope||(["owner","admin","financial"].includes(role)?"all":"assigned"));
      if(action==="invite"&&!displayName)return json(origin,{error:"Name and email are required."},400);
      if(!roles.has(role))return json(origin,{error:"Invalid staff role."},400);
      if(!new Set(["all","assigned","none"]).has(contactScope))return json(origin,{error:"Invalid People data scope."},400);
      if(role==="owner"&&actorStaff.role!=="owner")return json(origin,{error:"Only an Owner can invite another Owner."},403);

      // Never trust a browser preflight. Check again before reserving, sending
      // mail, touching profiles, or granting any access.
      const {data:match,error:lookupError}=await admin.rpc("staff_invitation_conflict",{
        p_actor:actor.id,p_email:email
      });
      const pendingMessage="A staff invitation is already pending for this email. Review the existing invitation in Team.";
      const conflict=match==="staff"?"This email already has a staff record. Manage the existing account in Team.":
        match==="member"?"This email already has a member account or record. Review the existing person in the Directory.":
        match==="pending"?pendingMessage:null;
      if(lookupError||(!conflict&&match!=="available")){
        return json(origin,{error:"Could not check this email for existing accounts. Please try again."},503);
      }
      if(action==="check_invite")return json(origin,{ok:true,conflict});
      if(conflict)return json(origin,{error:conflict},409);

      assertSyntheticRecipient(email);
      const redirectTo=edgeEnvironment().staffRedirect+"?setup=staff";

      // The active-email unique index serializes simultaneous invitations
      // before either request can send a second message.
      const {data:pending,error:reserveError}=await admin.from("staff_invitations").insert({
        email,display_name:displayName,role,status:"pending",invited_by:actor.id
      }).select("id").single();
      if(reserveError?.code==="23505")return json(origin,{error:pendingMessage},409);
      if(reserveError)throw reserveError;

      const {data:invite,error:inviteError}=await admin.auth.admin.inviteUserByEmail(email,{
        redirectTo,data:{full_name:displayName,staff_invite:true,staff_role:role}
      });
      if(inviteError||!invite.user?.id){
        const {error:releaseError}=await admin.from("staff_invitations")
          .update({status:"failed",updated_at:new Date().toISOString()})
          .eq("id",pending.id).eq("status","pending");
        if(releaseError)throw releaseError;
        if(inviteError?.code==="email_exists"||inviteError?.code==="user_already_exists"){
          return json(origin,{error:"This email already belongs to a ReVitalized account. Review the existing record."},409);
        }
        throw inviteError||new Error("Supabase did not return the invited user.");
      }
      const userId=invite.user.id;
      const contact=await ensureStaffContact(userId,email,displayName);

      const {error:staffError}=await admin.from("staff_access").insert({
        user_id:userId,
        role,
        display_name:displayName,
        status:"active",
        contact_scope:contactScope,
        updated_at:new Date().toISOString(),
        updated_by:actor.id
      });
      if(staffError)throw staffError;

      const {data:invitation,error:invitationError}=await admin.from("staff_invitations").update({
        status:"invited",
        auth_user_id:userId,
        invited_at:new Date().toISOString(),
        expires_at:new Date(Date.now()+7*86400000).toISOString(),
        metadata:{contact_id:contact.id,existing_auth_user:false}
      }).eq("id",pending.id).eq("status","pending").select("*").single();
      if(invitationError)throw invitationError;

      await audit(userId,"staff_invited",{},{
        role,display_name:displayName,status:"active",contact_scope:contactScope,email,contact_id:contact.id
      },reason);

      return json(origin,{
        ok:true,
        user_id:userId,
        contact_id:contact.id,
        invitation,
        invitation_sent:true,
        existing_auth_user:false
      });
    }

    if(action==="update_role"){
      const userId=String(body.user_id||"");
      const role=String(body.role||"");
      if(!roles.has(role))return json(origin,{error:"Invalid staff role."},400);

      const {data:target,error:targetError}=await admin.from("staff_access")
        .select("user_id,role,display_name,status").eq("user_id",userId).maybeSingle();
      if(targetError)throw targetError;
      if(!target)return json(origin,{error:"Staff member not found."},404);

      if((target.role==="owner"||role==="owner")&&actorStaff.role!=="owner"){
        return json(origin,{error:"Only an Owner can change Owner access."},403);
      }
      if(userId===actor.id&&target.role==="owner"&&role!=="owner"){
        return json(origin,{error:"An Owner cannot demote their own account from this screen."},409);
      }

      const {data:updated,error}=await admin.from("staff_access").update({
        role,updated_at:new Date().toISOString(),updated_by:actor.id
      }).eq("user_id",userId).select("*").single();
      if(error)throw error;

      await audit(userId,"staff_role_changed",target,updated,reason);
      return json(origin,{ok:true,staff:updated});
    }

    if(action==="set_status"){
      const userId=String(body.user_id||"");
      const status=String(body.status||"");
      if(!new Set(["active","inactive","suspended"]).has(status))return json(origin,{error:"Invalid staff status."},400);

      const {data:target,error:targetError}=await admin.from("staff_access")
        .select("user_id,role,display_name,status").eq("user_id",userId).maybeSingle();
      if(targetError)throw targetError;
      if(!target)return json(origin,{error:"Staff member not found."},404);

      if(target.role==="owner"&&actorStaff.role!=="owner"){
        return json(origin,{error:"Only an Owner can change another Owner's account status."},403);
      }
      if(userId===actor.id&&status!=="active"){
        return json(origin,{error:"You cannot deactivate or suspend your own account."},409);
      }

      const {data:updated,error}=await admin.from("staff_access").update({
        status,updated_at:new Date().toISOString(),updated_by:actor.id
      }).eq("user_id",userId).select("*").single();
      if(error)throw error;

      await audit(userId,"staff_status_changed",target,updated,reason);
      return json(origin,{ok:true,staff:updated});
    }

    if(action==="set_contact_scope"){
      const userId=String(body.user_id||"");
      const contactScope=String(body.contact_scope||"");
      if(!new Set(["all","assigned","none"]).has(contactScope))return json(origin,{error:"Invalid People data scope."},400);

      const {data:target,error:targetError}=await admin.from("staff_access")
        .select("user_id,role,display_name,status,contact_scope").eq("user_id",userId).maybeSingle();
      if(targetError)throw targetError;
      if(!target)return json(origin,{error:"Staff member not found."},404);

      if(target.role==="owner"&&actorStaff.role!=="owner"){
        return json(origin,{error:"Only an Owner can change another Owner's People data scope."},403);
      }

      const {data:updated,error}=await admin.from("staff_access").update({
        contact_scope:contactScope,
        updated_at:new Date().toISOString(),
        updated_by:actor.id
      }).eq("user_id",userId).select("*").single();
      if(error)throw error;

      await audit(userId,"staff_contact_scope_changed",target,updated,clean(body.reason,2000)||null);
      return json(origin,{ok:true,staff:updated});
    }

    if(action==="set_permission"){
      const userId=String(body.user_id||"");
      const permissionKey=String(body.permission_key||"");
      const allowed=Boolean(body.allowed);

      const {data:target,error:targetError}=await admin.from("staff_access")
        .select("user_id,role,display_name,status").eq("user_id",userId).maybeSingle();
      if(targetError)throw targetError;
      if(!target)return json(origin,{error:"Staff member not found."},404);

      if(target.role==="owner"&&actorStaff.role!=="owner"){
        return json(origin,{error:"Only an Owner can change another Owner's permissions."},403);
      }

      const {data:catalog,error:catalogError}=await admin.from("staff_permission_catalog")
        .select("permission_key,label").eq("permission_key",permissionKey).eq("active",true).maybeSingle();
      if(catalogError)throw catalogError;
      if(!catalog)return json(origin,{error:"Unknown permission."},400);

      const {data:previous}=await admin.from("staff_permission_overrides")
        .select("*").eq("user_id",userId).eq("permission_key",permissionKey).maybeSingle();

      const {data:updated,error}=await admin.from("staff_permission_overrides").upsert({
        user_id:userId,
        permission_key:permissionKey,
        allowed,
        reason,
        updated_by:actor.id,
        updated_at:new Date().toISOString()
      },{onConflict:"user_id,permission_key"}).select("*").single();
      if(error)throw error;

      await audit(userId,"staff_permission_changed",previous||{},updated,reason);
      return json(origin,{ok:true,permission:updated});
    }

    if(action==="clear_permission_override"){
      const userId=String(body.user_id||"");
      const permissionKey=String(body.permission_key||"");

      const {data:target}=await admin.from("staff_access")
        .select("role").eq("user_id",userId).maybeSingle();
      if(!target)return json(origin,{error:"Staff member not found."},404);
      if(target.role==="owner"&&actorStaff.role!=="owner"){
        return json(origin,{error:"Only an Owner can change another Owner's permissions."},403);
      }

      const {data:previous}=await admin.from("staff_permission_overrides")
        .select("*").eq("user_id",userId).eq("permission_key",permissionKey).maybeSingle();

      const {error}=await admin.from("staff_permission_overrides")
        .delete().eq("user_id",userId).eq("permission_key",permissionKey);
      if(error)throw error;

      await audit(userId,"staff_permission_override_cleared",previous||{},{
        permission_key:permissionKey,uses_role_default:true
      },reason);

      return json(origin,{ok:true});
    }

    return json(origin,{error:"Invalid staff management action."},400);
  }catch(error){
    console.error(error);
    return json(origin,{error:error instanceof Error?error.message:"Staff management failed."},500);
  }
}
