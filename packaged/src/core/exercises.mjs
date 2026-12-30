// Exercise library data. Plain data only; sessions.mjs does the programming.
//
// Strength pools are ordered easiest -> hardest within each movement
// pattern. sessions.mjs picks from the window that matches the buyer's
// level (zero: first two, base: middle, experienced: last two), so level
// changes the actual exercise, not just the numbers. Every entry carries
// its own low-impact swap. No maximal loads anywhere: effort is capped by
// RPE in sessions.mjs and there is no 1RM testing in this product.
//
// Entry shape: [name, cues, lowImpactName, lowImpactCues]

export const STRENGTH_POOLS = {
  none: {
    squat: [
      ["Chair sit-to-stand", "Feet under knees, stand tall, sit back down with control. Use your hands if you need them.", "Supported chair sit-to-stand", "Hold a counter or chair back, go only as low as feels comfortable."],
      ["Box squat to a chair", "Hips back to lightly touch the chair, knees track over toes, stand and squeeze your glutes.", "Chair sit-to-stand", "Full sit each rep, slow and controlled, hands allowed."],
      ["Bodyweight squat", "Chest proud, whole foot on the floor, stand up by pushing the floor away.", "Box squat to a chair", "The chair sets a friendly depth and is there if you need it."],
      ["Tempo squat (3 seconds down)", "Count three on the way down, pause, stand at normal speed. Slow is the load here.", "Bodyweight squat to a chair", "Normal speed, chair behind you, comfortable depth only."],
      ["Paused squat with calf raise", "Squat, pause two seconds at the bottom, stand and rise onto your toes.", "Tempo box squat", "Slow to the chair and back, no pause at the bottom."],
    ],
    hinge: [
      ["Standing hip hinge drill", "Soft knees, push your hips back to a wall, flat back, stand tall. This is a skill, not a strain.", "Supported hip hinge", "Hands on a counter, small hinge, only as far as feels easy."],
      ["Glute bridge", "Feet flat, ribs down, lift hips until knees, hips and shoulders line up.", "Small-range glute bridge", "Lift halfway, pause, lower slowly."],
      ["Single-leg glute bridge", "One foot down, other knee hugged in. Keep hips level as you lift.", "Two-leg glute bridge", "Both feet down, slow reps, pause at the top."],
      ["Sliding leg curl (socks or towel)", "Bridge up, slide heels away slowly, drag them back. Stop the set if your back arches.", "Glute bridge march", "Hold the bridge and lift one foot at a time, hips still."],
      ["Nordic hinge negative (assisted)", "Kneeling, feet anchored under a sofa, lower a few degrees with a straight line from knees to head, hands ready. Small range only.", "Sliding leg curl, short range", "Slide out halfway only, hands on the floor for help."],
    ],
    push: [
      ["Wall push-up", "Body in one line, elbows about 45 degrees, press the wall away.", "Wall push-up, feet closer", "Step in until it feels easy, slow reps."],
      ["Countertop push-up", "Hands on a sturdy counter, one straight line from head to heels.", "Wall push-up", "Higher hands, lighter load, same straight line."],
      ["Kneeling push-up", "Knees down, hips forward so you are straight from knees to head, chest to a fist's height from the floor.", "Countertop push-up", "Raise your hands until the last reps are clean."],
      ["Full push-up", "Squeeze glutes and quads, lower as one piece, press the floor away.", "Kneeling push-up", "Knees down, perfect line, no sagging hips."],
      ["Feet-elevated or deficit push-up", "Feet on a low step, or hands on books for extra range. Only while every rep stays clean.", "Full push-up", "Flat floor, stop the set two reps before form goes."],
    ],
    pull: [
      ["Doorframe row", "Hold both sides of a doorframe, lean back with a straight body, pull your chest to your hands.", "Doorframe row, feet closer", "Stand more upright so it is lighter."],
      ["Towel row around a post or handle", "Towel around something that will not move, lean back, squeeze shoulder blades together.", "Doorframe row", "Shorter lean, slow squeeze at the top."],
      ["Table row, knees bent", "Under a sturdy table that cannot tip, knees bent, pull chest to the edge. Test the table first.", "Towel row", "Standing row, you choose the lean."],
      ["Table row, legs straight", "Straight line from heels to head, pull and pause a second at the top.", "Table row, knees bent", "Bent knees make it noticeably lighter."],
      ["Feet-elevated table row", "Feet on a low step, strict reps, pause at the top. Only with a table you fully trust.", "Table row, legs straight", "Feet on the floor, slow and strict."],
    ],
    single: [
      ["Supported split stance hold", "One foot forward, hand on a wall, sink a little and hold. Tall posture.", "Supported march in place", "Hold a counter, lift knees gently one at a time."],
      ["Supported split squat", "Hand on a chair, straight down and up, front leg does the work.", "Supported split stance hold", "Hold the comfortable position instead of moving."],
      ["Split squat", "Long stance, torso tall, push through the whole front foot.", "Supported split squat", "Hand on a chair for balance and a little help."],
      ["Reverse lunge", "Step back, knee floats above the floor, drive up through the front leg.", "Split squat", "Feet stay put, no stepping, same legs."],
      ["Bulgarian split squat (chair)", "Rear foot on a chair, controlled depth, torso slightly forward. Humbling at bodyweight.", "Reverse lunge", "Both feet on the floor, comfortable depth."],
    ],
    core: [
      ["Dead bug, arms only", "Low back gently heavy on the floor, reach one arm overhead at a time, exhale as you reach.", "Heel taps lying down", "Knees up, tap one heel down at a time, back stays quiet."],
      ["Dead bug", "Opposite arm and leg reach away, ribs down, move like you are in honey.", "Dead bug, arms only", "Legs stay up, arms do the moving."],
      ["Side plank from knees", "Elbow under shoulder, straight line from knees to head, breathe normally.", "Standing side bend hold", "Hand on a wall, lean gently, hold and breathe."],
      ["Side plank", "Stack or stagger feet, hips high, top hand on hip.", "Side plank from knees", "Knees down, same straight line."],
      ["Hollow hold or long-lever plank", "Ribs down, glutes squeezed, stop the hold when your back starts to arch.", "Dead bug", "Slow opposite arm and leg, back heavy on the floor."],
    ],
    glute: [
      ["Standing hip abduction with support", "Hand on a wall, leg out to the side without leaning, toes forward.", "Clamshell lying down", "On your side, feet together, open the top knee slowly."],
      ["Clamshell with pause", "Hips stacked, open, pause two seconds, close slowly.", "Clamshell, small range", "Open halfway, no rolling backwards."],
      ["Frog pump", "Soles of feet together, lift hips, squeeze hard at the top.", "Glute bridge", "Feet flat, comfortable lift."],
      ["Single-leg hip thrust (sofa)", "Shoulders on a sofa, one foot down, chin tucked, lock out with glutes not back.", "Two-leg hip thrust", "Both feet down, pause at the top."],
      ["Deficit reverse lunge to knee drive", "Front foot on a low step, lunge back, drive up to a knee lift with control.", "Single-leg glute bridge", "On the floor, hips level, slow."],
    ],
    carry: [
      ["Tall march in place", "Stand tall, march gently, arms swing. Posture practice disguised as exercise.", "Supported march", "Fingertips on a counter, smaller steps."],
      ["Backpack carry (light household load)", "A backpack with a book or two, walk tall around your space, shoulders down.", "Tall march in place", "No load, tall posture, easy breathing."],
      ["Suitcase carry (water bottles or a bag)", "Load in one hand, do not lean away from it, switch sides halfway.", "Backpack carry, very light", "Load on both shoulders instead of one hand."],
      ["Overhead carry (light household item)", "Light item overhead, ribs down, slow steps. Light means light.", "Suitcase carry", "Load by your side, tall and even."],
      ["Mixed carry (one side loaded, march)", "Bag in one hand, slow high march, pelvis level. Grip and posture together.", "Suitcase carry", "Normal walking, no march."],
    ],
    calf: [
      ["Supported calf raise", "Hands on a wall, rise onto toes, lower slowly.", "Seated calf raise", "Sitting, press through the balls of your feet."],
      ["Calf raise with pause", "Pause two seconds at the top, full stretch at the bottom.", "Supported calf raise", "Wall for balance, comfortable range."],
      ["Single-leg supported calf raise", "One foot, fingertips on a wall, slow up and slower down.", "Two-leg calf raise with pause", "Both feet, pause at the top."],
      ["Deficit calf raise (step)", "Heels drop below a step, full range, hold something sturdy.", "Floor calf raise", "Flat floor, slow reps."],
      ["Single-leg deficit calf raise", "One foot on a step, full range, no bouncing.", "Two-leg deficit calf raise", "Both feet, same range."],
    ],
    mobility: [
      ["Cat-cow and breathing", "On hands and knees, move with your breath, no forcing end range.", "Seated spinal waves", "In a chair, gentle rounding and lengthening."],
      ["90/90 hip switches with support", "Hands behind you, knees fall side to side like windscreen wipers.", "Lying knee drops", "On your back, knees bent, drop gently side to side."],
      ["World's greatest stretch, supported", "Lunge with hand on a chair, rotate and reach, breathe.", "Half-kneeling hip flexor stretch", "Knee on a cushion, gentle tuck, breathe."],
      ["Deep squat hold with support", "Hold a doorframe, sit into the deepest comfortable squat, breathe.", "Chair squat hold", "Hover just above a chair, hands supported."],
      ["Cossack squat, supported", "Wide stance, sit toward one leg holding a counter, other leg straight.", "Lateral lunge, small range", "Step wide, sit back a little, return."],
    ],
  },

  home: {
    squat: [
      ["Goblet box squat (light dumbbell)", "One light dumbbell at your chest, sit to a chair, stand tall.", "Chair sit-to-stand", "No load, hands allowed, controlled."],
      ["Goblet squat to a chair", "Elbows inside knees, chest proud, touch and stand.", "Goblet box squat, lighter", "Lightest dumbbell or none, full sit each rep."],
      ["Goblet squat", "Whole foot down, knees out over toes, push the floor away.", "Goblet squat to a chair", "The chair sets depth and catches you."],
      ["Dumbbell front squat", "Dumbbells at shoulders, elbows up, brace before each rep.", "Goblet squat", "One dumbbell at your chest, friendlier shoulders."],
      ["Tempo dumbbell front squat", "Three seconds down, pause, stand. The tempo is the progression, not more load.", "Goblet squat, normal speed", "Comfortable depth, clean reps."],
    ],
    hinge: [
      ["Dumbbell Romanian deadlift drill (light)", "Light dumbbells slide down your thighs, hips back, stop where your back stays flat.", "Glute bridge", "On the floor, no spinal load, same hips."],
      ["Dumbbell Romanian deadlift", "Soft knees, long spine, stand by snapping hips through gently.", "Hip hinge drill to a wall", "No load, practise the pattern."],
      ["Dumbbell deadlift (from blocks or books)", "Dumbbells beside your feet on a low raise, flat back, push the floor away.", "Romanian deadlift, lighter", "Start from standing, shorter range."],
      ["Single-leg Romanian deadlift, supported", "One hand on a chair, dumbbell in the other, hips square to the floor.", "Two-leg Romanian deadlift", "Both feet down, slow and flat-backed."],
      ["Deficit dumbbell Romanian deadlift", "Standing on a low stable raise for extra range, only while your back stays flat.", "Romanian deadlift from the floor", "Normal range, pause at the stretch."],
    ],
    push: [
      ["Floor press (light dumbbells)", "Lying on the floor, upper arms rest lightly each rep, press up and together.", "Wall push-up", "Standing, easy angle, slow."],
      ["Dumbbell floor press", "Wrists straight, elbows about 45 degrees, controlled touch each rep.", "Floor press, lighter", "Lightest dumbbells, pause on the floor."],
      ["Push-up plus floor press superset", "Clean push-ups, then floor press. Stop each part two reps before form goes.", "Dumbbell floor press", "Just the press, no superset."],
      ["Half-kneeling dumbbell press", "One knee down, glute squeezed, press without leaning back.", "Seated dumbbell press", "Back supported, light load."],
      ["Standing dumbbell overhead press", "Brace like someone might poke you, press to lockout, ribs down.", "Half-kneeling press, lighter", "One knee down for honesty and stability."],
    ],
    pull: [
      ["Supported one-arm row (light)", "Free hand on a chair, pull the dumbbell to your hip, no twisting.", "Doorframe row", "Bodyweight, you choose the lean."],
      ["One-arm dumbbell row", "Flat back, shoulder blade moves first, slow lower.", "Supported row, lighter", "Light load, pause at the top."],
      ["Chest-supported row (incline of cushions or bench)", "Chest down, row both dumbbells, squeeze shoulder blades.", "One-arm row with support", "One side at a time, hand on a chair."],
      ["Bent-over dumbbell row", "Hinge and hold it, row to hips, back stays like a table.", "Chest-supported row", "Chest supported so your back can relax."],
      ["Renegade row (light, knees down if needed)", "Plank on dumbbells, row one at a time without hips swaying. Light is correct.", "Chest-supported row", "Supported rowing, no plank."],
    ],
    single: [
      ["Supported split squat (bodyweight)", "Hand on a chair, straight down and up, tall torso.", "Supported split stance hold", "Hold the comfortable position."],
      ["Goblet split squat", "One dumbbell at your chest, front leg does the work.", "Supported split squat", "Hand on a chair, no load."],
      ["Dumbbell reverse lunge", "Dumbbells by your sides, step back, drive up through the front foot.", "Goblet split squat", "Feet stay put, one light dumbbell."],
      ["Dumbbell Bulgarian split squat", "Rear foot on a chair, controlled depth, torso slightly forward.", "Reverse lunge, lighter", "Both feet on the floor."],
      ["Dumbbell step-up (sturdy chair or step)", "Whole foot on the step, stand up without pushing off the back leg, slow down.", "Goblet split squat", "On the floor, no step."],
    ],
    core: [
      ["Dead bug", "Opposite arm and leg, ribs down, exhale as you reach.", "Heel taps lying down", "Tap one heel at a time, back quiet."],
      ["Suitcase hold", "One dumbbell by your side, stand tall and even, breathe. Switch sides.", "Tall march in place", "No load, posture practice."],
      ["Pallof-style press (band or light dumbbell hold)", "Hold a light load at your chest, press it away without rotating. If you have a band, anchor it at chest height.", "Dead bug", "On the floor, slow and controlled."],
      ["Side plank with light dumbbell on hip", "Straight line, hips high, light load only if the plain version is easy.", "Side plank from knees", "Knees down, no load."],
      ["Turkish get-up, partial (light)", "Light dumbbell, first half of the get-up only, eyes on the load. Skill practice, never rushed.", "Dead bug with light dumbbell", "Hold one light dumbbell over your chest, legs move slowly."],
    ],
    glute: [
      ["Glute bridge (bodyweight)", "Ribs down, squeeze at the top, slow lower.", "Small-range glute bridge", "Halfway up, pause, down."],
      ["Dumbbell glute bridge", "Dumbbell across hips with a towel for padding, chin tucked.", "Bodyweight glute bridge", "No load, pause at the top."],
      ["Dumbbell hip thrust (sofa)", "Shoulders on a sofa, lock out with glutes, ribs down.", "Dumbbell glute bridge", "Shoulders on the floor, shorter range."],
      ["Single-leg dumbbell hip thrust", "One foot down, hips level, light load or none.", "Two-leg hip thrust", "Both feet down."],
      ["Dumbbell frog pump plus abduction", "Soles together, thrust, then side-lying abductions. Glutes from two angles.", "Glute bridge", "Plain bridge, slow reps."],
    ],
    carry: [
      ["Farmer carry (light dumbbells)", "Dumbbell in each hand, walk tall, shoulders away from ears.", "Tall march in place", "No load, tall posture."],
      ["Suitcase carry", "One dumbbell, do not lean, switch halfway.", "Farmer carry, lighter", "Both hands, even load."],
      ["Front-rack carry", "Dumbbells at shoulders, ribs down, slow steps and breathing.", "Farmer carry", "Loads by your sides."],
      ["Overhead carry (one light dumbbell)", "Light load overhead, biceps by ear, slow steps.", "Front-rack carry, lighter", "Loads at shoulders instead of overhead."],
      ["Mixed carry (one rack, one suitcase)", "Different job each side, stay tall and even, switch halfway.", "Farmer carry", "Simple and even."],
    ],
    calf: [
      ["Supported calf raise", "Hands on a wall, slow up and down.", "Seated calf raise", "Sitting, press through the balls of your feet."],
      ["Dumbbell calf raise", "Dumbbell in one hand, other hand on a wall, pause at the top.", "Supported calf raise", "No load, full range."],
      ["Single-leg dumbbell calf raise", "One foot, light dumbbell, fingertips on a wall.", "Two-leg dumbbell calf raise", "Both feet, pause at the top."],
      ["Deficit dumbbell calf raise (step)", "Heels below a step, full range, no bouncing.", "Floor calf raise with dumbbell", "Flat floor."],
      ["Single-leg deficit calf raise with dumbbell", "One foot on a step, light load, strict tempo.", "Two-leg deficit calf raise", "Both feet, same range."],
    ],
    mobility: [
      ["Cat-cow and breathing", "Move with your breath, comfortable range only.", "Seated spinal waves", "In a chair, gentle."],
      ["90/90 hip switches", "Knees fall side to side, chest tall as you can.", "Lying knee drops", "On your back, gentle drops."],
      ["Goblet squat pry (light)", "Hold a light dumbbell, sit into a comfortable squat, elbows nudge knees out, breathe.", "Supported squat hold", "Hold a doorframe instead of a load."],
      ["World's greatest stretch", "Lunge, elbow toward instep, rotate and reach. Breathe in each position.", "Half-kneeling hip flexor stretch", "Cushion under knee, gentle."],
      ["Cossack squat with light goblet load", "Wide stance, sit to one side, light counterbalance at your chest.", "Lateral lunge, small range", "Step wide, sit back a little."],
    ],
  },

  gym: {
    squat: [
      ["Leg press (comfortable range)", "Feet high enough that heels stay down, knees track over toes, do not lock out hard.", "Sit-to-stand from a bench", "Bodyweight, hands allowed."],
      ["Goblet squat to a box", "Box sets a friendly depth, chest proud, stand tall.", "Leg press, light", "Supported and adjustable."],
      ["Goblet or safety-bar squat", "Brace each rep, whole foot down, controlled depth you own.", "Goblet squat to a box", "Box behind you, lighter."],
      ["Barbell back squat (submaximal, safety arms set)", "Rack safeties set before you start, brace, reps you could do two more of. Never a max.", "Safety-bar or goblet squat", "Friendlier bar or dumbbell, same pattern."],
      ["Paused barbell squat (submaximal)", "Two-second pause at the bottom, lighter than you think, safeties set.", "Tempo goblet squat", "Slow dumbbell squat, no bar."],
    ],
    hinge: [
      ["Cable pull-through (light)", "Hips back and through, flat back, the cable teaches the hinge.", "Glute bridge", "On the floor, no spinal load."],
      ["Dumbbell Romanian deadlift", "Dumbbells close to legs, hips back, flat back.", "Cable pull-through, light", "Lighter and guided."],
      ["Trap-bar deadlift (submaximal)", "Handles at your sides, brace, push the floor away, reps in reserve always.", "Romanian deadlift, lighter", "Shorter range from standing."],
      ["Barbell Romanian deadlift", "Bar close, long spine, stop where your back stays flat.", "Trap-bar deadlift, light", "Neutral grip, friendlier back angle."],
      ["Conventional deadlift (submaximal technique work)", "Singles or small sets well below your limit, perfect setup every rep. This plan never tests a max.", "Trap-bar deadlift", "Same hinge, friendlier position."],
    ],
    push: [
      ["Machine chest press", "Seat set so handles are at mid-chest, shoulder blades into the pad.", "Wall push-up", "Standing, easy angle."],
      ["Dumbbell bench press", "Feet planted, wrists straight, controlled touch at chest height.", "Machine chest press", "Guided path, adjustable load."],
      ["Incline dumbbell press", "Low incline, elbows about 45 degrees, slow lower.", "Flat dumbbell press, lighter", "Flat bench, familiar angle."],
      ["Barbell bench press (submaximal, safeties or spotter)", "Safeties set or a spotter, always. Reps in reserve, no grinding.", "Dumbbell bench press", "Dumbbells you can set down safely."],
      ["Close-grip bench or weighted push-up (submaximal)", "Strict reps, stop two before form goes.", "Dumbbell floor press", "Floor limits range kindly."],
    ],
    pull: [
      ["Seated cable row", "Chest tall, pull to belly button, shoulder blades together.", "Chest-supported row, light", "Chest pad does the stabilising."],
      ["Lat pulldown", "Pull the bar to your upper chest, ribs down, no swinging.", "Seated cable row", "Horizontal pull, supported seat."],
      ["Chest-supported row", "Chest on pad, row and squeeze, slow return.", "Seated cable row, lighter", "Cable, easy to adjust."],
      ["Assisted pull-up or strict pull-up", "Full hang to chin over, assistance set so reps stay clean.", "Lat pulldown", "Same muscles, load you choose exactly."],
      ["Strict pull-up plus slow negative", "Clean reps, last rep lowers over five seconds. No kipping.", "Assisted pull-up", "Assistance keeps it strict."],
    ],
    single: [
      ["Supported split squat", "Hand on a rack, straight down and up.", "Supported split stance hold", "Hold the comfortable position."],
      ["Dumbbell split squat", "Dumbbells by sides, front leg works, torso tall.", "Supported split squat", "Hand support, no load."],
      ["Walking lunge (dumbbells, controlled)", "Long steps, knee floats, no rushing the turnaround.", "Split squat in place", "Feet stay put."],
      ["Bulgarian split squat", "Rear foot on a bench, controlled depth, slight forward torso.", "Reverse lunge", "Both feet on the floor."],
      ["Barbell or heavy dumbbell Bulgarian split squat (submaximal)", "Load you fully control, safeties or dumbbells you can drop.", "Dumbbell Bulgarian, lighter", "Lighter dumbbells, same shape."],
    ],
    core: [
      ["Dead bug", "Ribs down, opposite arm and leg, exhale as you reach.", "Heel taps", "One heel at a time."],
      ["Cable Pallof press", "Cable at chest height, press away without rotating.", "Dead bug", "Floor-based and gentle."],
      ["Hanging knee raise or captain's chair", "Curl pelvis up, no swinging, slow lower.", "Lying leg raise, bent knees", "On the floor, back heavy."],
      ["Cable woodchop (controlled)", "Rotate through hips and trunk together, light load, slow.", "Pallof press", "Resist rotation instead of making it."],
      ["Ab wheel rollout (knees, short range)", "Ribs down, roll only as far as your back stays flat.", "Dead bug with light dumbbell", "Floor, controlled, no wheel."],
    ],
    glute: [
      ["Glute bridge", "Ribs down, squeeze at the top.", "Small-range bridge", "Halfway, pause, down."],
      ["Dumbbell hip thrust", "Shoulders on a bench, chin tucked, lock out with glutes.", "Glute bridge", "Floor version, shorter range."],
      ["Barbell hip thrust (submaximal)", "Pad on the bar, ribs down, pause at the top.", "Dumbbell hip thrust", "Easier setup, lighter."],
      ["Cable kickback plus abduction", "Light cable, pelvis still, glute does the moving.", "Clamshell", "On the floor, no cable."],
      ["Single-leg hip thrust plus cable abduction", "One leg thrusts, then abductions. Both strict.", "Two-leg hip thrust", "Both feet down."],
    ],
    carry: [
      ["Farmer carry (dumbbells)", "Walk tall, shoulders down, grip firm.", "Tall march", "No load."],
      ["Suitcase carry", "One dumbbell, do not lean, switch sides.", "Farmer carry, lighter", "Even load."],
      ["Trap-bar farmer carry", "Heavier but still tall and breathing, short trips.", "Dumbbell farmer carry", "Lighter and simpler."],
      ["Front-rack kettlebell carry", "Bells at shoulders, ribs down, slow breathing.", "Farmer carry", "Loads by sides."],
      ["Mixed carry medley", "One rack, one suitcase, switch halfway. Posture under load.", "Farmer carry", "Simple and even."],
    ],
    calf: [
      ["Standing calf raise (machine or supported)", "Full range, pause at the top.", "Seated calf raise", "Seated and supported."],
      ["Seated calf raise", "Slow stretch and squeeze, no bouncing.", "Supported floor calf raise", "Bodyweight, wall for balance."],
      ["Leg-press calf raise", "Balls of feet on the plate, controlled range, safeties understood first.", "Standing calf raise", "Machine or supported."],
      ["Single-leg calf raise with dumbbell", "One foot, light load, strict tempo.", "Two-leg calf raise", "Both feet."],
      ["Deficit single-leg calf raise", "Step, full range, pause top and bottom.", "Two-leg deficit calf raise", "Both feet."],
    ],
    mobility: [
      ["Cat-cow and breathing", "Comfortable range, move with breath.", "Seated spinal waves", "In a chair."],
      ["90/90 hip switches", "Chest tall, knees side to side.", "Lying knee drops", "Gentle, on your back."],
      ["Goblet squat pry", "Light load, sit in, breathe, elbows nudge knees.", "Supported squat hold", "Hold a rack."],
      ["World's greatest stretch", "Lunge, rotate, reach, breathe in each shape.", "Half-kneeling hip flexor stretch", "Cushion under knee."],
      ["Cossack squat, light load", "Wide stance, sit to each side with control.", "Lateral lunge, small range", "Smaller and supported."],
    ],
  },
};

// Yoga / mobility sequences. Each variant is an ordered list of blocks;
// longer sessions take more blocks and hold them longer, they do not just
// stretch the same list. [name, cues, lowImpactName, lowImpactCues]
export const YOGA_SEQUENCES = {
  spine: [
    ["Cat-cow waves", "Hands and knees, breath leads, spine follows.", "Seated spinal waves", "In a chair, hands on knees."],
    ["Thread the needle", "One arm under, shoulder rests down, breathe into the upper back.", "Seated twist", "Chair twist, tall spine, gentle."],
    ["Sphinx or low cobra", "Elbows under shoulders or slightly ahead, legs long, easy breath.", "Prone breathing on forearms", "Forehead on hands if that is kinder."],
    ["Downward dog to plank waves", "Shift forward and back slowly, knees bent as much as you like.", "Wall downward dog", "Hands on a wall, hips back, long spine."],
    ["Low lunge with rotation", "Cushion under knee, rotate toward the front leg, reach up.", "Half-kneeling hip flexor stretch", "No rotation, just the hip stretch."],
    ["Supine twist", "Knees fall to one side, shoulders heavy, long exhales.", "Lying knee drops", "Small drops side to side."],
    ["Legs up the wall or on a chair", "Completely supported, slow nasal breathing.", "Lying with calves on a chair", "Same rest, easier setup."],
  ],
  hips: [
    ["90/90 hip switches", "Knees side to side, hands behind you if needed.", "Lying knee drops", "On your back, gentle."],
    ["Half-kneeling hip flexor stretch", "Tuck tailbone slightly, squeeze the back glute, breathe.", "Standing hip flexor stretch with support", "Hand on a wall, small step back."],
    ["Figure-four stretch", "Ankle over knee, draw legs in only to a mild stretch.", "Seated figure-four", "In a chair, lean forward a little."],
    ["Frog or wide-knee child's pose", "Cushions everywhere, mild sensation only, long breaths.", "Wide-knee child's pose on cushions", "Fully supported, no forcing."],
    ["Pigeon or reclined pigeon", "Reclined version is equally valid. Hips level, breathe.", "Reclined pigeon", "On your back, you control the range."],
    ["Glute bridge with breath", "Lift on an exhale, lower slowly, hips wake up after stretching.", "Small-range bridge", "Halfway up, slow."],
    ["Supine twist and rest", "Knees to one side, then flat rest with slow breathing.", "Lying rest with knees bent", "Feet flat, hands on belly."],
  ],
  balance: [
    ["Supported tandem stand", "Heel to toe near a wall, fingertips light, eyes steady.", "Supported standing weight shifts", "Hold a counter, shift weight side to side."],
    ["Tree pose with wall nearby", "Foot to calf or thigh, never the knee. Wall within reach is smart, not cheating.", "Supported tree, toes on floor", "Kickstand foot, hand on wall."],
    ["Warrior III at a chair", "Hands on chair back, one leg reaches back, hips level.", "Supported hip hinge hold", "Both feet down, hinge and hold."],
    ["Half moon at a wall", "Back to wall, hand on a block or chair, open the chest.", "Triangle pose with chair", "Hand on chair, both feet down."],
    ["Eagle arms and legs (or arms only)", "Wrap what wraps comfortably, sit a little, breathe.", "Eagle arms seated", "Chair version, shoulders only."],
    ["Single-leg stand, eyes moving", "Near a wall, turn your head slowly. Balance is a skill you practise, not a test you pass.", "Supported single-leg stand", "Fingertips on wall throughout."],
    ["Standing breathing reset", "Both feet down, slow breaths, notice the steadiness.", "Seated breathing", "Chair, feet flat."],
  ],
  strength: [
    ["Chair pose (utkatasana) holds", "Hips back and down a little, arms up or at chest, breathe.", "Sit-to-stand slow reps", "Real chair, slow and controlled."],
    ["Warrior II to reverse warrior flow", "Strong legs, long spine, move with breath.", "Warrior II with chair support", "Hand on chair, shorter stance."],
    ["Plank to side plank (knees welcome)", "Straight line, knees down any time, quality over duration.", "Wall plank", "Hands on wall, straight line."],
    ["Boat pose practice", "Shins parallel or feet down, chest lifted, smile optional.", "Seated knee lifts", "Hands behind you, lift one foot at a time."],
    ["Bridge with leg lifts", "Hips level as one foot lifts, slow.", "Plain glute bridge", "Both feet down."],
    ["Locust or prone lifts", "Lift chest and legs a little, long neck, breathe.", "Prone arm lifts", "Forehead down, lift arms only."],
    ["Child's pose and breathing", "Cushions as needed, long exhales.", "Lying rest", "Knees bent, hands on belly."],
  ],
  restore: [
    ["Supported child's pose", "Cushion under chest, arms wherever they land.", "Lying rest with knees bent", "Feet flat, fully supported."],
    ["Reclined butterfly on cushions", "Soles together, knees supported, no stretch-chasing.", "Lying with calves on a chair", "Legs supported, hips neutral."],
    ["Legs up the wall", "Hips near wall or calves on chair, slow nasal breathing.", "Calves on a chair", "Same rest, easier."],
    ["Supported side-lying rest", "Cushion between knees, top arm long, breathe into ribs.", "Lying rest", "Flat and supported."],
    ["Supine twist, fully supported", "Cushions under knees, mild rotation only.", "Lying knee drops", "Tiny drops, slow."],
    ["Body-scan breathing", "Slow breaths, attention travels head to toes. Nothing to achieve.", "Seated breathing", "Chair, feet flat."],
    ["Seated closing breaths", "Sit tall, three slow breaths, done.", "Lying closing breaths", "Stay down if you prefer."],
  ],
};

// Dance blocks: [name, cues, lowImpactName, lowImpactCues]
export const DANCE_BLOCKS = [
  ["Groove basics (step-touch, grapevine)", "Big easy steps on the beat, arms loose. Pick music you love; that is the equipment.", "Seated or supported groove", "Step-touch holding a chair, or seated with full arms."],
  ["Choreography block: learn an 8-count", "Learn it slow, loop it, then at song speed. Mistakes are part of the session.", "Low-impact choreography", "Same 8-count, no jumps or turns, march the transitions."],
  ["Footwork and rhythm drills", "Heel digs, step-taps, direction changes on the phrase.", "March-and-tap rhythm drills", "Feet stay close to the floor, tempo from the music."],
  ["Full-song run-throughs", "Dance the whole song, perform it a little. Effort comes from commitment, not impact.", "Full-song low-impact run-through", "Mark the jumps, keep the arms and the attitude."],
  ["Freestyle songs", "No choreography. Move how the song says, keep one foot in contact if joints prefer.", "Freestyle, feet grounded", "Groove in place, big upper body."],
  ["Turns and travelling (clear your space first)", "Spotting a fixed point helps. Only as much turning as feels good.", "Direction changes without turns", "Face new walls by stepping, not spinning."],
  ["Cool groove and stretch to music", "Slower song, reach and sway, breathe.", "Seated sway and stretch", "Chair, music still on."],
];

export const STOP_RULES_BASE = [
  "Stop the session and get medical help promptly for chest pain or pressure, severe or unusual breathlessness, fainting, or dizziness.",
  "Stop an exercise for sharp pain, pain that changes how you move, or pain that keeps rising set to set. Muscle effort is fine; joint pain is information.",
  "Mild discomfort that eases as you warm up and is gone within a day is common; pain that lingers, worsens, or worries you deserves a qualified clinician, not a tougher plan.",
  "You may always do less: fewer sets, lighter load, shorter range, or stop early. A shorter session still counts.",
];

export const STOP_RULES_BY_MODALITY = {
  "Zone 2 Running": "Walk any interval that stops feeling controlled. Calf, shin, knee, or foot pain that changes your stride ends the running for today.",
  "Rucking and Walks": "Drop the pack load or leave the pack at home if shoulders, back, or feet complain. Blisters and hot spots are a stop-and-fix, not a push-through.",
  "Cycling Base": "Numb hands, knee pain, or saddle pain mean adjust the bike or stop. Outdoors: helmet, lights, and roads you trust; when in doubt, ride indoors.",
  "Swimming": "Swim where there is a lifeguard or a buddy, stay in depths you are comfortable in, and get out if you feel dizzy, chilled, or breathless beyond the effort. Never breath-hold train alone.",
  "Intervals": "Intervals end when form goes, not when the clock says. Dizziness or nausea means the session is done.",
  "Dance Cardio": "Clear the floor first. Dizziness from turns, or ankle or knee pain, means mark it low-impact or stop.",
  "Mobility and Yoga": "No pose should pinch, tingle, or shoot pain anywhere. Come out slowly and use the supported version.",
  "Strength": "Set safeties before barbell work and never lift a load you might miss. A rep you have to twist or bounce to finish was one rep too many.",
  "Full Body Basics": "Every rep should look like the first one. When it stops looking like that, the set is over.",
};

export const EQUIPMENT_NOTES = {
  "Strength": {
    none: "Bodyweight only: a floor, a chair, a doorframe, and household items for carries.",
    home: "Home dumbbells (and a chair or sofa). If your heaviest dumbbell gets easy, slow the tempo before you buy anything.",
    gym: "Full gym. Every barbell lift is submaximal with safeties set; machines are always an acceptable swap.",
  },
  "Full Body Basics": {
    none: "Bodyweight only: floor, chair, doorframe.",
    home: "Light home dumbbells and a chair.",
    gym: "Gym basics: machines, cables, and dumbbells. Nothing maximal.",
  },
  "Zone 2 Running": {
    none: "Outdoors in shoes that fit. No watch or heart-rate monitor needed; effort is by feel and breathing.",
    home: "Outdoors (dumbbells do not help here, and that is fine). Effort by feel and breathing.",
    gym: "Outdoors or treadmill. On a treadmill use a slight incline and the same efforts; hold rails only to get on and off.",
  },
  "Rucking and Walks": {
    none: "Walking shoes; a backpack with a little household load only when the session says so and it feels good.",
    home: "Walking shoes and a backpack. A dumbbell wrapped in a towel works as pack load, kept high and close.",
    gym: "Outdoors preferred; treadmill incline walking is the indoor version, no rail-holding.",
  },
  "Cycling Base": {
    none: "This needs a bicycle or a stationary bike; your other answers say no equipment, so use a borrowed, shared, or outdoor bike, or swap this block for walking.",
    home: "This needs a bicycle or stationary bike; dumbbells are not used. Outdoor, trainer, or spin bike all work.",
    gym: "Gym bike, spin bike, or your own bicycle. Set saddle height so knees stay slightly bent.",
  },
  "Swimming": {
    none: "This needs pool access and goggles. No other equipment; a kickboard or pull buoy is optional where mentioned.",
    home: "This needs pool access and goggles; home dumbbells stay home.",
    gym: "Pool and goggles; kickboard or pull buoy optional where mentioned.",
  },
  "Intervals": {
    none: "Bodyweight, a floor, and a chair or step. No jumping is required anywhere.",
    home: "Dumbbells and bodyweight. Loads stay light enough that form never breaks.",
    gym: "Bike, rower, dumbbells, or bodyweight. The machine options are the kindest to joints.",
  },
  "Dance Cardio": {
    none: "Music you love and a clear patch of floor. That is genuinely all.",
    home: "Music and floor space; dumbbells not needed.",
    gym: "A studio corner, a class, or your living room. Music is the equipment.",
  },
  "Mobility and Yoga": {
    none: "A mat or carpet, cushions, and a chair. Props are intelligence, not weakness.",
    home: "Mat, cushions, chair. Dumbbells mostly watch.",
    gym: "Mat, blocks, bolster, strap if the gym has them.",
  },
};
