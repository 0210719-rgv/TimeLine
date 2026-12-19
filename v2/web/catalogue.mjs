// Generic templates from longevity-research-system/web. No profile data or readings.
export const topics = [
 {
  "code": "A",
  "name": "Physical and biological baseline",
  "description": "Age, height, real weight, waist, hip, body composition, activity, load history, injuries, pain, meds, supplements, sleep, stress, work schedule and sedentary exposure.",
  "items": [
   {
    "name": "Birth date",
    "kind": "personal_fact"
   },
   {
    "name": "Weight",
    "kind": "personal_fact"
   },
   {
    "name": "Height",
    "kind": "personal_fact"
   },
   {
    "name": "Waist circumference",
    "kind": "body_measurement"
   },
   {
    "name": "Hip circumference",
    "kind": "body_measurement"
   },
   {
    "name": "Body composition (DEXA or BIA)",
    "kind": "clinical_study"
   },
   {
    "name": "Weekly physical activity",
    "kind": "lifestyle_factor"
   },
   {
    "name": "Physical load history",
    "kind": "questionnaire"
   },
   {
    "name": "Past and current injuries",
    "kind": "questionnaire"
   },
   {
    "name": "Current pain",
    "kind": "subjective_log"
   },
   {
    "name": "Medications",
    "kind": "personal_fact"
   },
   {
    "name": "Supplements",
    "kind": "personal_fact"
   },
   {
    "name": "Baseline sleep hours and quality",
    "kind": "subjective_log"
   },
   {
    "name": "Perceived stress",
    "kind": "subjective_log"
   },
   {
    "name": "Work schedule and sedentary exposure",
    "kind": "lifestyle_factor"
   }
  ]
 },
 {
  "code": "B",
  "name": "Metabolic health",
  "description": "Glucose, HbA1c, insulin, lipids, ApoB, blood pressure, visceral fat, waist, fatty liver, inflammation, fiber, alcohol, sugar, ultra-processed foods and carb quality.",
  "items": [
   {
    "name": "Fasting glucose",
    "kind": "lab_test"
   },
   {
    "name": "HbA1c",
    "kind": "lab_test"
   },
   {
    "name": "Fasting insulin",
    "kind": "lab_test"
   },
   {
    "name": "HOMA-IR (calculated)",
    "kind": "lab_test"
   },
   {
    "name": "Full lipid panel",
    "kind": "lab_test"
   },
   {
    "name": "ApoB",
    "kind": "lab_test"
   },
   {
    "name": "Home blood pressure (7 days AM/PM)",
    "kind": "body_measurement"
   },
   {
    "name": "Visceral fat (DEXA or estimate)",
    "kind": "clinical_study"
   },
   {
    "name": "Fatty liver (ultrasound or FibroScan)",
    "kind": "clinical_study"
   },
   {
    "name": "hs-CRP (inflammation)",
    "kind": "lab_test"
   },
   {
    "name": "Daily fiber log",
    "kind": "nutrition_log"
   },
   {
    "name": "Alcohol log",
    "kind": "nutrition_log"
   },
   {
    "name": "Added sugar log",
    "kind": "nutrition_log"
   },
   {
    "name": "% ultra-processed foods",
    "kind": "nutrition_log"
   },
   {
    "name": "Carb quality",
    "kind": "nutrition_log"
   }
  ]
 },
 {
  "code": "C",
  "name": "Cardiovascular health",
  "description": "Resting heart rate, recovery, aerobic capacity, zone 2, HIIT, walks, running, cycling, technique, footwear, joint impact.",
  "items": [
   {
    "name": "Resting heart rate",
    "kind": "body_measurement"
   },
   {
    "name": "Post-effort heart rate recovery",
    "kind": "functional_test"
   },
   {
    "name": "Estimated VO2 max (wearable or test)",
    "kind": "functional_test"
   },
   {
    "name": "Weekly time in zone 2",
    "kind": "lifestyle_factor"
   },
   {
    "name": "Weekly HIIT sessions",
    "kind": "lifestyle_factor"
   },
   {
    "name": "Daily walks",
    "kind": "lifestyle_factor"
   },
   {
    "name": "Running: pace, distance, technique",
    "kind": "functional_test"
   },
   {
    "name": "Cycling: time and intensity",
    "kind": "lifestyle_factor"
   },
   {
    "name": "Footwear evaluation",
    "kind": "questionnaire"
   },
   {
    "name": "Subjective joint impact",
    "kind": "subjective_log"
   }
  ]
 },
 {
  "code": "D",
  "name": "Strength, muscle mass and bone health",
  "description": "Upper/lower/back strength, grip, muscle mass, bone density, progression, technique, symmetry, pain, recovery, weekly volume.",
  "items": [
   {
    "name": "Upper body strength (bench / push-up test)",
    "kind": "functional_test"
   },
   {
    "name": "Lower body strength (squat / deadlift)",
    "kind": "functional_test"
   },
   {
    "name": "Back strength (row / pull-ups)",
    "kind": "functional_test"
   },
   {
    "name": "Grip strength (dynamometer)",
    "kind": "functional_test"
   },
   {
    "name": "Muscle mass (DEXA or BIA)",
    "kind": "clinical_study"
   },
   {
    "name": "Bone density (DEXA)",
    "kind": "clinical_study"
   },
   {
    "name": "Weekly load progression",
    "kind": "lifestyle_factor"
   },
   {
    "name": "Technique in key lifts",
    "kind": "questionnaire"
   },
   {
    "name": "Left/right symmetry",
    "kind": "functional_test"
   },
   {
    "name": "Post-training pain",
    "kind": "subjective_log"
   },
   {
    "name": "Recovery between sessions",
    "kind": "subjective_log"
   },
   {
    "name": "Weekly volume per muscle group",
    "kind": "lifestyle_factor"
   }
  ]
 },
 {
  "code": "E",
  "name": "Mobility, joints and mechanical longevity",
  "description": "Ankles, hips, thoracic spine, shoulders, wrists, hamstrings, knees, scapulae, feet, posture, loading and running technique.",
  "items": [
   {
    "name": "Ankle mobility",
    "kind": "functional_test"
   },
   {
    "name": "Hip mobility",
    "kind": "functional_test"
   },
   {
    "name": "Thoracic spine mobility",
    "kind": "functional_test"
   },
   {
    "name": "Shoulder mobility",
    "kind": "functional_test"
   },
   {
    "name": "Wrist mobility",
    "kind": "functional_test"
   },
   {
    "name": "Hamstring flexibility",
    "kind": "functional_test"
   },
   {
    "name": "Knee stability",
    "kind": "functional_test"
   },
   {
    "name": "Scapular control",
    "kind": "functional_test"
   },
   {
    "name": "Foot health (arch, posture)",
    "kind": "functional_test"
   },
   {
    "name": "General posture",
    "kind": "questionnaire"
   },
   {
    "name": "Loading technique (squat, deadlift)",
    "kind": "questionnaire"
   },
   {
    "name": "Running technique",
    "kind": "questionnaire"
   }
  ]
 },
 {
  "code": "F",
  "name": "Sleep and recovery",
  "description": "Hours, quality, schedule, awakenings, caffeine, alcohol, dinner, late training, artificial light, temperature, stress, nighttime HR and HRV.",
  "items": [
   {
    "name": "Hours of sleep",
    "kind": "wearable_metric"
   },
   {
    "name": "Subjective quality 1-10",
    "kind": "subjective_log"
   },
   {
    "name": "Schedule consistency",
    "kind": "lifestyle_factor"
   },
   {
    "name": "Night awakenings",
    "kind": "wearable_metric"
   },
   {
    "name": "Caffeine: amount and time of last coffee",
    "kind": "nutrition_log"
   },
   {
    "name": "Alcohol and sleep",
    "kind": "nutrition_log"
   },
   {
    "name": "Dinner: timing and composition",
    "kind": "nutrition_log"
   },
   {
    "name": "Late-night training: impact",
    "kind": "lifestyle_factor"
   },
   {
    "name": "Artificial light and screen exposure",
    "kind": "lifestyle_factor"
   },
   {
    "name": "Bedroom temperature",
    "kind": "lifestyle_factor"
   },
   {
    "name": "Stress before bed",
    "kind": "subjective_log"
   },
   {
    "name": "Nighttime heart rate",
    "kind": "wearable_metric"
   },
   {
    "name": "Nighttime HRV",
    "kind": "wearable_metric"
   },
   {
    "name": "Sleep latency",
    "kind": "wearable_metric"
   }
  ]
 },
 {
  "code": "G",
  "name": "Long-term diet and nutrition",
  "description": "Calories, protein, carbs, fats, fiber, micronutrients, hydration, sodium, potassium, magnesium, calcium, vitamin D, omega-3, iron, B12, folate, ultra-processed, alcohol, timing, satiety, digestion and food availability in Ireland.",
  "items": [
   {
    "name": "Estimated daily calories",
    "kind": "nutrition_log"
   },
   {
    "name": "Protein g/day",
    "kind": "nutrition_log"
   },
   {
    "name": "Carbs g/day",
    "kind": "nutrition_log"
   },
   {
    "name": "Fats g/day",
    "kind": "nutrition_log"
   },
   {
    "name": "Fiber g/day",
    "kind": "nutrition_log"
   },
   {
    "name": "Hydration (liters/day)",
    "kind": "nutrition_log"
   },
   {
    "name": "Sodium",
    "kind": "nutrition_log"
   },
   {
    "name": "Potassium",
    "kind": "nutrition_log"
   },
   {
    "name": "Magnesium intake",
    "kind": "nutrition_log"
   },
   {
    "name": "Calcium intake",
    "kind": "nutrition_log"
   },
   {
    "name": "Vitamin D (lab)",
    "kind": "lab_test"
   },
   {
    "name": "Omega-3 (diet + omega-3 index)",
    "kind": "lab_test"
   },
   {
    "name": "Iron (lab)",
    "kind": "lab_test"
   },
   {
    "name": "B12 (lab)",
    "kind": "lab_test"
   },
   {
    "name": "Folate (lab)",
    "kind": "lab_test"
   },
   {
    "name": "% ultra-processed foods",
    "kind": "nutrition_log"
   },
   {
    "name": "Weekly alcohol",
    "kind": "nutrition_log"
   },
   {
    "name": "Meal timing",
    "kind": "lifestyle_factor"
   },
   {
    "name": "Post-meal satiety and digestion",
    "kind": "subjective_log"
   },
   {
    "name": "Actual food availability in Ireland",
    "kind": "questionnaire"
   }
  ]
 },
 {
  "code": "H",
  "name": "Digestion, microbiome and gut health",
  "description": "Fiber, vegetables, fruit, legumes, fermented foods, water, regularity, bloating, gas, reflux, intolerances and trigger foods.",
  "items": [
   {
    "name": "Fiber g/day",
    "kind": "nutrition_log"
   },
   {
    "name": "Weekly vegetable variety",
    "kind": "nutrition_log"
   },
   {
    "name": "Fruit variety",
    "kind": "nutrition_log"
   },
   {
    "name": "Legumes per week",
    "kind": "nutrition_log"
   },
   {
    "name": "Fermented foods per week",
    "kind": "nutrition_log"
   },
   {
    "name": "Hydration",
    "kind": "nutrition_log"
   },
   {
    "name": "Bowel regularity",
    "kind": "subjective_log"
   },
   {
    "name": "Bloating",
    "kind": "subjective_log"
   },
   {
    "name": "Gas",
    "kind": "subjective_log"
   },
   {
    "name": "Reflux",
    "kind": "subjective_log"
   },
   {
    "name": "Known intolerances",
    "kind": "questionnaire"
   },
   {
    "name": "Trigger foods",
    "kind": "questionnaire"
   }
  ]
 },
 {
  "code": "I",
  "name": "Stress, mental health and purpose",
  "description": "Work/financial stress, goal pressure, anxiety, motivation, relationship with food and body, family, social life, rest, screen-free time, purpose and meaning.",
  "items": [
   {
    "name": "Work stress level",
    "kind": "subjective_log"
   },
   {
    "name": "Financial stress",
    "kind": "subjective_log"
   },
   {
    "name": "Goal pressure",
    "kind": "subjective_log"
   },
   {
    "name": "Anxiety",
    "kind": "subjective_log"
   },
   {
    "name": "Motivation",
    "kind": "subjective_log"
   },
   {
    "name": "Relationship with food and body",
    "kind": "questionnaire"
   },
   {
    "name": "Family connection",
    "kind": "subjective_log"
   },
   {
    "name": "Social life",
    "kind": "subjective_log"
   },
   {
    "name": "Mental rest",
    "kind": "subjective_log"
   },
   {
    "name": "Screen-free time",
    "kind": "lifestyle_factor"
   },
   {
    "name": "Sense of purpose",
    "kind": "questionnaire"
   }
  ]
 },
 {
  "code": "J",
  "name": "Environment: Ireland, climate, light and lifestyle",
  "description": "Low winter light, rain, cold, short days, vitamin D, walks, transport, exercise environments, safety, supermarkets, costs, indoor routines and seasonal mood.",
  "items": [
   {
    "name": "Daily natural light exposure",
    "kind": "lifestyle_factor"
   },
   {
    "name": "Vitamin D (sun and supplementation)",
    "kind": "lab_test"
   },
   {
    "name": "Walks with natural light",
    "kind": "lifestyle_factor"
   },
   {
    "name": "Transport and walking minutes",
    "kind": "lifestyle_factor"
   },
   {
    "name": "Available exercise environments",
    "kind": "questionnaire"
   },
   {
    "name": "Safety for running/walking",
    "kind": "questionnaire"
   },
   {
    "name": "Supermarket access",
    "kind": "questionnaire"
   },
   {
    "name": "Cost of key foods",
    "kind": "questionnaire"
   },
   {
    "name": "Indoor winter routines",
    "kind": "questionnaire"
   },
   {
    "name": "Seasonal mood (SAD)",
    "kind": "subjective_log"
   }
  ]
 },
 {
  "code": "K",
  "name": "Work, sedentary behavior and ergonomics",
  "description": "Hours sitting, breaks, posture, neck, lower back, eye fatigue, coffee, snacks, work meals, walks and deadline stress.",
  "items": [
   {
    "name": "Hours sitting per day",
    "kind": "lifestyle_factor"
   },
   {
    "name": "Active breaks (count and frequency)",
    "kind": "lifestyle_factor"
   },
   {
    "name": "Desk posture",
    "kind": "questionnaire"
   },
   {
    "name": "Neck pain",
    "kind": "subjective_log"
   },
   {
    "name": "Lower back pain",
    "kind": "subjective_log"
   },
   {
    "name": "Visual fatigue",
    "kind": "subjective_log"
   },
   {
    "name": "Coffee intake at work",
    "kind": "nutrition_log"
   },
   {
    "name": "Work snacks",
    "kind": "nutrition_log"
   },
   {
    "name": "Work meals (composition)",
    "kind": "nutrition_log"
   },
   {
    "name": "Walks during the workday",
    "kind": "lifestyle_factor"
   },
   {
    "name": "Deadline stress",
    "kind": "subjective_log"
   }
  ]
 },
 {
  "code": "L",
  "name": "Injury prevention and cumulative damage",
  "description": "Volume, intensity, frequency, repetition, technique, rest, warm-up, mobility, pain, sleep, stress, footwear, surface, progression.",
  "items": [
   {
    "name": "Weekly training volume",
    "kind": "lifestyle_factor"
   },
   {
    "name": "Relative intensity",
    "kind": "lifestyle_factor"
   },
   {
    "name": "Frequency of repetitive movements",
    "kind": "lifestyle_factor"
   },
   {
    "name": "Technique in key exercises",
    "kind": "questionnaire"
   },
   {
    "name": "Rest between sessions",
    "kind": "lifestyle_factor"
   },
   {
    "name": "Structured warm-up",
    "kind": "questionnaire"
   },
   {
    "name": "Preventive mobility",
    "kind": "lifestyle_factor"
   },
   {
    "name": "Recurring pain",
    "kind": "subjective_log"
   },
   {
    "name": "Adequate sleep for recovery",
    "kind": "subjective_log"
   },
   {
    "name": "Stress management",
    "kind": "subjective_log"
   },
   {
    "name": "Adequate footwear",
    "kind": "questionnaire"
   },
   {
    "name": "Training surface",
    "kind": "questionnaire"
   },
   {
    "name": "Load progression",
    "kind": "lifestyle_factor"
   }
  ]
 },
 {
  "code": "M",
  "name": "Biomarkers and preventive medicine",
  "description": "Complete blood count, glucose, HbA1c, insulin, lipids, ApoB, blood pressure, vitamin D, B12, folate, ferritin, iron, TSH, liver/kidney function, hs-CRP, testosterone if applies, magnesium, omega-3 index.",
  "items": [
   {
    "name": "Complete blood count",
    "kind": "lab_test"
   },
   {
    "name": "Fasting glucose (M)",
    "kind": "lab_test"
   },
   {
    "name": "HbA1c (M)",
    "kind": "lab_test"
   },
   {
    "name": "Insulin (M)",
    "kind": "lab_test"
   },
   {
    "name": "Lipid panel (M)",
    "kind": "lab_test"
   },
   {
    "name": "ApoB (M)",
    "kind": "lab_test"
   },
   {
    "name": "Blood pressure (M)",
    "kind": "body_measurement"
   },
   {
    "name": "Vitamin D (25-OH)",
    "kind": "lab_test"
   },
   {
    "name": "B12",
    "kind": "lab_test"
   },
   {
    "name": "Folate",
    "kind": "lab_test"
   },
   {
    "name": "Ferritin",
    "kind": "lab_test"
   },
   {
    "name": "Serum iron",
    "kind": "lab_test"
   },
   {
    "name": "TSH",
    "kind": "lab_test"
   },
   {
    "name": "Liver function (ALT, AST, GGT)",
    "kind": "lab_test"
   },
   {
    "name": "Kidney function (creatinine, eGFR)",
    "kind": "lab_test"
   },
   {
    "name": "hs-CRP",
    "kind": "lab_test"
   },
   {
    "name": "Testosterone (if applies)",
    "kind": "lab_test"
   },
   {
    "name": "Magnesium",
    "kind": "lab_test"
   },
   {
    "name": "Omega-3 index",
    "kind": "lab_test"
   }
  ]
 },
 {
  "code": "N",
  "name": "Supplements and advanced protocols",
  "description": "Supplements are not the foundation. Sleep, food, training, light, stress and lab work come first.",
  "items": [
   {
    "name": "Vitamin D3 (dose per labs)",
    "kind": "personal_fact"
   },
   {
    "name": "Omega-3 (EPA+DHA)",
    "kind": "personal_fact"
   },
   {
    "name": "Magnesium (supplement)",
    "kind": "personal_fact"
   },
   {
    "name": "Creatine monohydrate",
    "kind": "personal_fact"
   },
   {
    "name": "Protein powder (if deficit)",
    "kind": "personal_fact"
   },
   {
    "name": "Multivitamin (if deficit)",
    "kind": "personal_fact"
   },
   {
    "name": "Others (only after lab review)",
    "kind": "personal_fact"
   }
  ]
 },
 {
  "code": "O",
  "name": "Sugar, refined carbs and glycemic response",
  "description": "Added sugar, free sugars, sugary drinks, juices, desserts, white flours, fiber, protein/fat in the meal, glycemic response, cravings, energy, hunger, dental health and context.",
  "items": [
   {
    "name": "Daily added sugar",
    "kind": "nutrition_log"
   },
   {
    "name": "Free sugars (juices, honey, etc.)",
    "kind": "nutrition_log"
   },
   {
    "name": "Weekly sugary drinks",
    "kind": "nutrition_log"
   },
   {
    "name": "Weekly desserts",
    "kind": "nutrition_log"
   },
   {
    "name": "Weekly white flours",
    "kind": "nutrition_log"
   },
   {
    "name": "Fiber accompanying carbs",
    "kind": "nutrition_log"
   },
   {
    "name": "Protein/fat accompanying carbs",
    "kind": "nutrition_log"
   },
   {
    "name": "Glycemic response (CGM if available)",
    "kind": "wearable_metric"
   },
   {
    "name": "Cravings",
    "kind": "subjective_log"
   },
   {
    "name": "Post-meal energy",
    "kind": "subjective_log"
   },
   {
    "name": "Hunger 2-3 h post-meal",
    "kind": "subjective_log"
   },
   {
    "name": "Dental health",
    "kind": "clinical_study"
   },
   {
    "name": "Emotional context of intake",
    "kind": "questionnaire"
   }
  ]
 },
 {
  "code": "P",
  "name": "Progressive food research system",
  "description": "Individual food → simple combination → full recipe → timing → eating order → personal response → adjustment.",
  "items": [
   {
    "name": "Individual foods under evaluation",
    "kind": "questionnaire"
   },
   {
    "name": "Simple combinations tested",
    "kind": "questionnaire"
   },
   {
    "name": "Full recipes tested",
    "kind": "questionnaire"
   },
   {
    "name": "Optimal timing per meal",
    "kind": "questionnaire"
   },
   {
    "name": "Eating order (veg → protein → carbs)",
    "kind": "questionnaire"
   },
   {
    "name": "Personal response per food",
    "kind": "subjective_log"
   },
   {
    "name": "Recorded adjustments",
    "kind": "questionnaire"
   }
  ]
 }
];
export const equipment = [
 {
  "id": "scale",
  "category": "Home device",
  "name": "Scale",
  "type": "Device",
  "priority": "High",
  "status": "Need / pending",
  "measures": "Body weight and weekly trend.",
  "use": "Measure under consistent conditions: morning, after bathroom, before food. Use weekly average.",
  "comparison": "Basic digital scale is enough. Smart-scale body-fat is trend-only.",
  "frequency": "Daily or 3–4x/week during baseline.",
  "notes": "Core baseline device.",
  "photo": "",
  "photoUrl": "",
  "deviceOptions": [
   {
    "id": "scale-0",
    "name": "RENPHO Smart Body Scale",
    "cost": "29",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "scale-1",
    "name": "Withings Body Smart",
    "cost": "99",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "scale-2",
    "name": "Garmin Index S2",
    "cost": "149",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   }
  ]
 },
 {
  "id": "tape-measure",
  "category": "Home device",
  "name": "Tape measure",
  "type": "Device",
  "priority": "High",
  "status": "Need / pending",
  "measures": "Waist, hip, neck and other circumferences.",
  "use": "Measure same point, same posture, same time. Take 2–3 readings and average.",
  "comparison": "Flexible tape is enough. Locking body tape reduces variation.",
  "frequency": "Weekly or monthly.",
  "notes": "Important for metabolic risk and body composition trend.",
  "photo": "",
  "photoUrl": "",
  "deviceOptions": [
   {
    "id": "tape-measure-0",
    "name": "Basic soft measuring tape",
    "cost": "5",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "tape-measure-1",
    "name": "RENPHO Smart Tape Measure",
    "cost": "39",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "tape-measure-2",
    "name": "Locking body tape / MyoTape",
    "cost": "15",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   }
  ]
 },
 {
  "id": "bp-monitor",
  "category": "Home device",
  "name": "Home blood pressure monitor",
  "type": "Device",
  "priority": "High",
  "status": "Need / pending",
  "measures": "Home systolic pressure, diastolic pressure and pulse from spot readings.",
  "use": "Use an upper-arm validated cuff. Sit quietly 5 minutes, feet on floor, cuff at heart level. Take 2 readings in the morning and evening during a 7-day baseline.",
  "comparison": "This is not the same as 24-hour ambulatory blood pressure monitoring. Home monitors are practical for repeated tracking; ABPM is better for day/night pattern, white-coat hypertension and masked hypertension.",
  "frequency": "7-day baseline, then periodic checks or whenever a change needs confirmation.",
  "notes": "Core home cardiovascular device. Prefer upper-arm cuff over wrist cuff.",
  "deviceOptions": [
   {
    "id": "bp-monitor-0",
    "name": "Omron M3 Comfort upper-arm",
    "cost": "69",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "bp-monitor-1",
    "name": "Omron M7 Intelli IT",
    "cost": "109",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "bp-monitor-2",
    "name": "Withings BPM Connect",
    "cost": "129",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   }
  ]
 },
 {
  "id": "pulse-oximeter",
  "category": "Home device",
  "name": "Pulse oximeter",
  "type": "Device",
  "priority": "Medium",
  "status": "Need / pending",
  "measures": "Peripheral SpO₂ and pulse.",
  "use": "Use on warm finger, still hand. Wait until reading stabilizes.",
  "comparison": "Useful for spot checks; does not measure oxygen delivery in tissues.",
  "frequency": "Spot checks if useful.",
  "notes": "Interpret carefully.",
  "photo": "",
  "photoUrl": "",
  "deviceOptions": [
   {
    "id": "pulse-oximeter-0",
    "name": "Beurer PO 30",
    "cost": "35",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "pulse-oximeter-1",
    "name": "Beurer PO 60 Bluetooth",
    "cost": "65",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "pulse-oximeter-2",
    "name": "Nonin Onyx Vantage 9590",
    "cost": "220",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   }
  ]
 },
 {
  "id": "wearable",
  "category": "Wearable",
  "name": "Smartwatch / ring wearable",
  "type": "Device",
  "priority": "High",
  "status": "Need / pending",
  "measures": "Steps, HR, resting HR, HRV, sleep and sometimes SpO₂.",
  "use": "Wear consistently. Focus on trends, not single-day values.",
  "comparison": "Watches are useful for activity/HR; rings can be strong for sleep comfort.",
  "frequency": "Continuous daily tracking.",
  "notes": "Core for longitudinal tracking.",
  "photo": "",
  "photoUrl": "",
  "deviceOptions": [
   {
    "id": "wearable-0",
    "name": "Apple Watch SE / Series",
    "cost": "279",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "wearable-1",
    "name": "Garmin Forerunner 165",
    "cost": "279",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "wearable-2",
    "name": "Oura Ring 4",
    "cost": "399",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   }
  ]
 },
 {
  "id": "chest-strap",
  "category": "Exercise device",
  "name": "Chest heart-rate strap",
  "type": "Device",
  "priority": "Medium",
  "status": "Need / pending",
  "measures": "More accurate exercise heart rate.",
  "use": "Use for zone 2, intervals and recovery tests.",
  "comparison": "Usually more accurate than wrist optical HR during intense movement.",
  "frequency": "During structured cardio/tests.",
  "notes": "Useful for zone 2 and HR recovery.",
  "photo": "",
  "photoUrl": "",
  "deviceOptions": [
   {
    "id": "chest-strap-0",
    "name": "Polar H10",
    "cost": "89",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "chest-strap-1",
    "name": "Garmin HRM-Pro Plus",
    "cost": "129",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "chest-strap-2",
    "name": "Wahoo TICKR",
    "cost": "49",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   }
  ]
 },
 {
  "id": "glucometer",
  "category": "Metabolic device",
  "name": "Glucometer",
  "type": "Device",
  "priority": "Medium",
  "status": "Need / pending",
  "measures": "Capillary blood glucose at specific moments.",
  "use": "Use fasting, pre-meal, 1h/2h post-meal for targeted experiments.",
  "comparison": "Cheaper than CGM, but only point-in-time readings.",
  "frequency": "Targeted experiments.",
  "notes": "Useful for food-response research.",
  "photo": "",
  "photoUrl": "",
  "deviceOptions": [
   {
    "id": "glucometer-0",
    "name": "Accu-Chek Instant",
    "cost": "25",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "glucometer-1",
    "name": "CONTOUR NEXT ONE",
    "cost": "25",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "glucometer-2",
    "name": "OneTouch Select Plus",
    "cost": "20",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   }
  ]
 },
 {
  "id": "cgm",
  "category": "Metabolic device",
  "name": "Continuous glucose monitor",
  "type": "Device / Sensor",
  "priority": "Advanced",
  "status": "Need / pending",
  "measures": "Interstitial glucose trends over days.",
  "use": "Use for short experiment blocks around meals, sleep, stress and exercise.",
  "comparison": "More informative than glucometer for patterns, but expensive and easy to over-interpret.",
  "frequency": "10–14 day blocks if justified.",
  "notes": "Useful after baseline food logging.",
  "photo": "",
  "photoUrl": "",
  "deviceOptions": [
   {
    "id": "cgm-0",
    "name": "FreeStyle Libre 2 sensor",
    "cost": "65",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "cgm-1",
    "name": "Dexcom ONE+",
    "cost": "80",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "cgm-2",
    "name": "FreeStyle Libre 3",
    "cost": "75",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   }
  ]
 },
 {
  "id": "ecg",
  "category": "Clinical study",
  "name": "12-lead ECG",
  "type": "Study",
  "priority": "Medium",
  "status": "Need / pending",
  "measures": "Electrical rhythm and conduction at rest.",
  "use": "Done in clinic; useful before intense exercise if symptoms or risk exist.",
  "comparison": "More complete than smartwatch single-lead ECG.",
  "frequency": "If clinically indicated.",
  "notes": "Clinical interpretation required.",
  "photo": "",
  "photoUrl": "",
  "deviceOptions": [
   {
    "id": "ecg-0",
    "name": "Clinic 12-lead resting ECG",
    "cost": "60",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "ecg-1",
    "name": "KardiaMobile 6L",
    "cost": "169",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "ecg-2",
    "name": "Apple Watch ECG model",
    "cost": "449",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   }
  ]
 },
 {
  "id": "stress-test",
  "category": "Clinical / functional test",
  "name": "Exercise stress test",
  "type": "Study / Test",
  "priority": "Advanced",
  "status": "Need / pending",
  "measures": "Cardiac response to exercise and functional tolerance.",
  "use": "Done supervised when safety or exertional symptoms need evaluation.",
  "comparison": "Less complete than CPET but more available.",
  "frequency": "As clinically indicated.",
  "notes": "Not a casual home test.",
  "photo": "",
  "photoUrl": "",
  "deviceOptions": [
   {
    "id": "stress-test-0",
    "name": "Private exercise ECG test",
    "cost": "250",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "stress-test-1",
    "name": "Stress echocardiogram",
    "cost": "450",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "stress-test-2",
    "name": "Sports treadmill threshold test",
    "cost": "150",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   }
  ]
 },
 {
  "id": "cpet",
  "category": "Clinical / functional test",
  "name": "CPET / VO₂ max",
  "type": "Study / Test",
  "priority": "Advanced",
  "status": "Need / pending",
  "measures": "VO₂ max, ventilatory thresholds and cardiorespiratory limitation.",
  "use": "Specialized test with mask and exercise protocol.",
  "comparison": "Gold-standard style test for aerobic capacity.",
  "frequency": "Baseline and after training block if justified.",
  "notes": "High information, higher logistics/cost.",
  "photo": "",
  "photoUrl": "",
  "deviceOptions": [
   {
    "id": "cpet-0",
    "name": "Sports science VO2 max test",
    "cost": "180",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "cpet-1",
    "name": "Clinical CPET",
    "cost": "300",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "cpet-2",
    "name": "University/performance lab CPET",
    "cost": "220",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   }
  ]
 },
 {
  "id": "dexa",
  "category": "Clinical study",
  "name": "DEXA / DXA",
  "type": "Study",
  "priority": "Advanced",
  "status": "Need / pending",
  "measures": "Bone density, lean mass and fat distribution.",
  "use": "Use as baseline for muscle, fat and bone health when available.",
  "comparison": "More reliable than smart-scale BIA.",
  "frequency": "Every 6–24 months depending on question.",
  "notes": "Useful for longevity mechanics.",
  "photo": "",
  "photoUrl": "",
  "deviceOptions": [
   {
    "id": "dexa-0",
    "name": "DXA body composition scan",
    "cost": "150",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "dexa-1",
    "name": "DXA bone density scan",
    "cost": "180",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "dexa-2",
    "name": "BIA smart scale alternative",
    "cost": "99",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   }
  ]
 },
 {
  "id": "sleep-study",
  "category": "Clinical study",
  "name": "Sleep study / home sleep apnea test",
  "type": "Study",
  "priority": "Conditional",
  "status": "Need / pending",
  "measures": "Breathing interruptions, oxygen drops and sleep apnea risk.",
  "use": "Consider with snoring, apneas, daytime sleepiness or resistant hypertension.",
  "comparison": "Home test is simpler; polysomnography is more complete.",
  "frequency": "As indicated.",
  "notes": "High value if apnea is suspected.",
  "photo": "",
  "photoUrl": "",
  "deviceOptions": [
   {
    "id": "sleep-study-0",
    "name": "Home sleep apnea test",
    "cost": "180",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "sleep-study-1",
    "name": "WatchPAT ONE home test",
    "cost": "250",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "sleep-study-2",
    "name": "Full polysomnography",
    "cost": "650",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   }
  ]
 },
 {
  "id": "blood-panel",
  "category": "Lab test",
  "name": "Longevity blood panel",
  "type": "Lab panel",
  "priority": "High",
  "status": "Need / pending",
  "measures": "CBC, metabolic panel, glucose, insulin, HbA1c, lipids, ApoB, Lp(a), hs-CRP, iron/ferritin, vitamin D, B12, folate, thyroid, liver and kidney markers.",
  "use": "Identify internal risk, deficiencies and baseline before supplements/interventions.",
  "comparison": "Useful only when each marker has a decision rule.",
  "frequency": "Baseline, then 3–12 months depending on findings.",
  "notes": "Needs clinical context.",
  "photo": "",
  "photoUrl": "",
  "deviceOptions": [
   {
    "id": "blood-panel-0",
    "name": "Basic GP blood panel",
    "cost": "80",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "blood-panel-1",
    "name": "Private longevity/metabolic panel",
    "cost": "220",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "blood-panel-2",
    "name": "Advanced panel with omega-3/hormones",
    "cost": "450",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   }
  ]
 },
 {
  "id": "air-monitor",
  "category": "Environment device",
  "name": "CO₂ / air quality monitor",
  "type": "Device",
  "priority": "Medium",
  "status": "Need / pending",
  "measures": "CO₂, PM2.5, VOCs, humidity and temperature depending on model.",
  "use": "Measure bedroom/workspace ventilation and indoor environment.",
  "comparison": "CO₂ is useful for ventilation; PM/VOC sensor quality varies.",
  "frequency": "Spot checks and seasonal monitoring.",
  "notes": "Useful for sleep and indoor environment.",
  "photo": "",
  "photoUrl": "",
  "deviceOptions": [
   {
    "id": "air-monitor-0",
    "name": "Aranet4 CO2 monitor",
    "cost": "199",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "air-monitor-1",
    "name": "Airthings View Plus",
    "cost": "299",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "air-monitor-2",
    "name": "Qingping Air Monitor Lite",
    "cost": "99",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   }
  ]
 },
 {
  "id": "abpm",
  "category": "Clinical / home study",
  "name": "24-hour ambulatory blood pressure monitoring",
  "type": "Study / Device",
  "priority": "Conditional",
  "status": "Need / pending",
  "measures": "Blood pressure repeatedly across day, night and sleep, including nocturnal pressure and dipping pattern.",
  "use": "Usually arranged through a clinic/pharmacy/GP. Wear the cuff for 24 hours while following normal routine. Use when home readings are high, inconsistent, suspicious or clinically relevant.",
  "comparison": "More informative than a home cuff for white-coat hypertension, masked hypertension and night-time blood pressure, but less convenient and usually paid as a service.",
  "frequency": "As indicated; not a daily tracker.",
  "notes": "Separate from a normal home blood pressure monitor. Useful if home readings raise questions.",
  "deviceOptions": [
   {
    "id": "abpm-0",
    "name": "Pharmacy/clinic 24h ABPM rental",
    "cost": "80",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "abpm-1",
    "name": "Private GP 24h ABPM service",
    "cost": "120",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "abpm-2",
    "name": "Cardiology clinic ABPM",
    "cost": "180",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   }
  ]
 },
 {
  "id": "thermometer",
  "category": "Home device",
  "name": "Thermometer",
  "type": "Device",
  "priority": "Low",
  "status": "Need / pending",
  "measures": "Body temperature during illness, recovery or unusual fatigue.",
  "use": "Use the same method and same time when comparing readings. Do not over-interpret small changes.",
  "comparison": "Oral digital thermometers are usually enough. Ear/infrared thermometers are faster but can be more technique-sensitive.",
  "frequency": "As needed.",
  "notes": "Useful for context, not a core longevity metric.",
  "deviceOptions": [
   {
    "id": "thermometer-0",
    "name": "Beurer FT 13 digital thermometer",
    "cost": "8",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "thermometer-1",
    "name": "Braun ThermoScan 7",
    "cost": "55",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "thermometer-2",
    "name": "Withings Thermo",
    "cost": "99",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   }
  ]
 },
 {
  "id": "kitchen-scale",
  "category": "Nutrition device",
  "name": "Kitchen food scale",
  "type": "Device",
  "priority": "High",
  "status": "Need / pending",
  "measures": "Food weight for recipe analysis, protein/fiber estimates and repeated meal experiments.",
  "use": "Use tare function. Weigh ingredients during recipe experiments, not necessarily every meal forever.",
  "comparison": "A simple 1 g precision scale is usually enough. App-connected scales are optional.",
  "frequency": "During recipe experiments and selected 7-day logs.",
  "notes": "High value for making nutrition experiments measurable.",
  "deviceOptions": [
   {
    "id": "kitchen-scale-0",
    "name": "Salter digital kitchen scale",
    "cost": "15",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "kitchen-scale-1",
    "name": "Etekcity food kitchen scale",
    "cost": "20",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "kitchen-scale-2",
    "name": "Greater Goods nutrition scale",
    "cost": "50",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   }
  ]
 },
 {
  "id": "grip-dynamometer",
  "category": "Functional test device",
  "name": "Grip strength dynamometer",
  "type": "Device / Functional test",
  "priority": "Medium",
  "status": "Need / pending",
  "measures": "Hand grip strength as a proxy for general strength and functional capacity.",
  "use": "Use same hand position and protocol. Take 2–3 attempts per hand and record the best or average consistently.",
  "comparison": "Digital dynamometers are easier to record; cheaper spring versions may be less consistent.",
  "frequency": "Monthly or every training block.",
  "notes": "Useful but not mandatory at the start.",
  "deviceOptions": [
   {
    "id": "grip-dynamometer-0",
    "name": "Camry EH101 digital dynamometer",
    "cost": "35",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "grip-dynamometer-1",
    "name": "Baseline hydraulic dynamometer",
    "cost": "250",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "grip-dynamometer-2",
    "name": "Takei T.K.K. 5401 Grip-D",
    "cost": "350",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   }
  ]
 },
 {
  "id": "lux-meter",
  "category": "Environment device",
  "name": "Light / lux meter",
  "type": "Device / App",
  "priority": "Low",
  "status": "Need / pending",
  "measures": "Light exposure intensity, especially morning light and indoor light levels.",
  "use": "Use to compare morning outdoor light, indoor work light and winter exposure in Ireland.",
  "comparison": "Phone apps can be enough for rough comparisons; dedicated meters are more consistent.",
  "frequency": "Short experiment blocks or seasonal checks.",
  "notes": "Useful for sleep/circadian experiments, especially in Ireland.",
  "deviceOptions": [
   {
    "id": "lux-meter-0",
    "name": "Phone lux meter app",
    "cost": "0",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "lux-meter-1",
    "name": "UNI-T UT383BT lux meter",
    "cost": "35",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "lux-meter-2",
    "name": "Dr.meter LX1330B lux meter",
    "cost": "25",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   }
  ]
 },
 {
  "id": "spirometer",
  "category": "Respiratory device / study",
  "name": "Spirometry / peak flow meter",
  "type": "Device / Study",
  "priority": "Conditional",
  "status": "Need / pending",
  "measures": "Basic lung function or peak expiratory flow depending on the device/test.",
  "use": "Use if respiratory symptoms, asthma history, unusual breathlessness or clinical indication exists. Clinic spirometry is more reliable than casual home testing.",
  "comparison": "Peak flow is simple and cheap; formal spirometry gives more complete information.",
  "frequency": "As indicated.",
  "notes": "Not needed unless respiratory questions appear.",
  "deviceOptions": [
   {
    "id": "spirometer-0",
    "name": "Mini-Wright peak flow meter",
    "cost": "20",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "spirometer-1",
    "name": "MIR Smart One spirometer",
    "cost": "120",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "spirometer-2",
    "name": "Clinic spirometry",
    "cost": "100",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   }
  ]
 },
 {
  "id": "rmr-test",
  "category": "Nutrition / metabolic study",
  "name": "Resting metabolic rate test",
  "type": "Study",
  "priority": "Advanced",
  "status": "Need / pending",
  "measures": "Estimated resting energy expenditure through indirect calorimetry.",
  "use": "Done under protocol, usually fasted and rested. Useful if calorie estimates are uncertain or progress is confusing.",
  "comparison": "More direct than formula estimates, but only useful if it changes nutrition decisions.",
  "frequency": "Baseline or after major body composition change if justified.",
  "notes": "Advanced; not required to start.",
  "deviceOptions": [
   {
    "id": "rmr-test-0",
    "name": "Clinic indirect calorimetry RMR",
    "cost": "120",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "rmr-test-1",
    "name": "Lumen metabolism tracker",
    "cost": "299",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "rmr-test-2",
    "name": "University/sports lab RMR",
    "cost": "150",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   }
  ]
 },
 {
  "id": "lactate-meter",
  "category": "Exercise device",
  "name": "Lactate meter",
  "type": "Device",
  "priority": "Advanced",
  "status": "Need / pending",
  "measures": "Blood lactate response during exercise for threshold estimation.",
  "use": "Use only with a clear protocol. Requires strips, finger prick and interpretation.",
  "comparison": "More detailed than HR zones, but more expensive and complex. CPET can be more complete.",
  "frequency": "Specific training blocks only.",
  "notes": "Probably not needed early.",
  "deviceOptions": [
   {
    "id": "lactate-meter-0",
    "name": "Lactate Plus meter",
    "cost": "450",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "lactate-meter-1",
    "name": "Lactate Scout 4",
    "cost": "400",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   },
   {
    "id": "lactate-meter-2",
    "name": "Edge Lactate meter",
    "cost": "250",
    "currency": "€",
    "notes": "Legacy estimate only. Verify price and validation before buying."
   }
  ]
 }
];

