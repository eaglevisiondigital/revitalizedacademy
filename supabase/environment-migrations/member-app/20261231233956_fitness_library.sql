-- Generated from the standard movements, muscle groups, equipment and
-- compatible variations below. A clean catalog holds 3,311 movements.
-- Of those, 3,038 cover strength, 147 cardio, 76 mobility, 30 walking
-- and 20 recovery. The tracking defaults are 2,040 weighted exercises,
-- 944 rep counts and 327 timed exercises.
-- Use the same exercise IDs as staff programming. Keep local names, including
-- archived and draft exercises, and leave approval and source fields alone.
with library(name, category, movement, muscle, gear, metric) as (
  values
    ('Barbell Bench Press', 'strength', 'strength', 'chest', 'barbell,bench', 'weight'),
    ('Dumbbell Bench Press', 'strength', 'strength', 'chest', 'dumbbells,bench', 'weight'),
    ('Incline Dumbbell Press', 'strength', 'strength', 'chest', 'dumbbells,bench', 'weight'),
    ('Dumbbell Floor Press', 'strength', 'strength', 'chest', 'dumbbells', 'weight'),
    ('Chest Press Machine', 'strength', 'strength', 'chest', 'machine', 'weight'),
    ('Cable Fly', 'strength', 'strength', 'chest', 'cable', 'weight'),
    ('Barbell Overhead Press', 'strength', 'strength', 'shoulders', 'barbell', 'weight'),
    ('Dumbbell Shoulder Press', 'strength', 'strength', 'shoulders', 'dumbbells', 'weight'),
    ('Dumbbell Lateral Raise', 'strength', 'strength', 'shoulders', 'dumbbells', 'weight'),
    ('Dumbbell Reverse Fly', 'strength', 'strength', 'shoulders', 'dumbbells', 'weight'),
    ('Cable Face Pull', 'strength', 'strength', 'shoulders', 'cable', 'weight'),
    ('Barbell Row', 'strength', 'strength', 'back', 'barbell', 'weight'),
    ('Single-Arm Dumbbell Row', 'strength', 'strength', 'back', 'dumbbell,bench', 'weight'),
    ('Seated Cable Row', 'strength', 'strength', 'back', 'cable', 'weight'),
    ('Lat Pulldown', 'strength', 'strength', 'back', 'cable', 'weight'),
    ('Dumbbell Curl', 'strength', 'strength', 'biceps', 'dumbbells', 'weight'),
    ('Hammer Curl', 'strength', 'strength', 'biceps', 'dumbbells', 'weight'),
    ('Barbell Curl', 'strength', 'strength', 'biceps', 'barbell', 'weight'),
    ('Triceps Pushdown', 'strength', 'strength', 'triceps', 'cable', 'weight'),
    ('Overhead Triceps Extension', 'strength', 'strength', 'triceps', 'dumbbell', 'weight'),
    ('Barbell Back Squat', 'strength', 'strength', 'quadriceps', 'barbell,rack', 'weight'),
    ('Barbell Front Squat', 'strength', 'strength', 'quadriceps', 'barbell,rack', 'weight'),
    ('Goblet Squat', 'strength', 'strength', 'quadriceps', 'dumbbell,kettlebell', 'weight'),
    ('Dumbbell Split Squat', 'strength', 'strength', 'quadriceps', 'dumbbells', 'weight'),
    ('Dumbbell Walking Lunge', 'strength', 'strength', 'quadriceps', 'dumbbells', 'weight'),
    ('Leg Press', 'strength', 'strength', 'quadriceps', 'machine', 'weight'),
    ('Leg Extension', 'strength', 'strength', 'quadriceps', 'machine', 'weight'),
    ('Seated Leg Curl', 'strength', 'strength', 'hamstrings', 'machine', 'weight'),
    ('Barbell Deadlift', 'strength', 'strength', 'full_body', 'barbell', 'weight'),
    ('Trap Bar Deadlift', 'strength', 'strength', 'full_body', 'trap bar', 'weight'),
    ('Dumbbell Romanian Deadlift', 'strength', 'strength', 'hamstrings', 'dumbbells', 'weight'),
    ('Barbell Romanian Deadlift', 'strength', 'strength', 'hamstrings', 'barbell', 'weight'),
    ('Barbell Hip Thrust', 'strength', 'strength', 'glutes', 'barbell,bench', 'weight'),
    ('Kettlebell Swing', 'strength', 'strength', 'glutes', 'kettlebell', 'weight'),
    ('Seated Calf Raise', 'strength', 'strength', 'calves', 'machine', 'weight'),
    ('Resistance Band Row', 'strength', 'bands', 'back', 'resistance band', 'reps'),
    ('Band Pull-Apart', 'strength', 'bands', 'shoulders', 'resistance band', 'reps'),
    ('Lateral Band Walk', 'strength', 'bands', 'glutes', 'resistance band', 'reps'),
    ('Bodyweight Squat', 'strength', 'bodyweight', 'quadriceps', '', 'reps'),
    ('Chair Squat', 'strength', 'bodyweight', 'quadriceps', 'chair', 'reps'),
    ('Reverse Lunge', 'strength', 'bodyweight', 'quadriceps', '', 'reps'),
    ('Side Lunge', 'strength', 'bodyweight', 'quadriceps', '', 'reps'),
    ('Step-Up', 'strength', 'bodyweight', 'quadriceps', 'step', 'reps'),
    ('Glute Bridge', 'strength', 'bodyweight', 'glutes', '', 'reps'),
    ('Calf Raise', 'strength', 'bodyweight', 'calves', '', 'reps'),
    ('Push-Up', 'strength', 'bodyweight', 'chest', '', 'reps'),
    ('Incline Push-Up', 'strength', 'bodyweight', 'chest', 'bench', 'reps'),
    ('Wall Push-Up', 'strength', 'bodyweight', 'chest', '', 'reps'),
    ('Pull-Up', 'strength', 'bodyweight', 'back', 'pull-up bar', 'reps'),
    ('Chin-Up', 'strength', 'bodyweight', 'back', 'pull-up bar', 'reps'),
    ('Triceps Dip', 'strength', 'bodyweight', 'triceps', 'parallel bars', 'reps'),
    ('Bird Dog', 'strength', 'core', 'core', '', 'reps'),
    ('Dead Bug', 'strength', 'core', 'core', '', 'reps'),
    ('Bicycle Crunch', 'strength', 'core', 'core', '', 'reps'),
    ('Reverse Crunch', 'strength', 'core', 'core', '', 'reps'),
    ('Wall Sit', 'strength', 'bodyweight', 'quadriceps', '', 'duration'),
    ('Plank', 'strength', 'core', 'core', '', 'duration'),
    ('Side Plank', 'strength', 'core', 'core', '', 'duration'),
    ('Hollow Hold', 'strength', 'core', 'core', '', 'duration'),
    ('Jumping Jacks', 'cardio', 'cardio', 'full_body', '', 'reps'),
    ('Burpee', 'cardio', 'hiit', 'full_body', '', 'reps'),
    ('Mountain Climbers', 'cardio', 'hiit', 'full_body', '', 'duration'),
    ('Jump Rope', 'cardio', 'cardio', 'full_body', 'jump rope', 'duration'),
    ('Running', 'cardio', 'cardio', 'full_body', '', 'duration'),
    ('Treadmill Run', 'cardio', 'cardio', 'full_body', 'treadmill', 'duration'),
    ('Stationary Bike', 'cardio', 'cardio', 'full_body', 'bike', 'duration'),
    ('Cycling', 'cardio', 'cardio', 'full_body', 'bike', 'duration'),
    ('Rowing Machine', 'cardio', 'cardio', 'full_body', 'rowing machine', 'duration'),
    ('Elliptical', 'cardio', 'cardio', 'full_body', 'elliptical', 'duration'),
    ('Stair Climber', 'cardio', 'cardio', 'full_body', 'stair climber', 'duration'),
    ('Lap Swimming', 'cardio', 'aquatic', 'full_body', 'pool', 'duration'),
    ('Water Aerobics', 'cardio', 'aquatic', 'full_body', 'pool', 'duration'),
    ('Brisk Walk', 'walking', 'cardio', 'full_body', '', 'duration'),
    ('Incline Walk', 'walking', 'cardio', 'full_body', 'treadmill', 'duration'),
    ('March in Place', 'walking', 'cardio', 'full_body', '', 'duration'),
    ('Arm Circles', 'mobility', 'mobility', 'shoulders', '', 'reps'),
    ('Cat-Cow', 'mobility', 'mobility', 'back', '', 'reps'),
    ('Ankle Circles', 'mobility', 'mobility', 'calves', '', 'reps'),
    ('Hip Circles', 'mobility', 'mobility', 'glutes', '', 'reps'),
    ('Shoulder Stretch', 'mobility', 'stretching', 'shoulders', '', 'duration'),
    ('Standing Calf Stretch', 'mobility', 'stretching', 'calves', '', 'duration'),
    ('Seated Hamstring Stretch', 'mobility', 'stretching', 'hamstrings', '', 'duration'),
    ('Figure Four Stretch', 'mobility', 'stretching', 'glutes', '', 'duration'),
    ('Foam Rolling', 'recovery', 'recovery', 'full_body', 'foam roller', 'duration'),
    ('Easy Spin', 'recovery', 'recovery', 'full_body', 'bike', 'duration'),
    ('Belly Breathing', 'recovery', 'recovery', 'core', '', 'duration')
), implements(code, label, equipment, metric) as (
  values
    ('db', 'Dumbbell', 'dumbbells', 'weight'),
    ('kb', 'Kettlebell', 'kettlebells', 'weight'),
    ('bb', 'Barbell', 'barbell', 'weight'),
    ('ez', 'EZ-Bar', 'ez bar', 'weight'),
    ('sm', 'Smith Machine', 'smith machine', 'weight'),
    ('cb', 'Cable', 'cable', 'weight'),
    ('rb', 'Resistance Band', 'resistance band', 'reps'),
    ('lm', 'Landmine', 'landmine,barbell', 'weight'),
    ('mb', 'Medicine Ball', 'medicine ball', 'weight'),
    ('sb', 'Sandbag', 'sandbag', 'weight'),
    ('pl', 'Plate', 'weight plate', 'weight'),
    ('tb', 'Trap Bar', 'trap bar', 'weight'),
    ('bw', null, '', 'reps'),
    ('wt', 'Weighted', 'added weight', 'weight'),
    ('tr', 'Suspension Trainer', 'suspension trainer', 'reps'),
    ('rg', 'Ring', 'gymnastic rings', 'reps'),
    ('sl', 'Slider', 'sliders', 'reps'),
    ('bl', 'Stability Ball', 'stability ball', 'reps'),
    ('lp', null, 'leg press machine', 'weight'),
    ('mc', 'Machine', 'machine', 'weight')
), strength(muscle, exercise, kit, setups, variations, support) as (
  -- Each row specifies which implements, setups and variations work together.
  -- An underscore keeps the ordinary version. Never split left and right.
  values
    ('chest', 'Push-Up', 'bw', 'Spiderman|Archer|Clapping|Deficit|Dive Bomber|Single-Arm|Knee|Hindu', '_', ''),
    ('back', 'Gorilla Row', 'db kb', '_', '_|Alternating', ''),
    ('back', 'Pendlay Row', 'bb', '_', '_|Wide Grip|Underhand Grip', ''),
    ('back', 'Shrug', 'tb', '_', '_', ''),
    ('back', 'Pull-Up', 'bw', 'Band-Assisted|Jumping|Scapular|Negative|Archer', '_', 'pull-up bar'),
    ('shoulders', 'Z-Press', 'bb db kb', '_', '_', ''),
    ('biceps', 'Zottman Curl', 'db', '_|Seated', '_|Alternating', ''),
    ('biceps', 'Biceps Curl', 'mc', '_|Preacher', '_|Single Arm', ''),
    ('quadriceps', 'Leg Extension', 'mc', '_', 'Single Leg|Alternating', ''),
    ('quadriceps', 'Squat', 'bb', 'Zercher|Overhead|Hack|Anderson', '_', ''),
    ('quadriceps', 'Squat', 'bw', 'Prisoner|Cyclist|Cossack|Sissy', '_', ''),
    ('quadriceps', 'Lunge', 'bw', 'Jumping|Alternating|Clock|Skater', '_', ''),
    ('quadriceps', 'Jump', 'bw', 'Box|Broad|Tuck|Squat|Lateral|Depth|Split', '_', ''),
    ('hamstrings', 'Nordic Curl', 'bw', 'Band-Assisted|Partner-Assisted', '_', ''),
    ('glutes', 'Clamshell', 'bw rb', '_|Reverse|Side Plank', '_', ''),
    ('glutes', 'Donkey Kick', 'bw rb', '_|Straight-Leg', '_', ''),
    ('glutes', 'Fire Hydrant', 'bw rb', '_', '_', ''),
    ('glutes', 'Hip Thrust', 'rb', '_|Single-Leg', '_', 'bench'),
    ('glutes', 'Glute Bridge', 'rb', '_|Single-Leg', '_', ''),
    ('core', 'V-Up', 'bw wt', '_|Alternating|Single-Leg', '_', ''),
    ('core', 'Rollout', 'bw', 'Kneeling Ab Wheel|Standing Ab Wheel', '_|Diagonal', 'ab wheel'),
    ('full_body', 'Clean and Jerk', 'bb kb db', '_|Hang', '_', ''),
    ('full_body', 'Clean and Press', 'bb kb db', '_|Hang', '_', ''),
    ('chest', 'Bench Press', 'bb sm', '_|Incline|Decline', '_|Close Grip|Wide Grip|Paused', 'bench'),
    ('chest', 'Bench Press', 'db kb', '_|Incline|Decline', '_|Neutral Grip|Single Arm|Alternating|Squeeze Press|Paused', 'bench'),
    ('chest', 'Floor Press', 'bb', '_|Glute Bridge', '_|Close Grip', ''),
    ('chest', 'Floor Press', 'db kb', '_|Glute Bridge|Single-Leg Bridge', '_|Neutral Grip|Single Arm|Alternating|Squeeze Press', ''),
    ('chest', 'Chest Press', 'cb rb', 'Standing|Split-Stance|Half-Kneeling|Tall-Kneeling|Seated', '_|Single Arm|Alternating|Low to High|High to Low', ''),
    ('chest', 'Chest Press', 'cb rb', 'Lying|Incline|Decline', '_|Single Arm|Alternating|Neutral Grip', 'bench'),
    ('chest', 'Chest Press', 'mc', '_|Incline|Decline', '_|Neutral Grip|Single Arm|Alternating', ''),
    ('chest', 'Chest Fly', 'db cb rb', 'Flat Bench|Incline|Decline', '_|Single Arm|Bent Arm', 'bench'),
    ('chest', 'Chest Fly', 'cb rb', 'Standing|Half-Kneeling|Split-Stance', '_|Single Arm|High to Low|Low to High', ''),
    ('chest', 'Crossover', 'cb rb', '_|Split-Stance|Half-Kneeling', '_|High to Low|Low to High', ''),
    ('chest', 'Push-Up', 'bw wt rb', '_|Incline|Decline', '_|Close Grip|Wide Grip|Staggered Hands|Single Leg|Paused', ''),
    ('chest', 'Push-Up', 'rg tr', '_|Feet-Elevated', '_|Archer|Single Leg|Knee Tuck', ''),
    ('chest', 'Push-Up', 'bw', '_|Incline|Kneeling', 'Diamond|Shoulder Tap|Hand Release|Explosive|T Rotation', ''),
    ('chest', 'Chest Dip', 'bw wt', 'Parallel Bar|Ring', '_|Straight Leg', ''),
    ('chest', 'Squeeze Press', 'pl mb', 'Standing|Seated|Lying|Tall-Kneeling', '_', ''),
    ('back', 'Row', 'bb ez sm', 'Bent-Over|Chest-Supported', '_|Underhand Grip|Wide Grip|Close Grip', ''),
    ('back', 'Row', 'db kb', 'Bent-Over|Chest-Supported|Split-Stance', '_|Single Arm|Alternating|Overhand Grip|Underhand Grip|Elbows Out', ''),
    ('back', 'Row', 'cb rb', 'Seated|Standing|Half-Kneeling|Tall-Kneeling|Split-Stance|Chest-Supported', '_|Single Arm|Alternating|Wide Grip|Underhand Grip|High Elbows|Neutral Grip', ''),
    ('back', 'Row', 'mc', 'Seated|Chest-Supported|High|Low', '_|Single Arm|Underhand Grip|Wide Grip|Neutral Grip', ''),
    ('back', 'Renegade Row', 'db kb', '_|Kneeling|Feet-Elevated', '_|Push-Up|Side Plank', ''),
    ('back', 'Row', 'tr rg', '_|Feet-Elevated|Single-Leg', '_|Wide Grip|Single Arm|Underhand Grip|Archer|High Elbows', ''),
    ('back', 'Inverted Row', 'bw wt', '_|Feet-Elevated|Bent-Knee', '_|Wide Grip|Underhand Grip|Close Grip', 'bar'),
    ('back', 'Lat Pulldown', 'cb rb', '_|Half-Kneeling|Tall-Kneeling|Split-Stance', '_|Single Arm|Wide Grip|Underhand Grip|Close Grip|Neutral Grip', ''),
    ('back', 'Straight-Arm Pulldown', 'cb rb', '_|Half-Kneeling|Tall-Kneeling|Split-Stance', '_|Single Arm|Wide Grip', ''),
    ('back', 'Pullover', 'db kb bb ez cb', '_|Decline', '_|Bent Arm', 'bench'),
    ('back', 'Pull-Up', 'bw wt', '_|Chest-to-Bar|L-Sit', '_|Wide Grip|Close Grip|Neutral Grip|Mixed Grip|Paused', 'pull-up bar'),
    ('back', 'Chin-Up', 'bw wt', '_|Chest-to-Bar|L-Sit', '_|Close Grip|Wide Grip', 'pull-up bar'),
    ('back', 'Pull-Up', 'rg', '_|L-Sit|Tuck', '_|Archer|False Grip|Paused', ''),
    ('back', 'Shrug', 'db kb', 'Standing|Seated|Incline Bench|Prone', '_|Single Arm|Alternating', ''),
    ('back', 'Shrug', 'bb sm cb', '_|Bent-Over', '_|Wide Grip', ''),
    ('back', 'T-Bar Row', 'lm mc', '_|Chest-Supported', '_|Wide Grip|Close Grip|Neutral Grip', ''),
    ('back', 'Single-Arm Row', 'lm', '_|Meadows|Split-Stance', '_', ''),
    ('shoulders', 'Shoulder Press', 'db kb', '_|Seated|Half-Kneeling|Tall-Kneeling|Split-Stance', '_|Single Arm|Alternating|Neutral Grip', ''),
    ('shoulders', 'Shoulder Press', 'cb rb', 'Standing|Seated|Split-Stance|Half-Kneeling', '_|Single Arm|Alternating|Neutral Grip', ''),
    ('shoulders', 'Overhead Press', 'bb sm', '_|Seated|Split-Stance', '_|Close Grip|Wide Grip', ''),
    ('shoulders', 'Arnold Press', 'db kb', '_|Seated|Half-Kneeling|Tall-Kneeling', '_|Single Arm|Alternating', ''),
    ('shoulders', 'Press', 'lm', '_|Split-Stance|Half-Kneeling|Tall-Kneeling', 'Single Arm|Two Hands|Rotational|Arc', ''),
    ('shoulders', 'Lateral Raise', 'db cb rb', '_|Seated|Tall-Kneeling|Split-Stance', '_|Single Arm|Alternating|Bent Arm|Scaption', ''),
    ('shoulders', 'Lateral Raise', 'db cb', 'Leaning|Incline Bench', '_|Bent Arm', ''),
    ('shoulders', 'Front Raise', 'db cb rb', '_|Seated|Tall-Kneeling|Split-Stance', '_|Single Arm|Alternating|Neutral Grip|Underhand Grip', ''),
    ('shoulders', 'Front Raise', 'bb ez pl mb', '_|Seated', '_', ''),
    ('shoulders', 'Reverse Fly', 'db cb rb', 'Bent-Over|Seated|Chest-Supported', '_|Single Arm|Neutral Grip', ''),
    ('shoulders', 'Upright Row', 'bb ez cb rb', '_|Seated', '_|Wide Grip|Close Grip', ''),
    ('shoulders', 'Face Pull', 'cb rb', '_|Seated|Tall-Kneeling|Split-Stance|Half-Kneeling', '_|Single Arm|External Rotation|Overhead Reach', ''),
    ('shoulders', 'External Rotation', 'cb rb', 'Standing|Seated|Tall-Kneeling', '_|Arm Abducted|Supported Elbow', ''),
    ('shoulders', 'Internal Rotation', 'cb rb', 'Standing|Seated|Tall-Kneeling', '_|Arm Abducted|Supported Elbow', ''),
    ('shoulders', 'Raise', 'db rb tr', 'Y|T|W|I', '_|Single Arm', ''),
    ('shoulders', 'Pike Push-Up', 'bw', '_|Feet-Elevated|Deficit', '_|Shoulder Tap', ''),
    ('biceps', 'Curl', 'db kb', '_|Seated|Incline|Preacher|Spider|Tall-Kneeling', '_|Alternating|Single Arm|Hammer Grip|Reverse Grip', ''),
    ('biceps', 'Curl', 'bb ez', '_|Preacher|Spider|Drag', '_|Wide Grip|Close Grip|Reverse Grip', ''),
    ('biceps', 'Curl', 'cb rb', '_|Seated|Tall-Kneeling|Split-Stance|Preacher|High', '_|Alternating|Single Arm|Hammer Grip|Reverse Grip|Wide Grip', ''),
    ('biceps', 'Hammer Curl', 'db kb', 'Cross-Body', '_|Alternating|Single Arm', ''),
    ('biceps', 'Concentration Curl', 'db kb cb rb', 'Standing|Seated', '_|Hammer Grip', ''),
    ('biceps', 'Curl', 'rg tr', '_|Single-Leg', '_|Single Arm|Hammer Grip|Reverse Grip', ''),
    ('triceps', 'Overhead Triceps Extension', 'db kb cb rb', '_|Seated|Tall-Kneeling|Half-Kneeling|Split-Stance', '_|Single Arm', ''),
    ('triceps', 'Skull Crusher', 'bb ez db cb', '_|Incline|Decline|Floor', '_|Behind Head', ''),
    ('triceps', 'Triceps Kickback', 'db cb rb', '_|Chest-Supported|Split-Stance', '_|Single Arm|Alternating|Underhand Grip', ''),
    ('triceps', 'Triceps Pushdown', 'cb rb', '_|Tall-Kneeling|Split-Stance', '_|Single Arm|Underhand Grip|Wide Grip', ''),
    ('triceps', 'Triceps Extension', 'rg tr', '_|Feet-Elevated', '_|Single Arm', ''),
    ('triceps', 'Dip', 'bw wt', 'Bench|Parallel Bar|Ring', '_|Straight Leg', ''),
    ('forearms', 'Wrist Curl', 'db bb ez cb rb', 'Seated|Kneeling', '_|Reverse Grip', ''),
    ('forearms', 'Wrist Rotation', 'db rb', 'Standing|Seated', 'Pronation|Supination', ''),
    ('quadriceps', 'Squat', 'bb sm', 'Back|Front', '_|Narrow Stance|Wide Stance|Heels Elevated|Box|Paused', 'rack'),
    ('quadriceps', 'Squat', 'db kb', 'Goblet|Double Front Rack|Suitcase', '_|Narrow Stance|Wide Stance|Heels Elevated|Box|Paused', ''),
    ('quadriceps', 'Squat', 'sb', 'Bear Hug|Front Rack|Shoulder', '_|Narrow Stance|Wide Stance|Box|Paused', ''),
    ('quadriceps', 'Squat', 'lm cb bw rb', '_|Sumo', '_|Heels Elevated|Box|Paused', ''),
    ('quadriceps', 'Squat', 'bw db kb', 'Pistol|Skater|Shrimp', '_|To Box', ''),
    ('quadriceps', 'Split Squat', 'bw db kb bb sm sb lm', '_|Bulgarian|Front-Foot Elevated', '_|Short Stance|Long Stance', ''),
    ('quadriceps', 'Split Squat', 'db kb', 'Goblet|Single Front Rack|Suitcase', '_|Front-Foot Elevated|Bulgarian', ''),
    ('quadriceps', 'Lunge', 'bw db kb bb sb', 'Forward|Reverse|Lateral|Walking|Curtsy', '_|Knee Drive', ''),
    ('quadriceps', 'Lunge', 'db kb', 'Forward|Reverse|Walking|Lateral', 'Goblet|Single Front Rack|Double Front Rack|Suitcase|Overhead', ''),
    ('quadriceps', 'Lunge', 'lm cb rb', 'Forward|Reverse|Lateral', '_|Knee Drive', ''),
    ('quadriceps', 'Reverse Lunge', 'bw db kb bb sm sb', 'Deficit', '_', ''),
    ('quadriceps', 'Step-Up', 'bw db kb sb bb', '_|Lateral|Crossover', '_|Knee Drive|Slow Step-Down', 'step'),
    ('quadriceps', 'Step-Up', 'db kb', 'Goblet|Front Rack|Suitcase', '_|Lateral|Knee Drive', 'step'),
    ('quadriceps', 'Step-Down', 'bw db kb', 'Forward|Lateral|Reverse', '_|Heel Tap', 'step'),
    ('quadriceps', 'Leg Press', 'lp', 'Horizontal|45-Degree|Vertical', '_|Single Leg|Narrow Stance|Wide Stance|High Foot Placement|Low Foot Placement', ''),
    ('quadriceps', 'Hack Squat', 'mc sm', '_|Reverse', '_|Narrow Stance|Wide Stance', ''),
    ('quadriceps', 'Leg Extension', 'cb rb', 'Seated|Standing', '_|Single Leg', ''),
    ('hamstrings', 'Deadlift', 'bb', '_|Sumo|Snatch-Grip|Clean-Grip', '_|Deficit|Block Pull|Paused|Banded', ''),
    ('hamstrings', 'Deadlift', 'db kb sb tb', '_|Staggered-Stance', '_|Deficit|From Blocks|Paused', ''),
    ('hamstrings', 'Romanian Deadlift', 'bb db kb sm sb lm cb rb', '_|B-Stance|Single-Leg', '_', ''),
    ('hamstrings', 'Romanian Deadlift', 'db kb cb', 'Single-Leg|B-Stance', 'Ipsilateral Load|Contralateral Load|Supported', ''),
    ('hamstrings', 'Stiff-Leg Deadlift', 'db kb bb sm', '_|Wide-Stance', '_|Deficit', ''),
    ('hamstrings', 'Good Morning', 'bb rb sb', '_|Seated|Wide-Stance|Staggered-Stance', '_', ''),
    ('hamstrings', 'Leg Curl', 'cb rb', 'Standing|Lying|Seated', '_|Single Leg', ''),
    ('hamstrings', 'Leg Curl', 'mc', 'Lying|Seated|Kneeling', '_|Single Leg|Alternating', ''),
    ('hamstrings', 'Hamstring Curl', 'sl bl tr rg', '_|Single-Leg', '_|Hips Elevated|Eccentric', ''),
    ('hamstrings', 'Nordic Curl', 'bw wt', '_', '_|Eccentric', ''),
    ('hamstrings', 'Glute-Ham Raise', 'bw wt', '_', '_', 'glute ham developer'),
    ('glutes', 'Hip Thrust', 'bw bb sm db kb', '_|B-Stance|Single-Leg', '_|Feet Elevated|Banded Knees|Paused', 'bench'),
    ('glutes', 'Glute Bridge', 'bw bb db kb', '_|Single-Leg|B-Stance', '_|Feet Elevated|Banded Knees|Paused', ''),
    ('glutes', 'Glute Bridge', 'sl bl tr rg', '_|Single-Leg', '_|Hamstring Curl|Paused', ''),
    ('glutes', 'Hip Abduction', 'cb rb', 'Standing|Side-Lying|Seated|Quadruped', '_|Bent Knee', ''),
    ('full_body', 'Hip Adduction', 'cb rb', 'Standing|Side-Lying', '_', ''),
    ('glutes', 'Hip Extension', 'cb rb', 'Standing|Quadruped|Prone', '_|Bent Knee', ''),
    ('glutes', 'Kickback', 'cb rb', 'Standing|Kneeling', 'Diagonal|Bent Knee', ''),
    ('glutes', 'Pull-Through', 'cb rb', '_|Wide-Stance|Staggered-Stance', '_', ''),
    ('glutes', 'Back Extension', 'bw wt', '45-Degree|Horizontal', '_|Single Leg', 'back extension bench'),
    ('glutes', 'Swing', 'kb db', '_|Dead-Stop|Staggered-Stance', '_|Single Arm|Alternating', ''),
    ('calves', 'Calf Raise', 'bw db kb bb sm mc', 'Standing|Seated', '_|Single Leg', ''),
    ('calves', 'Calf Raise', 'db kb bw sm', 'Step|Bent-Knee', '_|Single Leg', 'step'),
    ('core', 'Crunch', 'bw wt', '_|Decline|Reverse|Bicycle|Oblique', '_', ''),
    ('core', 'Crunch', 'cb rb', 'Standing|Kneeling|Seated|Lying', '_|Oblique', ''),
    ('core', 'Sit-Up', 'bw wt', '_|Decline|Butterfly|Straight-Leg', '_|Twist|Overhead Reach', ''),
    ('core', 'Russian Twist', 'db kb mb pl', '_|Decline', '_|Feet Elevated', ''),
    ('core', 'Wood Chop', 'cb rb', 'Standing|Split-Stance|Tall-Kneeling|Half-Kneeling|Seated', 'High to Low|Low to High|Horizontal', ''),
    ('core', 'Pallof Press', 'cb rb', 'Standing|Half-Kneeling|Tall-Kneeling|Split-Stance|Seated', '_|Overhead Reach|Rotation', ''),
    ('core', 'Dead Bug', 'bw db kb rb bl', '_|Bent-Knee', '_|Alternating Leg Extension|Heel Tap', ''),
    ('core', 'Bird Dog', 'bw rb', '_|High Plank|Bear Plank', '_|Elbow to Knee', ''),
    ('core', 'Side Bend', 'db kb cb rb', 'Standing|Seated|Tall-Kneeling', '_', ''),
    ('core', 'Knee Raise', 'bw wt', 'Hanging|Captain’s Chair|Lying', '_|Alternating|Oblique', ''),
    ('core', 'Leg Raise', 'bw wt', 'Hanging|Captain’s Chair|Lying', '_|Alternating', ''),
    ('core', 'Plank', 'bw tr sl', 'Forearm|High|Side', 'Hip Dip|Knee Tuck|Leg Lift', ''),
    ('core', 'Rollout', 'bb bl tr rg', 'Kneeling|Standing', '_|Diagonal', ''),
    ('core', 'Get-Up', 'kb', 'Turkish|Half Turkish', '_|Bottoms Up', ''),
    ('full_body', 'Clean', 'bb', '_|Hang|High Hang|Block', '_|Power|Squat|Split', ''),
    ('full_body', 'Snatch', 'bb', '_|Hang|High Hang|Block', '_|Power|Squat|Muscle|Split', ''),
    ('full_body', 'Clean', 'db kb', '_|Hang', 'Single Arm|Double|Alternating|To Press|To Front Squat', ''),
    ('full_body', 'Snatch', 'db kb', '_|Hang', 'Single Arm|Double|Alternating', ''),
    ('full_body', 'Thruster', 'db kb', '_|Alternating|Single-Arm', '_|From Box', ''),
    ('full_body', 'Push Press', 'db kb', '_|Split-Stance', '_|Single Arm|Alternating', ''),
    ('full_body', 'Jerk', 'bb db kb', 'Push|Split', '_', ''),
    ('full_body', 'Squat to Press', 'mb sb pl lm', '_|Sumo|Split', '_|Rotational', ''),
    ('full_body', 'Slam', 'mb', 'Overhead|Rotational|Lateral', '_|Tall-Kneeling|Half-Kneeling|Split Stance', ''),
    ('full_body', 'Throw', 'mb', 'Overhead|Rotational|Scoop', 'Standing|Half-Kneeling|Tall-Kneeling|Split Stance', ''),
    ('full_body', 'Burpee', 'bw db', '_|Step-Back', '_|Push-Up', '')
), timed(category, movement, muscle, gear, exercise, variations) as (
  values
    ('strength', 'core', 'core', '', 'Plank', 'Forearm|High|Kneeling|Long Lever|Single Arm|Single Leg|Bear|Reverse|Star|Copenhagen'),
    ('strength', 'core', 'core', '', 'Side Plank', 'Bent Knee|Straight Arm|Feet Stacked|Staggered Feet|Top Leg Raised|Forearm'),
    ('strength', 'core', 'core', 'stability ball', 'Stability Ball Plank', 'Forearms on Ball|Feet on Ball|Single Leg'),
    ('strength', 'core', 'core', 'suspension trainer', 'Suspension Plank', 'High|Forearm|Side|Single Leg'),
    ('strength', 'bodyweight', 'core', 'pull-up bar', 'Bar Hang', 'Passive|Active|Single Arm|Bent Arm|L-Sit|Tuck'),
    ('strength', 'bodyweight', 'quadriceps', '', 'Wall Sit', 'Single Leg|Heels Raised|Wide Stance|Ball Squeeze'),
    ('strength', 'bodyweight', 'full_body', '', 'Bear Crawl', 'Forward|Backward|Lateral|Low|Cross-Body'),
    ('strength', 'bodyweight', 'full_body', '', 'Crab Walk', 'Forward|Backward|Lateral'),
    ('strength', 'strength', 'forearms', 'dumbbells', 'Dumbbell Carry', 'Farmer|Suitcase|Front Rack|Overhead|Mixed Grip'),
    ('strength', 'strength', 'forearms', 'kettlebells', 'Kettlebell Carry', 'Farmer|Suitcase|Front Rack|Overhead|Mixed Grip|Bottoms Up'),
    ('strength', 'strength', 'full_body', 'sandbag', 'Sandbag Carry', 'Bear Hug|Shoulder|Front Rack|Overhead'),
    ('walking', 'cardio', 'full_body', '', 'Walking', '_|Outdoor|Track|Trail|Hill|Stair|Indoor|Intervals|Power|Backward|Sideways'),
    ('walking', 'cardio', 'full_body', 'treadmill', 'Treadmill Walk', 'Flat|Incline|Intervals|Backward|Sideways'),
    ('walking', 'cardio', 'full_body', 'poles', 'Nordic Walking', '_|Uphill|Trail'),
    ('walking', 'cardio', 'full_body', 'backpack', 'Rucking', '_|Hill|Trail|Treadmill'),
    ('walking', 'cardio', 'full_body', '', 'Hiking', '_|Uphill|Trail|With Poles'),
    ('cardio', 'cardio', 'full_body', '', 'Jogging', '_|In Place|Intervals'),
    ('cardio', 'cardio', 'full_body', '', 'Dance', 'Aerobic|Hip Hop|Jazz|Salsa|Ballet|Line Dance'),
    ('cardio', 'cardio', 'full_body', 'step', 'Step Aerobics', '_|V-Step|Basic Step|Knee Lift|Grapevine'),
    ('cardio', 'aquatic', 'full_body', '', 'Open Water Swimming', '_|Freestyle|Breaststroke'),
    ('cardio', 'cardio', 'full_body', 'paddle', 'Paddling', 'Kayaking|Canoeing|Stand-Up Paddleboarding'),
    ('cardio', 'cardio', 'full_body', '', 'Running', 'Track|Trail|Hill|Stair|Intervals|Tempo|Fartlek|Long Run|Easy Pace|Progression|Shuttle'),
    ('cardio', 'cardio', 'full_body', '', 'Sprints', 'Track|Hill|Stair|Shuttle|Flying Start|Acceleration'),
    ('cardio', 'cardio', 'full_body', 'treadmill', 'Treadmill Run', 'Incline|Intervals|Tempo|Sprints|Easy Pace'),
    ('cardio', 'cardio', 'full_body', 'bike', 'Cycling', 'Road|Mountain Bike|Gravel|Hill Climb|Intervals|Time Trial'),
    ('cardio', 'cardio', 'full_body', 'bike', 'Stationary Bike', 'Seated|Standing Climb|Sprints|Intervals|Recumbent|Air Bike'),
    ('cardio', 'cardio', 'full_body', 'rowing machine', 'Rowing Machine', 'Intervals|Sprints|Steady Pace|Arms Only|Legs Only'),
    ('cardio', 'cardio', 'full_body', 'elliptical', 'Elliptical', 'Reverse|Intervals|Incline|Legs Only'),
    ('cardio', 'cardio', 'full_body', 'jump rope', 'Jump Rope', 'Single Unders|Double Unders|Boxer Step|Alternating Feet|High Knees|Crossovers|Side to Side|Single Leg|Backward'),
    ('cardio', 'cardio', 'full_body', 'battle ropes', 'Battle Ropes', 'Alternating Waves|Double Waves|Slams|Outside Circles|Inside Circles|Lateral Waves|Jumping Jacks|Kneeling Waves'),
    ('cardio', 'cardio', 'full_body', 'sled', 'Sled Push', '_|High Handles|Low Handles|Sprint'),
    ('cardio', 'cardio', 'full_body', 'sled', 'Sled Drag', 'Forward|Backward|Lateral|Hand Over Hand'),
    ('cardio', 'cardio', 'full_body', '', 'High Knees', '_|Running in Place|Marching|Lateral'),
    ('cardio', 'hiit', 'full_body', '', 'Mountain Climbers', 'Cross-Body|Wide Stance|Slow|Elevated Hands|Side to Side'),
    ('cardio', 'cardio', 'full_body', '', 'Shadow Boxing', '_|Footwork|Jabs|Hooks|Uppercuts|Combinations'),
    ('cardio', 'cardio', 'full_body', 'heavy bag', 'Heavy Bag', 'Boxing|Kickboxing|Knee Strikes|Punch Combinations'),
    ('cardio', 'cardio', 'full_body', 'skis,poles', 'Cross-Country Skiing', 'Classic|Skate|Double Pole'),
    ('cardio', 'cardio', 'full_body', '', 'Skating', 'Ice|Inline|Roller'),
    ('cardio', 'aquatic', 'full_body', 'pool', 'Lap Swimming', 'Freestyle|Backstroke|Breaststroke|Butterfly|Individual Medley|Kickboard|Pull Buoy|Fins'),
    ('cardio', 'aquatic', 'full_body', 'pool', 'Pool Walking', 'Forward|Backward|Sideways|High Knees|Deep Water'),
    ('cardio', 'aquatic', 'full_body', 'pool', 'Water Running', 'Shallow Water|Deep Water|Intervals'),
    ('cardio', 'aquatic', 'full_body', 'pool', 'Water Aerobics', 'Jumping Jacks|Cross-Country Ski|Flutter Kicks|Bicycle Kicks|Arm Sweeps'),
    ('mobility', 'stretching', 'chest', '', 'Chest Stretch', 'Doorway|Corner|Standing|Prone|Single Arm'),
    ('mobility', 'stretching', 'shoulders', '', 'Shoulder Stretch', 'Cross-Body|Doorway|Overhead|Sleeper|Behind Back'),
    ('mobility', 'stretching', 'triceps', '', 'Triceps Stretch', 'Overhead|Kneeling|Wall'),
    ('mobility', 'stretching', 'forearms', '', 'Wrist Stretch', 'Flexion|Extension|Kneeling|Prayer'),
    ('mobility', 'stretching', 'quadriceps', '', 'Quad Stretch', 'Standing|Prone|Side-Lying|Half-Kneeling|Couch'),
    ('mobility', 'stretching', 'hamstrings', '', 'Hamstring Stretch', 'Standing|Supine|Half-Kneeling|Doorway|Single-Leg Seated'),
    ('mobility', 'stretching', 'glutes', '', 'Glute Stretch', 'Seated|Supine|Standing|Pigeon|90-90'),
    ('mobility', 'stretching', 'calves', '', 'Calf Stretch', 'Bent Knee|Straight Knee|Wall|Step|Seated'),
    ('mobility', 'stretching', 'full_body', '', 'Hip Flexor Stretch', 'Standing|Half-Kneeling|Supine|Overhead Reach|Side Bend'),
    ('mobility', 'stretching', 'back', '', 'Lat Stretch', 'Kneeling|Standing|Hanging|Side-Lying|Child’s Pose'),
    ('mobility', 'mobility', 'full_body', '', 'Yoga', 'Sun Salutation|Mountain Pose|Tree Pose|Warrior I|Warrior II|Warrior III|Triangle Pose|Chair Pose|Crow Pose|Cobra Pose|Upward Dog|Downward Dog|Sphinx Pose|Bridge Pose|Happy Baby|Child’s Pose|Extended Side Angle|Half Moon|Low Lunge|Seated Twist|Forward Fold'),
    ('recovery', 'recovery', 'full_body', 'foam roller', 'Foam Rolling', 'Upper Back|Lats|Glutes|Quads|Hamstrings|Adductors|Calves'),
    ('recovery', 'recovery', 'full_body', 'massage ball', 'Massage Ball Release', 'Feet|Calves|Glutes|Upper Back|Chest'),
    ('recovery', 'recovery', 'core', '', 'Breathing', 'Box|Crocodile|90-90|Seated|Paced')
), expanded as (
  select concat_ws(' ', i.label, nullif(setup, '_'), s.exercise)
      || coalesce(' (' || nullif(variant, '_') || ')', '') as name,
    'strength' as category,
    case when s.muscle = 'core' then 'core'
         when i.code = 'rb' then 'bands'
         when i.metric = 'reps' then 'bodyweight' else 'strength' end as movement,
    s.muscle, concat_ws(',', nullif(i.equipment, ''), nullif(s.support, ''),
      case
        when setup = 'Ring' then 'gymnastic rings'
        when setup = 'Parallel Bar' then 'parallel bars'
        when setup = 'Hanging' then 'pull-up bar'
        when setup = 'Band-Assisted' or variant in ('Banded Knees', 'Banded') then 'resistance band'
        when setup = 'Box' or variant in ('From Box', 'To Box', 'Box') then 'box'
        when setup = 'Bulgarian' or variant = 'Bulgarian' then 'bench'
        when setup = 'Captain’s Chair' then 'captains chair'
        when setup in ('Bench', 'Chest-Supported', 'Incline Bench', 'Spider', 'Preacher') then 'bench'
      end) as gear, i.metric
  from strength s
  cross join lateral string_to_table(s.kit, ' ') as kit(code)
  join implements i on i.code = kit.code
  cross join lateral string_to_table(s.setups, '|') as setups(setup)
  cross join lateral string_to_table(s.variations, '|') as variations(variant)
  union all
  select t.exercise || coalesce(' (' || nullif(variant, '_') || ')', ''),
    t.category, t.movement, t.muscle, t.gear, 'duration'
  from timed t
  cross join lateral string_to_table(t.variations, '|') as variations(variant)
), movements as (
  select * from library
  union all
  select * from expanded x
  where not exists (select 1 from library l where l.name = x.name)
    -- Keep familiar names from the base list when a variant is a synonym.
    and x.name not in (
      'Dumbbell Incline Bench Press', 'Machine Chest Press', 'Barbell Bent-Over Row',
      'Cable Seated Row', 'Cable Lat Pulldown', 'Dumbbell Curl (Hammer Grip)',
      'Cable Triceps Pushdown', 'Dumbbell Overhead Triceps Extension', 'Machine Seated Leg Curl',
      'Lateral Lunge', 'Standing Calf Raise', 'Squat', 'Cable Standing Chest Fly', 'Resistance Band Standing Row',
      'Dumbbell Bent-Over Reverse Fly'
    )
), preferred as (
  -- Shared exercises need one home. Prefer an existing working catalog.
  select m.id
  from public.fitness_methodologies m
  left join public.exercise_catalog e on e.methodology_id = m.id and e.status = 'published'
  where m.status in ('draft', 'published')
  group by m.id, m.status
  order by count(e.id) desc, (m.status = 'published') desc, m.id
  limit 1
), first_catalog as (
  -- A fresh installation still needs a parent for the foreign key.
  -- Leave all training guidance blank for staff to author.
  insert into public.fitness_methodologies(methodology_key, name, status)
  select 'rva-exercise-library', 'Exercise library', 'draft'
  where not exists (select 1 from preferred)
  returning id
), target as (
  select id from preferred
  union all
  select id from first_catalog
)
insert into public.exercise_catalog
  (methodology_id, name, category, movement_type, primary_muscle_group, equipment, tags, status, published_at)
select m.id, l.name, l.category, l.movement, l.muscle, to_jsonb(string_to_array(l.gear, ',')),
       jsonb_build_array('rva:library', 'log:' || l.metric), 'published', now()
from target m cross join movements l
where not exists (
  select 1 from public.exercise_catalog e
  where e.methodology_id = m.id and lower(btrim(e.name)) = lower(l.name)
)
on conflict (methodology_id, name) do nothing;
