begin;

-- Validation data generated from the existing Adult self-assessment.
-- The detail controls are built by the form only for selected symptoms.
create table private.member_health_question_catalog (
  name text primary key,
  spec jsonb not null
);
alter table private.member_health_question_catalog enable row level security;
revoke all on private.member_health_question_catalog from public, anon, authenticated, service_role;

with source as (
  select $catalog${
  "assessment_for":{"section":0,"kind":"radio","options":["Myself"]},
  "assessment_consent":{"section":0,"kind":"radio","options":["Yes, continue"]},
  "disclaimer_acknowledgment":{"section":0,"kind":"checkbox","options":["Acknowledged"]},
  "primary_goals":{"section":1,"kind":"checkbox","options":["Energy","Digestion","Sleep","Pain","Strength","Mobility","Body composition","Hormones","Fertility","Mental clarity","Stress","Mood","Athletic performance","Healthy aging/longevity","Prevention","Other"],"max":3},
  "primary_goals_other":{"section":1,"kind":"textarea","when":{"key":"primary_goals","values":["Other"]},"optional":true},
  "overall_quality_of_life":{"section":1,"kind":"range"},
  "qol_energy":{"section":1,"kind":"range"},
  "qol_sleep":{"section":1,"kind":"range"},
  "qol_digestion":{"section":1,"kind":"range"},
  "qol_physical_comfort":{"section":1,"kind":"range"},
  "qol_strength_mobility":{"section":1,"kind":"range"},
  "qol_mental_clarity":{"section":1,"kind":"range"},
  "qol_emotional_well_being":{"section":1,"kind":"range"},
  "qol_ability_to_handle_stress":{"section":1,"kind":"range"},
  "qol_ability_to_work_parent_study":{"section":1,"kind":"range"},
  "qol_ability_to_enjoy_life":{"section":1,"kind":"range"},
  "health_interference":{"section":1,"kind":"radio","options":["Not at all","Slightly","Moderately","Significantly","My health controls much of my life"]},
  "diagnosed_conditions":{"section":1,"kind":"radio","options":["No","Yes"]},
  "diagnosed_conditions_details":{"section":1,"kind":"textarea","when":{"key":"diagnosed_conditions","values":["Yes"]},"optional":true},
  "prescription_medications":{"section":1,"kind":"radio","options":["No","Yes"]},
  "prescription_medications_details":{"section":1,"kind":"textarea","when":{"key":"prescription_medications","values":["Yes"]},"optional":true},
  "regular_supplements":{"section":1,"kind":"radio","options":["No","Yes"]},
  "regular_supplements_details":{"section":1,"kind":"textarea","when":{"key":"regular_supplements","values":["Yes"]},"optional":true},
  "surgeries_injuries":{"section":1,"kind":"radio","options":["No","Yes"]},
  "surgeries_injuries_details":{"section":1,"kind":"textarea","when":{"key":"surgeries_injuries","values":["Yes"]},"optional":true},
  "most_concerning_symptoms":{"section":1,"kind":"textarea"},
  "ninety_day_goal":{"section":1,"kind":"textarea"},
  "self_perceived_spectrum":{"section":1,"kind":"radio","options":["Peace","Impaired","Dysregulated","Chronic","Chaos","I'm not sure"]},
  "urgent_safety_flag":{"section":1,"kind":"radio","options":["No","Yes"]},
  "hydration_symptoms":{"section":2,"kind":"checkbox","options":["Strong thirst","Dry mouth","Dry lips","Dark/concentrated urine","Frequent headaches","Lightheadedness when standing","Muscle cramping","Exercise-related cramping","Fatigue","Constipation/hard stool","Feeling unusually thirsty despite drinking frequently","Very frequent urination","Waking repeatedly to urinate","Difficulty tolerating heat","Other","None of these"],"symptom":true},
  "hydration_other":{"section":2,"kind":"textarea","when":{"key":"hydration_symptoms","values":["Other"]},"optional":true},
  "water_source":{"section":2,"kind":"select-one","options":["Properly filtered/remineralized water","Well water","Spring water","Municipal tap water","Reverse osmosis","Bottled water","Water filter - unsure what type","Other","I don't know"]},
  "water_filtration_mineralization":{"section":2,"kind":"textarea","optional":true},
  "water_intake_consistency":{"section":2,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always","I don't know"]},
  "electrolyte_consistency":{"section":2,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "hydration_proficiency":{"section":2,"kind":"select-one","options":["I don't understand it yet","Beginner","Somewhat confident","Very confident","I have a strong system that works for me"]},
  "hydration_strengths":{"section":2,"kind":"checkbox","options":["Good drinking water","Consistent water intake","Good electrolyte intake","Minimal excessive alcohol","Appropriate hydration around exercise","I recognize thirst/dehydration signals well"],"optional":true},
  "urinary_symptoms":{"section":3,"kind":"checkbox","options":["Very dark urine","Unusually foamy urine","Strong/unusual urine odor","Excessive urinary frequency","Significant urgency","Facial/hand/ankle swelling","Persistent flank/lower-back discomfort","Blood in urine","Painful urination","None of these"],"symptom":true},
  "pale_yellow_urine":{"section":3,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "liver_bile_symptoms":{"section":3,"kind":"checkbox","options":["Pale/clay-colored stool","Frequently greasy/floating stool","Nausea after fatty foods","Discomfort beneath the right ribs","Persistent unexplained itching","Strong food intolerance after high-fat meals","Yellowing of eyes/skin","Persistent severe pain","None of these"],"symptom":true},
  "lymphatic_symptoms":{"section":3,"kind":"checkbox","options":["Persistent puffiness/swelling","Heavy-feeling limbs","Tender/enlarged lymph nodes","Persistent congestion","Frequent unexplained swelling","Generalized tenderness","Difficulty becoming physically warm/sweating during activity","None of these"],"symptom":true},
  "whole_body_movement":{"section":3,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "sedentary_periods":{"section":3,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "walking_regularity":{"section":3,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "overnight_recovery_symptoms":{"section":3,"kind":"checkbox","options":["Wake with brain fog","Morning headache","Morning mental fatigue","Difficulty feeling fully awake","Poor memory in the morning","Frequent nighttime awakening","Wake feeling unrefreshed despite enough time in bed","None of these"],"symptom":true},
  "reproductive_screen_path":{"section":3,"kind":"select-one","options":["Female","Male"]},
  "reproductive_female_symptoms":{"section":3,"kind":"checkbox","options":["Significant menstrual clotting","Very heavy menstrual bleeding","Significant pelvic pressure/bloating","Spotting between periods","Unusual cycle-associated swelling","Significant pelvic pain","None of these"],"when":{"key":"reproductive_screen_path","values":["Female"]},"symptom":true},
  "reproductive_male_symptoms":{"section":3,"kind":"checkbox","options":["Persistent pelvic discomfort","Painful ejaculation","Urinary changes","Erectile changes","Significant libido decline","None of these"],"when":{"key":"reproductive_screen_path","values":["Male"]},"symptom":true},
  "lungs_symptoms":{"section":3,"kind":"checkbox","options":["Shortness of breath","Difficulty taking a comfortable deep breath","Wheezing","Persistent cough","Chronic throat clearing","Chest congestion","Poor tolerance for normal cardiovascular activity","Frequent mouth breathing","None of these"],"symptom":true},
  "lung_exposures":{"section":3,"kind":"checkbox","options":["Smoking","Vaping","Secondhand smoke","Workplace dust/fumes","Mold/dampness concerns","Poor indoor ventilation","None of these"],"optional":true},
  "electrobiology_symptoms":{"section":4,"kind":"checkbox","options":["Difficulty falling asleep","Difficulty waking","Inconsistent energy rhythm","Late-night alertness","Morning grogginess","Brain fog","Poor concentration","Headaches","Restlessness at night","None of these"],"symptom":true},
  "sleep_wake_consistency":{"section":4,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "morning_daylight":{"section":4,"kind":"radio","options":["<15 minutes","15–30 minutes","30–60 minutes","1–2 hours","Usually later","Rarely"]},
  "evening_light_exposure":{"section":4,"kind":"select-one","options":["Very little","Low","Moderate","High","Very high"]},
  "device_habits":{"section":4,"kind":"checkbox","options":["Sleep beside my phone","Use screens in bed","Keep Bluetooth devices on my body for long periods","Spend most of the day around screens/electronics","Have Wi-Fi equipment near sleeping areas","None of these"],"optional":true},
  "outdoor_time":{"section":4,"kind":"select-one","options":["Very little","Less than 30 minutes/day","30–60 minutes/day","1–2 hours/day","More than 2 hours/day"]},
  "grounding_frequency":{"section":4,"kind":"select-one","options":["Never","Rarely","Weekly","Several times a week","Daily"]},
  "living_diet_symptoms":{"section":5,"kind":"checkbox","options":["Reflux","Burping","Heavy/full feeling after eating","Bloating soon after meals","Nausea","Feeling sleepy after meals","Significant energy crash","Poor appetite","Excessive hunger","Strong cravings","None of these"],"symptom":true},
  "eating_eat_slowly_enough_to_chew_thoroughly":{"section":5,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "eating_eat_while_relatively_relaxed":{"section":5,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "eating_eat_without_significant_distraction":{"section":5,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "eating_stop_eating_when_comfortably_satisfied":{"section":5,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "eating_consume_mostly_whole_minimally_processed_foods":{"section":5,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "eating_include_fermented_foods_if_tolerated":{"section":5,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "eating_avoid_habitual_overeating":{"section":5,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "eating_maintain_an_eating_rhythm_that_works_well_for_you":{"section":5,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "nutrition_protein":{"section":5,"kind":"select-one","options":["Not confident","Slightly confident","Somewhat confident","Very confident","Highly confident"]},
  "nutrition_essential_fats":{"section":5,"kind":"select-one","options":["Not confident","Slightly confident","Somewhat confident","Very confident","Highly confident"]},
  "nutrition_carbohydrate_appropriate_for_activity":{"section":5,"kind":"select-one","options":["Not confident","Slightly confident","Somewhat confident","Very confident","Highly confident"]},
  "nutrition_fiber":{"section":5,"kind":"select-one","options":["Not confident","Slightly confident","Somewhat confident","Very confident","Highly confident"]},
  "nutrition_minerals":{"section":5,"kind":"select-one","options":["Not confident","Slightly confident","Somewhat confident","Very confident","Highly confident"]},
  "nutrition_vitamins":{"section":5,"kind":"select-one","options":["Not confident","Slightly confident","Somewhat confident","Very confident","Highly confident"]},
  "nutrition_colorful_plants_antioxidant_rich_foods":{"section":5,"kind":"select-one","options":["Not confident","Slightly confident","Somewhat confident","Very confident","Highly confident"]},
  "whole_food_percentage":{"section":5,"kind":"radio","options":["<25%","25–49%","50–69%","70–79%","80–89%","90%+"]},
  "functional_training_symptoms":{"section":6,"kind":"checkbox","options":["Recurring pain during movement","Joint stiffness","Limited range of motion","Poor balance","Poor coordination","Low strength","Low endurance","Frequent exercise-related injury","Fear of certain movements","Difficulty getting off the floor","Difficulty lifting/carrying everyday objects","None of these"],"symptom":true},
  "movement_squatting":{"section":6,"kind":"select-one","options":["Not able / not appropriate","Not confident","Somewhat confident","Very confident","Highly confident"]},
  "movement_hinging":{"section":6,"kind":"select-one","options":["Not able / not appropriate","Not confident","Somewhat confident","Very confident","Highly confident"]},
  "movement_pushing":{"section":6,"kind":"select-one","options":["Not able / not appropriate","Not confident","Somewhat confident","Very confident","Highly confident"]},
  "movement_pulling":{"section":6,"kind":"select-one","options":["Not able / not appropriate","Not confident","Somewhat confident","Very confident","Highly confident"]},
  "movement_carrying":{"section":6,"kind":"select-one","options":["Not able / not appropriate","Not confident","Somewhat confident","Very confident","Highly confident"]},
  "movement_lunging":{"section":6,"kind":"select-one","options":["Not able / not appropriate","Not confident","Somewhat confident","Very confident","Highly confident"]},
  "movement_rotating":{"section":6,"kind":"select-one","options":["Not able / not appropriate","Not confident","Somewhat confident","Very confident","Highly confident"]},
  "movement_balancing":{"section":6,"kind":"select-one","options":["Not able / not appropriate","Not confident","Somewhat confident","Very confident","Highly confident"]},
  "movement_running_jumping_when_appropriate":{"section":6,"kind":"select-one","options":["Not able / not appropriate","Not confident","Somewhat confident","Very confident","Highly confident"]},
  "training_sessions_weekly":{"section":6,"kind":"select-one","options":["0","1–2","3–4","5–6","7+"]},
  "training_program":{"section":6,"kind":"radio","options":["No program","Exercise randomly","Basic routine","Structured progressive program","Structured individualized program"]},
  "performance_strength":{"section":6,"kind":"range"},
  "performance_mobility":{"section":6,"kind":"range"},
  "performance_cardiovascular_fitness":{"section":6,"kind":"range"},
  "performance_speed_power_where_relevant":{"section":6,"kind":"range"},
  "performance_athletic_confidence":{"section":6,"kind":"range"},
  "body_allows_activities":{"section":6,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "recovery_sleep_symptoms":{"section":7,"kind":"checkbox","options":["Difficulty falling asleep","Frequent waking","Early waking","Snoring","Waking unrefreshed","Daytime sleepiness","Needing stimulants to function","Irregular sleep schedule","None of these"],"symptom":true},
  "recovery_breathing_symptoms":{"section":7,"kind":"checkbox","options":["Habitual mouth breathing","Shallow breathing","Breath holding under stress","Poor tolerance for nasal breathing","Feeling chronically “air hungry”","None of these"],"symptom":true},
  "recovery_nervous_system_symptoms":{"section":7,"kind":"checkbox","options":["Feeling wired but tired","Difficulty relaxing","Easily startled","Constant internal tension","Unable to mentally switch off","None of these"],"symptom":true},
  "recovery_capacity_symptoms":{"section":7,"kind":"checkbox","options":["Excessive soreness","Poor recovery after exercise","Constant fatigue","Need several days to recover from normal activity","None of these"],"symptom":true},
  "recovery_behavior_regular_sleep_schedule":{"section":7,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "recovery_behavior_relaxation_decompression":{"section":7,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "recovery_behavior_rest_days":{"section":7,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "recovery_behavior_walking_light_movement":{"section":7,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "recovery_behavior_mobility":{"section":7,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "recovery_behavior_breathwork":{"section":7,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "recovery_behavior_appropriate_recovery_after_training":{"section":7,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "temperature_tolerance":{"section":7,"kind":"select-one","options":["Very poorly","Poorly","Moderately","Well","Very well"]},
  "temperature_practices":{"section":7,"kind":"textarea","optional":true},
  "bowel_movement_frequency":{"section":8,"kind":"select-one","options":["2–4/day","1/day","Every other day","Fewer than 3/week","Highly variable","Multiple loose movements/day"]},
  "bristol_stool_types":{"section":8,"kind":"checkbox","options":["Type 1 - separate hard lumps","Type 2 - lumpy sausage","Type 3 - cracked sausage","Type 4 - smooth, soft sausage","Type 5 - soft blobs","Type 6 - mushy pieces","Type 7 - watery"],"max":3,"optional":true},
  "colon_symptoms":{"section":8,"kind":"checkbox","options":["Straining","Incomplete evacuation","Bloating/pressure","Urgency","Diarrhea","Constipation","None of these"],"symptom":true},
  "colon_follow_up":{"section":8,"kind":"textarea","optional":true},
  "gi_symptoms":{"section":8,"kind":"checkbox","options":["Gas","Cramping","Abdominal pain","Reflux","Food-triggered symptoms","Mucus","Unpredictable stools","None of these"],"symptom":true},
  "plant_food_diversity":{"section":8,"kind":"select-one","options":["Very limited","Limited","Moderate","Diverse","Very diverse"]},
  "fermented_foods":{"section":8,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "fiber_whole_foods":{"section":8,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "antibiotics_last_year":{"section":8,"kind":"radio","options":["No","Yes","Prefer not to answer"],"optional":true},
  "microbiome_testing":{"section":8,"kind":"radio","options":["No","Yes"],"optional":true},
  "microbiome_testing_details":{"section":8,"kind":"textarea","when":{"key":"microbiome_testing","values":["Yes"]},"optional":true},
  "hormone_pathway":{"section":9,"kind":"radio","options":["Male","Female cycling","Pregnant","Postpartum","Perimenopause","Menopause","Prefer not to answer"]},
  "hormone_everyone_symptoms":{"section":9,"kind":"checkbox","options":["Libido changes","Energy changes","Recovery changes","Body composition changes","Hair changes","Skin changes","Temperature regulation changes","Mood instability","Sleep changes","Fertility concerns","None of these"],"symptom":true},
  "cycle_length":{"section":9,"kind":"textarea","when":{"key":"hormone_pathway","values":["Female cycling"]},"optional":true},
  "hormone_cycling_symptoms":{"section":9,"kind":"checkbox","options":["Irregular cycles","Heavy bleeding","Significant cramping","PMS","Changes in ovulation signs","Mid-cycle pain","Spotting","Breast tenderness","Menstrual migraines","Fertility concerns","None of these"],"when":{"key":"hormone_pathway","values":["Female cycling"]},"symptom":true},
  "pregnancy_trimester":{"section":9,"kind":"select-one","options":["First","Second","Third","Prefer not to answer"],"when":{"key":"hormone_pathway","values":["Pregnant"]},"optional":true},
  "hormone_pregnancy_symptoms":{"section":9,"kind":"checkbox","options":["Low energy","Sleep challenges","Nausea","Emotional well-being concerns","None of these"],"when":{"key":"hormone_pathway","values":["Pregnant"]},"symptom":true},
  "pregnancy_medical_support":{"section":9,"kind":"radio","options":["Yes","No","Prefer not to answer"],"when":{"key":"hormone_pathway","values":["Pregnant"]},"optional":true},
  "months_postpartum":{"section":9,"kind":"textarea","when":{"key":"hormone_pathway","values":["Postpartum"]},"optional":true},
  "breastfeeding":{"section":9,"kind":"radio","options":["Yes","No","Prefer not to answer"],"when":{"key":"hormone_pathway","values":["Postpartum"]},"optional":true},
  "cycle_returned":{"section":9,"kind":"radio","options":["Yes","No","Not applicable / prefer not to answer"],"when":{"key":"hormone_pathway","values":["Postpartum"]},"optional":true},
  "hormone_postpartum_symptoms":{"section":9,"kind":"checkbox","options":["Recovery challenges","Sleep challenges","Libido changes","Pelvic symptoms","Mood changes","Fatigue","None of these"],"when":{"key":"hormone_pathway","values":["Postpartum"]},"symptom":true},
  "hormone_menopause_symptoms":{"section":9,"kind":"checkbox","options":["Hot flashes","Night sweats","Cycle changes","Sleep disruption","Libido changes","Vaginal symptoms","Mood changes","Body composition changes","Cognition changes","None of these"],"when":{"key":"hormone_pathway","values":["Perimenopause","Menopause"]},"symptom":true},
  "hormone_exposure_markers":{"section":9,"kind":"checkbox","options":["Heating food in plastic","Heavy fragrance use","Occupational chemical exposure","Frequent pesticide exposure","High reliance on highly processed packaged food","None of these"],"optional":true},
  "neural_symptoms":{"section":10,"kind":"checkbox","options":["Memory problems","Difficulty concentrating","Difficulty starting tasks","Difficulty completing tasks","Slower thinking","Decision fatigue","Difficulty problem-solving","Excessive worry/prediction","Intrusive thinking","Lack of creativity/imagination","Mental fatigue","None of these"],"symptom":true},
  "stress_overwhelm":{"section":10,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "stress_return_to_baseline":{"section":10,"kind":"select-one","options":["Very slowly","Slowly","It varies","Quickly","Very quickly"]},
  "stimulation_habits":{"section":10,"kind":"checkbox","options":["Check my phone automatically","Struggle to tolerate boredom","Need constant entertainment","Jump rapidly between tasks","Consume short-form content for long periods","Feel unable to focus without stimulation","Use caffeine/stimulation to overcome mental fatigue","None of these"],"optional":true},
  "challenging_learning":{"section":10,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "memory_skill_activities":{"section":10,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "cognitive_attention":{"section":10,"kind":"range"},
  "cognitive_memory":{"section":10,"kind":"range"},
  "cognitive_executive_function":{"section":10,"kind":"range"},
  "cognitive_processing_speed":{"section":10,"kind":"range"},
  "cognitive_emotional_regulation":{"section":10,"kind":"range"},
  "cognitive_creativity":{"section":10,"kind":"range"},
  "cognitive_learning":{"section":10,"kind":"range"},
  "cognitive_mental_stamina":{"section":10,"kind":"range"},
  "daily_habit_consistency":{"section":11,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "weekly_rhythm":{"section":11,"kind":"radio","options":["No","Somewhat","Yes"]},
  "monthly_goal_review":{"section":11,"kind":"select-one","options":["Never","A few times a year","Monthly","Several times a month","Weekly"]},
  "routine_friction":{"section":11,"kind":"radio","options":["I know what I should do but rarely do it","I frequently start and stop","I'm somewhat consistent","I'm consistent unless life gets stressful","My routines remain stable even when life gets busy"]},
  "routine_restart":{"section":11,"kind":"radio","options":["Same/next day","Within a few days","Within a week","Several weeks","I often don't restart"]},
  "self_talk":{"section":12,"kind":"select-one","options":["Very destructive","Mostly destructive","Mixed","Mostly constructive","Highly constructive"]},
  "gratitude":{"section":12,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "emotional_patterns_symptoms":{"section":12,"kind":"checkbox","options":["Chronic worry","Anger","Resentment","Shame","Hopelessness","Loneliness","Feeling overwhelmed","Fear","Low self-worth","Emotional numbness","Difficulty enjoying life","None of these"],"symptom":true},
  "positive_environment":{"section":12,"kind":"range"},
  "self_education":{"section":12,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Almost always"]},
  "life_purpose":{"section":12,"kind":"range"},
  "self_harm_safety_flag":{"section":12,"kind":"radio","options":["No","Yes"]},
  "monthly_health_spending":{"section":13,"kind":"radio","options":["<$100","$100–249","$250–499","$500–999","$1,000–2,499","$2,500+","Prefer not to answer"]},
  "health_spending_categories":{"section":13,"kind":"textarea","optional":true},
  "health_spending_waste":{"section":13,"kind":"radio","options":["Almost none","A little","Some","A lot","I honestly don't know"]},
  "wellness_budget":{"section":13,"kind":"radio","options":["No","Somewhat / informal","Yes"]},
  "unexpected_health_expense":{"section":13,"kind":"radio","options":["Completely unprepared","Slightly prepared","Moderately prepared","Well prepared","Very well prepared"]},
  "optional_health_savings_range":{"section":13,"kind":"textarea","optional":true},
  "money_blocks_health":{"section":13,"kind":"select-one","options":["Never","Rarely","Sometimes","Often","Very often"]},
  "budget_priority_confidence":{"section":13,"kind":"select-one","options":["Not confident","Slightly confident","Somewhat confident","Very confident","Highly confident"]},
  "additional_context":{"section":14,"kind":"textarea","optional":true},
  "final_accuracy":{"section":14,"kind":"radio","options":["Yes, submit my assessment"]},
  "_symptomDetails":{"frequency":{"kind":"select-one","options":["Rarely","Sometimes","Often","Almost Daily"]},"disruption":{"kind":"select-one","options":["Barely noticeable","Mild","Moderate","Significant","Severe"]},"duration":{"kind":"select-one","options":["Less than 2 weeks","2 weeks to under 2 months","2–3 months","More than 3 months to 1 year","More than one year"]}}
}$catalog$::jsonb as manifest
), fields as (
  select key, value from source, jsonb_each(manifest - '_symptomDetails')
), details as (
  select key, value from source, jsonb_each(manifest->'_symptomDetails')
)
insert into private.member_health_question_catalog(name, spec)
select key, value from fields
union all
select regexp_replace(f.key, '_symptoms$', '') || '_' ||
       trim(both '_' from regexp_replace(lower(choice collate "C"), '[^a-z0-9]+', '_', 'g')) || '_' || d.key,
       d.value || jsonb_build_object('section', f.value->'section',
          'when', jsonb_build_object('key', f.key, 'values', jsonb_build_array(choice)))
from fields f cross join details d
cross join lateral jsonb_array_elements_text(f.value->'options') choice
where f.value->'symptom' = 'true' and choice not in ('', 'None of these', 'Prefer not to answer');

-- Supplement only gaps. Free assessment drafts (including locked submissions),
-- released reports, coach assignments and MK4 responses stay unchanged.
create table private.member_roadmap_supplements (
  contact_id uuid not null references public.contacts(id) on delete cascade,
  member_user uuid not null,
  revision integer not null check (revision > 0),
  answers jsonb not null check (jsonb_typeof(answers) = 'object'),
  updated_at timestamptz not null default now(),
  primary key (contact_id, member_user)
);
alter table private.member_roadmap_supplements enable row level security;
revoke all on private.member_roadmap_supplements from public, anon, authenticated, service_role;

create function private.valid_health_answer(spec jsonb, response jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  n integer;
begin
  if spec is null or jsonb_typeof(response) is distinct from 'array' then return false; end if;
  n := jsonb_array_length(response);
  if n = 0 or n > coalesce((spec->>'max')::integer, 100)
    or (n > 1 and (spec->>'kind' <> 'checkbox' or response ?| array['None of these','Prefer not to answer']))
    or exists (select from jsonb_array_elements(response) v
      where jsonb_typeof(v) <> 'string' or length(v#>>'{}') > 3000 or v#>>'{}' !~ '[^[:space:]]')
    or (select count(distinct v) from jsonb_array_elements(response) v) <> n
  then return false; end if;
  if response = '["Prefer not to answer"]' and spec->'optional' = 'true' then return true; end if;
  if spec->>'kind' = 'textarea' then return true; end if;
  if spec->>'kind' = 'range' then return response->>0 ~ '^([1-9]|10)$'; end if;
  return coalesce(spec->'options' @> response, false);
end $$;
revoke all on function private.valid_health_answer(jsonb,jsonb) from public, anon, authenticated, service_role;

create function private.member_health_questions(op text, payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  cid uuid;
  profile jsonb;
  summary jsonb;
  supplement private.member_roadmap_supplements;
  known jsonb;
  incoming jsonb := '{}';
  applicable text[];
  missing boolean;
begin
  if actor is null or op is null or op not in ('summary','read','roadmap') then raise insufficient_privilege; end if;
  if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text) > 750000
    or (op <> 'roadmap' and payload <> '{}') then raise invalid_parameter_value; end if;
  select contact_id into strict cid from public.client_access where user_id=actor and status='active';
  if op='roadmap' then
    -- Serialize with #338 measurements and profile changes as well as other tabs.
    perform pg_advisory_xact_lock(hashtextextended('mk4:'||cid::text,0));
  end if;
  -- #338 enforces active membership (including the existing migrated member
  -- exception), checks the source workflow and projects the starting score.
  summary := private.review_member_profile('summary',null,'{}');
  profile := private.review_member_profile('read',null,'{}');
  select * into supplement from private.member_roadmap_supplements
    where contact_id=cid and member_user=actor;

  -- Reuse verified Adult self answers by field, across linked workflows.
  -- Preserve older terminology and explicit zeroes. A default slider in a
  -- later, unreached panel of a draft is not evidence of an answer.
  with eligible as (
    select d.id, d.snapshot, d.status, d.updated_at
    from private.vitality_assessment_drafts d
    join public.workflow_records w on w.id=d.workflow_id and w.contact_id=d.contact_id
    where d.contact_id=cid and (w.user_id is null or w.user_id=actor)
      and w.workflow_type='vitality_assessment' and d.verified_at is not null
      and ((w.status='completed' and d.status='completed')
        or (w.status='in_progress' and d.status in ('draft','submitting','delivery_uncertain')))
      and d.snapshot->>'pathway'='Adult'
      and private.vitality_snapshot_values(d.snapshot,'assessment_for')='["Myself"]'
  ), history as (
    select distinct on (q.name) q.name, a.response
    from eligible e
    cross join lateral jsonb_object_keys(e.snapshot->'fields') k
    join private.member_health_question_catalog q on q.name=k
    cross join lateral (
      select jsonb_agg(v order by n) as response
      from jsonb_array_elements(private.vitality_snapshot_values(e.snapshot,q.name)) with ordinality vals(v,n)
      where jsonb_typeof(v) in ('number','boolean','string') and v#>>'{}' ~ '[^[:space:]]'
    ) a
    where a.response is not null
      and (q.name not in ('assessment_consent','disclaimer_acknowledgment')
        or private.valid_health_answer(q.spec, a.response))
      and not (e.status <> 'completed' and q.spec->>'kind'='range' and a.response->>0='5'
        and (case when e.snapshot->>'section' ~ '^[0-9]{1,3}$' then (e.snapshot->>'section')::int else -1 end)
          < (q.spec->>'section')::int)
    order by q.name,e.updated_at desc nulls last,e.id desc
  )
  select coalesce(supplement.answers,'{}') || coalesce(jsonb_object_agg(name,response),'{}') into known from history;

  -- MK4 Diagnostic 3 is the same prompt. Do not infer other Roadmap
  -- responses from loosely related intake fields.
  if not (known ? 'most_concerning_symptoms') and profile#>>'{answers,health3}' ~ '[^[:space:]]' then
    known := known || jsonb_build_object('most_concerning_symptoms',jsonb_build_array(profile#>>'{answers,health3}'));
  end if;

  if op='roadmap' then
    if payload - array['source','revision','roadmap_revision','roadmap'] <> '{}'
      or jsonb_typeof(payload->'roadmap') is distinct from 'object' or payload->'roadmap'='{}'
    then raise invalid_parameter_value; end if;
    if payload->'source' is distinct from profile->'source' or payload->'revision' is distinct from profile->'revision'
      or payload->'roadmap_revision' is distinct from to_jsonb(coalesce(supplement.revision,0))
    then raise exception 'Reload your answers' using errcode='40001'; end if;
    incoming := payload->'roadmap';
    if exists(select from jsonb_object_keys(incoming) k where known ? k)
    then raise exception 'Answer already recorded' using errcode='40001'; end if;
    if exists(select from jsonb_each(incoming) a left join private.member_health_question_catalog q on q.name=a.key
      where not private.valid_health_answer(q.spec,a.value)) then raise invalid_parameter_value; end if;
    known := known || incoming;
    if incoming - array['assessment_for','assessment_consent','disclaimer_acknowledgment'] <> '{}'
       and not (known ?& array['assessment_for','assessment_consent','disclaimer_acknowledgment'])
    then raise invalid_parameter_value; end if;
  end if;

  -- A detail is eligible only if every ancestor is eligible, including the
  -- selected screening pathway, symptom and any "Other" follow-up.
  with recursive active(name) as (
    select name from private.member_health_question_catalog where spec#>>'{when,key}' is null
    union all
    select q.name from active p join private.member_health_question_catalog q on q.spec#>>'{when,key}'=p.name
    where known->p.name ?| array(select jsonb_array_elements_text(q.spec#>'{when,values}'))
  )
  select array_agg(name), bool_or(not (known ? name)) into applicable,missing from active;
  if applicable is null then raise exception 'Question catalog unavailable'; end if;
  if summary#>>'{items,goals}' in ('pending','skipped') and known ? 'ninety_day_goal' then
    summary := jsonb_set(summary,'{items,goals}','"completed"');
  end if;
  if op='summary' then return summary || jsonb_build_object('roadmap_missing',missing); end if;
  if op='roadmap' then
    if incoming - applicable <> '{}' then raise invalid_parameter_value; end if;
    insert into private.member_roadmap_supplements as s (contact_id,member_user,revision,answers)
      values(cid,actor,1,incoming)
      on conflict (contact_id,member_user) do update
      set answers=s.answers || excluded.answers,revision=s.revision+1,updated_at=now()
      returning * into supplement;
  end if;
  return profile || jsonb_build_object('items',summary->'items','standalone',summary->'standalone',
    'roadmap_revision',coalesce(supplement.revision,0),'roadmap_missing',missing,
    'roadmap',(select coalesce(jsonb_object_agg(key,value),'{}') from jsonb_each(known) where key=any(applicable)));
end $$;

create function public.member_health_questions(op text,payload jsonb default '{}')
returns jsonb language sql security invoker set search_path = '' as $$
  select private.member_health_questions(op,payload)
$$;
revoke all on function private.member_health_questions(text,jsonb), public.member_health_questions(text,jsonb)
  from public, anon, service_role;
grant execute on function private.member_health_questions(text,jsonb), public.member_health_questions(text,jsonb)
  to authenticated;
commit;
