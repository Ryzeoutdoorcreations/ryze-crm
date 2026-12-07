/**
 * Ryze Academy — Company Culture & Onboarding (David, 2026-12-06). GENERATED from David's curriculum file by
 * /tmp/gen/gen_culture.py: 9 courses, 90 lessons (teaching, practical application, Ryze Standard, one four-option
 * knowledge check whose feedback is the lesson's own teaching), 25 Onyx situational simulations and the scorecard.
 * Built around independent contractor relationships: no employment, PTO, compensation, attendance or discipline rules.
 * Loaded once per CULTURE_VERSION by ensureCultureProgram() (src/lib/academy-seed.ts); keys are stable (course
 * "culture-01", lesson legacySlug "CC-01.01", scenario "CULT-S01"), so loading again never duplicates.
 * The founder welcome is David's training copy from the file (not a recorded quotation).
 * Expected execution is evaluator-only (server-side).
 */
import type { AsmCourse } from "./advanced";

export const CULTURE_VERSION = "2026-12-07";
export const CULTURE_PROGRAM = { key: "culture", title: "Company Culture and Onboarding", certificate: "Ryze Culture Certified", summary: "Who Ryze is, the five core values, the Ryze mentality, how the company is organized, professional standards for independent contractors, the customer experience, communication and teamwork, RyzeOS and onboarding, practiced in Onyx situational simulations." };
/** Confirmed guidance from the curriculum (for the evaluator and Onyx). */
export const CULTURE_GUIDANCE = "Ryze describes the relevant workers as 1099 independent contractors. This is not a legal classification determination or an employment handbook. Planned unavailability: request at least two weeks advance notice when possible for coordination, not PTO approval. Required Ryze-branded gear is purchased via the company-designated apparel website; use an existing verified link if available, otherwise refer to the authorized onboarding contact. No PTO program. Exclude compensation, HR policies, attendance penalties and disciplinary procedures. Do not infer contractors work without compensation. Do not add new agreement terms, fixed hours, mandatory work methods or payroll rules. Management should review contractor arrangements and applicable law separately.\n\nsales rep discount up to 7%, MOD maximum 15% total; mandatory MOD contact on independently unclosed appointments before leaving, respecting customer boundaries; no physical samples left with customers; independent design approximately 15–20 minutes; post-close questions on successful sales. Existing approved product and sales curriculum remains authoritative for technical specifics.\n\nCompany-designated apparel website (provided by David, verified link): https://ryzeoutdoorcreations.myshopify.com/";
export type CultureSim = { key: string; title: string; level: string; style: string; situation: string; opening: string; expected: string; course: string; order: number };

export const CULTURE_COURSES: AsmCourse[] = [
 {
  "key": "culture-01",
  "title": "1. Welcome to Ryze Outdoor Creations",
  "emoji": "👋",
  "audience": "everyone",
  "status": "published",
  "summary": "Understand the company, its origins and its purpose.",
  "assign": {
   "roles": [
    "sales_rep",
    "sales_manager",
    "setter",
    "office",
    "production_manager",
    "events_manager",
    "event_staff",
    "marketing_manager",
    "installer",
    "pergola_installer"
   ],
   "dueDays": 30
  },
  "modules": [
   {
    "title": "Welcome to Ryze Outdoor Creations",
    "summary": "Understand the company, its origins and its purpose.",
    "lessons": [
     {
      "title": "Welcome to Ryze",
      "emoji": "👋",
      "summary": "Ryze seeks quality, accountability and growth.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Ryze seeks quality, accountability and growth. Every role contributes to the customer experience."
       },
       {
        "title": "A welcome from our founder",
        "body": "“Welcome to Ryze Outdoor Creations. We built this company around quality, accountability and the desire to do better. Talent matters, but so does integrity, preparation and how you treat the people around you. Take pride in your work, stay coachable, support your team and honor the commitments you accept. Every role contributes to the experience our customers receive. Welcome to Ryze.”\n\n— David Ponce, Founder & CEO"
       },
       {
        "title": "Practical application",
        "body": "Introduce yourself and explain how your work supports a finished project.\n\nRYZE STANDARD: Every role contributes to the customer experience."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What connects every role?",
         "choices": [
          "Individual recognition only",
          "Selling at any cost",
          "Avoiding responsibility",
          "Delivering a quality customer experience"
         ],
         "answer": 3,
         "explain": "Ryze seeks quality, accountability and growth. Every role contributes to the customer experience."
        }
       ]
      },
      "legacySlug": "CC-01.01"
     },
     {
      "title": "Our wholesale beginnings",
      "emoji": "👋",
      "summary": "Ryze began as a wholesale artificial turf supplier to homeowners and contractors, not as an installation company.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Ryze began as a wholesale artificial turf supplier to homeowners and contractors, not as an installation company."
       },
       {
        "title": "Practical application",
        "body": "Explain the origin accurately to a new teammate.\n\nRYZE STANDARD: Ryze began as a wholesale artificial turf supplier to homeowners and contractors, not as an installation company."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How did Ryze begin?",
         "choices": [
          "Pool construction",
          "A paver installation franchise",
          "Wholesale artificial turf supply",
          "A lighting manufacturer"
         ],
         "answer": 2,
         "explain": "Ryze began as a wholesale artificial turf supplier to homeowners and contractors, not as an installation company."
        }
       ]
      },
      "legacySlug": "CC-01.02"
     },
     {
      "title": "Why we entered installation",
      "emoji": "👋",
      "summary": "During the first few years, especially during COVID, customers increasingly reported visible seams, lifting edges, wrinkling and unresponsive installers.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "During the first few years, especially during COVID, customers increasingly reported visible seams, lifting edges, wrinkling and unresponsive installers. Ryze opened an installation division to match workmanship with product quality."
       },
       {
        "title": "Practical application",
        "body": "Explain why accountability matters without claiming all competitors are poor.\n\nRYZE STANDARD: Ryze opened an installation division to match workmanship with product quality."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Why was installation added?",
         "choices": [
          "To abandon product quality",
          "To match workmanship with product quality and stand behind work",
          "To become the cheapest installer",
          "To eliminate customer support"
         ],
         "answer": 1,
         "explain": "During the first few years, especially during COVID, customers increasingly reported visible seams, lifting edges, wrinkling and unresponsive installers. Ryze opened an installation division to match workmanship with product quality."
        }
       ]
      },
      "legacySlug": "CC-01.03"
     },
     {
      "title": "Our evolution",
      "emoji": "👋",
      "summary": "Ryze expanded from turf into complete outdoor living transformations.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Ryze expanded from turf into complete outdoor living transformations. Its identity is broader than a single product."
       },
       {
        "title": "Practical application",
        "body": "Connect turf, hardscape and shade to one coordinated design.\n\nRYZE STANDARD: Ryze expanded from turf into complete outdoor living transformations. Its identity is broader than a single product."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What does Ryze focus on today?",
         "choices": [
          "Complete outdoor living solutions",
          "Wholesale turf only",
          "Unrelated home repairs",
          "Price alone"
         ],
         "answer": 0,
         "explain": "Ryze expanded from turf into complete outdoor living transformations. Its identity is broader than a single product."
        }
       ]
      },
      "legacySlug": "CC-01.04"
     },
     {
      "title": "Our brand promise",
      "emoji": "👋",
      "summary": "More Than a Backyard — It’s a Lifestyle.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "More Than a Backyard — It’s a Lifestyle. The brand describes spaces that support family life, recreation and entertaining."
       },
       {
        "title": "Practical application",
        "body": "Describe a customer benefit rather than just a material.\n\nRYZE STANDARD: The brand describes spaces that support family life, recreation and entertaining."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What does the tagline emphasize?",
         "choices": [
          "The lowest possible bid",
          "Material quantities alone",
          "Speed regardless of quality",
          "The lifestyle enabled by the project"
         ],
         "answer": 3,
         "explain": "More Than a Backyard — It’s a Lifestyle. The brand describes spaces that support family life, recreation and entertaining."
        }
       ]
      },
      "legacySlug": "CC-01.05"
     },
     {
      "title": "Quality and accountability",
      "emoji": "👋",
      "summary": "Product quality and installation quality belong together.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Product quality and installation quality belong together. Communicate accurately and follow through on commitments."
       },
       {
        "title": "Practical application",
        "body": "Escalate a workmanship concern rather than promising an unverified repair.\n\nRYZE STANDARD: Communicate accurately and follow through on commitments."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What supports our founding philosophy?",
         "choices": [
          "Concealing mistakes",
          "Unverified guarantees",
          "Quality workmanship and accountability",
          "Ignoring customers after payment"
         ],
         "answer": 2,
         "explain": "Product quality and installation quality belong together. Communicate accurately and follow through on commitments."
        }
       ]
      },
      "legacySlug": "CC-01.06"
     },
     {
      "title": "Our physical presence",
      "emoji": "👋",
      "summary": "Ryze has a 4,000-square-foot showroom for product and design exploration.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Ryze has a 4,000-square-foot showroom for product and design exploration. Use it as a resource when relevant."
       },
       {
        "title": "Practical application",
        "body": "Direct a customer seeking physical product comparisons to the showroom.\n\nRYZE STANDARD: Ryze has a 4,000-square-foot showroom for product and design exploration. Use it as a resource when relevant."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is the showroom useful for?",
         "choices": [
          "Guaranteeing the lowest price",
          "Exploring products and design selections",
          "Replacing every consultation",
          "Approving all technical exceptions"
         ],
         "answer": 1,
         "explain": "Ryze has a 4,000-square-foot showroom for product and design exploration. Use it as a resource when relevant."
        }
       ]
      },
      "legacySlug": "CC-01.07"
     },
     {
      "title": "Building the future",
      "emoji": "👋",
      "summary": "Growth depends on reliable execution, learning and trust.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Growth depends on reliable execution, learning and trust. Each person can contribute by improving their own work and supporting others."
       },
       {
        "title": "Practical application",
        "body": "Identify one practical improvement to your next project handoff.\n\nRYZE STANDARD: Each person can contribute by improving their own work and supporting others."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What supports sustainable growth?",
         "choices": [
          "Consistent execution and continuous improvement",
          "Growth at any cost",
          "Hiding problems",
          "Individual credit above team outcomes"
         ],
         "answer": 0,
         "explain": "Growth depends on reliable execution, learning and trust. Each person can contribute by improving their own work and supporting others."
        }
       ]
      },
      "legacySlug": "CC-01.08"
     }
    ]
   }
  ],
  "guide": {
   "objective": "Understand the company, its origins and its purpose.",
   "review": "Demonstrate each lesson’s practical application in role-relevant situations; review missed assessments and revisit the relevant lesson.",
   "coachFor": "Needs to revisit this course"
  }
 },
 {
  "key": "culture-02",
  "title": "2. The Ryze Core Values",
  "emoji": "💎",
  "audience": "everyone",
  "status": "published",
  "summary": "Apply the five exact Ryze core values in real decisions.",
  "assign": {
   "roles": [
    "sales_rep",
    "sales_manager",
    "setter",
    "office",
    "production_manager",
    "events_manager",
    "event_staff",
    "marketing_manager",
    "installer",
    "pergola_installer"
   ],
   "dueDays": 30
  },
  "modules": [
   {
    "title": "The Ryze Core Values",
    "summary": "Apply the five exact Ryze core values in real decisions.",
    "lessons": [
     {
      "title": "Strive To Be The Best",
      "emoji": "💎",
      "summary": "Improve your craft through preparation, feedback and checking your work.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Improve your craft through preparation, feedback and checking your work. Excellence is repeatable, not a claim."
       },
       {
        "title": "Practical application",
        "body": "Review a proposal for errors before sharing it.\n\nRYZE STANDARD: Excellence is repeatable, not a claim."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What demonstrates this value?",
         "choices": [
          "Assuming experience makes checks unnecessary",
          "Blaming customers",
          "Ignoring feedback",
          "Checking and improving your work"
         ],
         "answer": 3,
         "explain": "Improve your craft through preparation, feedback and checking your work. Excellence is repeatable, not a claim."
        }
       ]
      },
      "legacySlug": "CC-02.01"
     },
     {
      "title": "Strive To Be The Best in action",
      "emoji": "💎",
      "summary": "Use approved training and correct mistakes before they become customer problems.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Use approved training and correct mistakes before they become customer problems."
       },
       {
        "title": "Practical application",
        "body": "Compare your work with the relevant training standard.\n\nRYZE STANDARD: Use approved training and correct mistakes before they become customer problems."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should you do when a better method is identified?",
         "choices": [
          "Reject it automatically",
          "Keep repeating errors",
          "Learn and apply the approved improvement",
          "Hide the difference"
         ],
         "answer": 2,
         "explain": "Use approved training and correct mistakes before they become customer problems."
        }
       ]
      },
      "legacySlug": "CC-02.02"
     },
     {
      "title": "Bring Energy & Intention Everyday",
      "emoji": "💎",
      "summary": "Approach accepted commitments with preparation, focus and constructive energy.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Approach accepted commitments with preparation, focus and constructive energy. Energy does not mean forced enthusiasm."
       },
       {
        "title": "Practical application",
        "body": "Prepare the information needed for a customer conversation.\n\nRYZE STANDARD: Energy does not mean forced enthusiasm."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What does intention look like?",
         "choices": [
          "Showing up without context",
          "Purposeful preparation and focus",
          "Talking over others",
          "Making promises impulsively"
         ],
         "answer": 1,
         "explain": "Approach accepted commitments with preparation, focus and constructive energy. Energy does not mean forced enthusiasm."
        }
       ]
      },
      "legacySlug": "CC-02.03"
     },
     {
      "title": "Energy under pressure",
      "emoji": "💎",
      "summary": "Stay constructive when plans change.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Stay constructive when plans change. Share facts and possible solutions rather than spreading frustration."
       },
       {
        "title": "Practical application",
        "body": "Explain a material delay calmly and route it to the right person.\n\nRYZE STANDARD: Share facts and possible solutions rather than spreading frustration."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should you handle a setback?",
         "choices": [
          "Communicate constructively and identify next steps",
          "Vent to customers",
          "Invent a completion date",
          "Ignore it"
         ],
         "answer": 0,
         "explain": "Stay constructive when plans change. Share facts and possible solutions rather than spreading frustration."
        }
       ]
      },
      "legacySlug": "CC-02.04"
     },
     {
      "title": "No Excuses, Show Up",
      "emoji": "💎",
      "summary": "Own commitments you accept, communicate obstacles early and seek solutions.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Own commitments you accept, communicate obstacles early and seek solutions. This is accountability, not a requirement to work while sick or unsafe."
       },
       {
        "title": "Practical application",
        "body": "Notify the appropriate contact when an accepted commitment is at risk.\n\nRYZE STANDARD: Own commitments you accept, communicate obstacles early and seek solutions. This is accountability, not a requirement to work while sick or unsafe."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What demonstrates accountability?",
         "choices": [
          "Concealing a delay",
          "Working unsafely",
          "Making excuses instead of communicating",
          "Early communication and honest follow-through"
         ],
         "answer": 3,
         "explain": "Own commitments you accept, communicate obstacles early and seek solutions. This is accountability, not a requirement to work while sick or unsafe."
        }
       ]
      },
      "legacySlug": "CC-02.05"
     },
     {
      "title": "Ownership in action",
      "emoji": "💎",
      "summary": "Acknowledge mistakes, help correct them within your authority and prevent recurrence.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Acknowledge mistakes, help correct them within your authority and prevent recurrence."
       },
       {
        "title": "Practical application",
        "body": "Report a measurement error before materials are ordered.\n\nRYZE STANDARD: Acknowledge mistakes, help correct them within your authority and prevent recurrence."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should happen after discovering your mistake?",
         "choices": [
          "Delete the record",
          "Blame another department",
          "Disclose and help correct it",
          "Wait for the customer to discover it"
         ],
         "answer": 2,
         "explain": "Acknowledge mistakes, help correct them within your authority and prevent recurrence."
        }
       ]
      },
      "legacySlug": "CC-02.06"
     },
     {
      "title": "Have An Open Mind",
      "emoji": "💎",
      "summary": "Listen to feedback, ask questions and consider evidence.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Listen to feedback, ask questions and consider evidence. Being coachable does not require accepting unsafe or improper instructions."
       },
       {
        "title": "Practical application",
        "body": "Ask a coach to demonstrate a better presentation technique.\n\nRYZE STANDARD: Being coachable does not require accepting unsafe or improper instructions."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What demonstrates an open mind?",
         "choices": [
          "Rejecting all criticism",
          "Considering feedback and testing appropriate improvements",
          "Agreeing to unsafe work",
          "Taking feedback personally"
         ],
         "answer": 1,
         "explain": "Listen to feedback, ask questions and consider evidence. Being coachable does not require accepting unsafe or improper instructions."
        }
       ]
      },
      "legacySlug": "CC-02.07"
     },
     {
      "title": "Learning through feedback",
      "emoji": "💎",
      "summary": "Separate feedback about work from personal judgment.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Separate feedback about work from personal judgment. Identify an actionable improvement and apply it."
       },
       {
        "title": "Practical application",
        "body": "Turn a critique of unclear notes into a clearer handoff.\n\nRYZE STANDARD: Identify an actionable improvement and apply it."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What makes feedback useful?",
         "choices": [
          "A specific improvement you can apply",
          "Defending every past decision",
          "Avoiding the person",
          "Ignoring the example"
         ],
         "answer": 0,
         "explain": "Separate feedback about work from personal judgment. Identify an actionable improvement and apply it."
        }
       ]
      },
      "legacySlug": "CC-02.08"
     },
     {
      "title": "Team Over Self",
      "emoji": "💎",
      "summary": "Support shared outcomes, respect roles and avoid protecting your ego at the expense of the customer.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Support shared outcomes, respect roles and avoid protecting your ego at the expense of the customer."
       },
       {
        "title": "Practical application",
        "body": "Share accurate information with operations even if it reveals your mistake.\n\nRYZE STANDARD: Support shared outcomes, respect roles and avoid protecting your ego at the expense of the customer."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What reflects Team Over Self?",
         "choices": [
          "Withholding information for credit",
          "Undermining coworkers",
          "Passing blame",
          "Helping the team resolve a problem honestly"
         ],
         "answer": 3,
         "explain": "Support shared outcomes, respect roles and avoid protecting your ego at the expense of the customer."
        }
       ]
      },
      "legacySlug": "CC-02.09"
     },
     {
      "title": "Values in conflict",
      "emoji": "💎",
      "summary": "Apply all five values together.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Apply all five values together. Quality and safety take priority over hiding errors or rushing to look productive."
       },
       {
        "title": "Practical application",
        "body": "If a deadline conflicts with an approved installation method, escalate instead of cutting corners.\n\nRYZE STANDARD: Quality and safety take priority over hiding errors or rushing to look productive."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is the right response to pressure to cut corners?",
         "choices": [
          "Hide the shortcut",
          "Sacrifice safety",
          "Protect quality and escalate the conflict",
          "Promise anything"
         ],
         "answer": 2,
         "explain": "Apply all five values together. Quality and safety take priority over hiding errors or rushing to look productive."
        }
       ]
      },
      "legacySlug": "CC-02.10"
     }
    ]
   }
  ],
  "guide": {
   "objective": "Apply the five exact Ryze core values in real decisions.",
   "review": "Demonstrate each lesson’s practical application in role-relevant situations; review missed assessments and revisit the relevant lesson.",
   "coachFor": "Needs to revisit this course"
  }
 },
 {
  "key": "culture-03",
  "title": "3. The Ryze Mentality",
  "emoji": "🧠",
  "audience": "everyone",
  "status": "published",
  "summary": "Develop ownership, resilience and a professional growth mindset.",
  "assign": {
   "roles": [
    "sales_rep",
    "sales_manager",
    "setter",
    "office",
    "production_manager",
    "events_manager",
    "event_staff",
    "marketing_manager",
    "installer",
    "pergola_installer"
   ],
   "dueDays": 30
  },
  "modules": [
   {
    "title": "The Ryze Mentality",
    "summary": "Develop ownership, resilience and a professional growth mindset.",
    "lessons": [
     {
      "title": "Ownership mindset",
      "emoji": "🧠",
      "summary": "Focus on what you can control and communicate what you cannot.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Focus on what you can control and communicate what you cannot."
       },
       {
        "title": "Practical application",
        "body": "Name the next action and who owns it.\n\nRYZE STANDARD: Focus on what you can control and communicate what you cannot."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is ownership?",
         "choices": [
          "Controlling every department",
          "Taking responsibility for your accepted commitments",
          "Blaming others",
          "Ignoring obstacles"
         ],
         "answer": 1,
         "explain": "Focus on what you can control and communicate what you cannot."
        }
       ]
      },
      "legacySlug": "CC-03.01"
     },
     {
      "title": "Preparation",
      "emoji": "🧠",
      "summary": "Review relevant project information and bring the resources needed for your role.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Review relevant project information and bring the resources needed for your role."
       },
       {
        "title": "Practical application",
        "body": "Check the latest approved scope before a discussion.\n\nRYZE STANDARD: Review relevant project information and bring the resources needed for your role."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What reduces avoidable mistakes?",
         "choices": [
          "Preparation",
          "Guessing",
          "Rushing",
          "Assuming nothing changed"
         ],
         "answer": 0,
         "explain": "Review relevant project information and bring the resources needed for your role."
        }
       ]
      },
      "legacySlug": "CC-03.02"
     },
     {
      "title": "Consistency",
      "emoji": "🧠",
      "summary": "Reliable habits matter more than occasional exceptional performance.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Reliable habits matter more than occasional exceptional performance."
       },
       {
        "title": "Practical application",
        "body": "Use the same accuracy check on routine projects.\n\nRYZE STANDARD: Reliable habits matter more than occasional exceptional performance."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What builds reliability?",
         "choices": [
          "Occasional bursts of effort",
          "Skipping routine checks",
          "Waiting for praise",
          "Repeatable quality habits"
         ],
         "answer": 3,
         "explain": "Reliable habits matter more than occasional exceptional performance."
        }
       ]
      },
      "legacySlug": "CC-03.03"
     },
     {
      "title": "Self-assessment",
      "emoji": "🧠",
      "summary": "Review outcomes and identify one specific improvement.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Review outcomes and identify one specific improvement."
       },
       {
        "title": "Practical application",
        "body": "Compare your handoff with the information operations needed.\n\nRYZE STANDARD: Review outcomes and identify one specific improvement."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What makes self-assessment useful?",
         "choices": [
          "Self-criticism without action",
          "Ignoring outcomes",
          "A concrete next action",
          "Comparing egos"
         ],
         "answer": 2,
         "explain": "Review outcomes and identify one specific improvement."
        }
       ]
      },
      "legacySlug": "CC-03.04"
     },
     {
      "title": "Resilience",
      "emoji": "🧠",
      "summary": "Respond to setbacks by learning and adjusting.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Respond to setbacks by learning and adjusting. Do not take customer rejection personally."
       },
       {
        "title": "Practical application",
        "body": "After an unsold appointment, document the concern and review your execution.\n\nRYZE STANDARD: Do not take customer rejection personally."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What demonstrates resilience?",
         "choices": [
          "Arguing with the customer",
          "Learning and adjusting after a setback",
          "Giving up",
          "Blaming everyone"
         ],
         "answer": 1,
         "explain": "Respond to setbacks by learning and adjusting. Do not take customer rejection personally."
        }
       ]
      },
      "legacySlug": "CC-03.05"
     },
     {
      "title": "Emotional control",
      "emoji": "🧠",
      "summary": "Keep your communication professional even when frustrated.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Keep your communication professional even when frustrated."
       },
       {
        "title": "Practical application",
        "body": "Draft a factual response instead of sending an angry message.\n\nRYZE STANDARD: Keep your communication professional even when frustrated."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is the best response under pressure?",
         "choices": [
          "Calm factual communication",
          "Personal attacks",
          "Threats",
          "Silence about urgent problems"
         ],
         "answer": 0,
         "explain": "Keep your communication professional even when frustrated."
        }
       ]
      },
      "legacySlug": "CC-03.06"
     },
     {
      "title": "Resourcefulness",
      "emoji": "🧠",
      "summary": "Use available training, teammates and approved resources before guessing.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Use available training, teammates and approved resources before guessing."
       },
       {
        "title": "Practical application",
        "body": "Find the applicable product lesson or ask a qualified contact.\n\nRYZE STANDARD: Use available training, teammates and approved resources before guessing."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should you do when uncertain?",
         "choices": [
          "Invent a specification",
          "Promise a solution",
          "Ignore the issue",
          "Seek an authoritative answer"
         ],
         "answer": 3,
         "explain": "Use available training, teammates and approved resources before guessing."
        }
       ]
      },
      "legacySlug": "CC-03.07"
     },
     {
      "title": "Personal growth",
      "emoji": "🧠",
      "summary": "Set a practical learning objective relevant to your role.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Set a practical learning objective relevant to your role."
       },
       {
        "title": "Practical application",
        "body": "Practice one difficult customer scenario and review feedback.\n\nRYZE STANDARD: Set a practical learning objective relevant to your role."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What supports growth?",
         "choices": [
          "Only reading passively",
          "Avoiding weaknesses",
          "Focused practice and feedback",
          "Assuming mastery"
         ],
         "answer": 2,
         "explain": "Set a practical learning objective relevant to your role."
        }
       ]
      },
      "legacySlug": "CC-03.08"
     },
     {
      "title": "Integrity when nobody is watching",
      "emoji": "🧠",
      "summary": "Keep records accurate even when errors are unlikely to be noticed.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Keep records accurate even when errors are unlikely to be noticed."
       },
       {
        "title": "Practical application",
        "body": "Correct an inaccurate quantity in the project record.\n\nRYZE STANDARD: Keep records accurate even when errors are unlikely to be noticed."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What demonstrates integrity?",
         "choices": [
          "Leaving it hidden",
          "Correcting a known error",
          "Deleting evidence",
          "Changing the price secretly"
         ],
         "answer": 1,
         "explain": "Keep records accurate even when errors are unlikely to be noticed."
        }
       ]
      },
      "legacySlug": "CC-03.09"
     },
     {
      "title": "Solutions over excuses",
      "emoji": "🧠",
      "summary": "Explain obstacles honestly and suggest a realistic next step.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Explain obstacles honestly and suggest a realistic next step."
       },
       {
        "title": "Practical application",
        "body": "Report a delay with known facts and an escalation path.\n\nRYZE STANDARD: Explain obstacles honestly and suggest a realistic next step."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is a solution-oriented update?",
         "choices": [
          "Facts, impact and next action",
          "An unsupported guarantee",
          "A complaint only",
          "A blame statement"
         ],
         "answer": 0,
         "explain": "Explain obstacles honestly and suggest a realistic next step."
        }
       ]
      },
      "legacySlug": "CC-03.10"
     },
     {
      "title": "Respecting limits",
      "emoji": "🧠",
      "summary": "Professional confidence includes recognizing when a task exceeds your expertise or authority.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Professional confidence includes recognizing when a task exceeds your expertise or authority."
       },
       {
        "title": "Practical application",
        "body": "Escalate structural or electrical questions.\n\nRYZE STANDARD: Professional confidence includes recognizing when a task exceeds your expertise or authority."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is professional confidence?",
         "choices": [
          "Pretending to know everything",
          "Working outside authorization",
          "Ignoring safety",
          "Knowing when to confirm or escalate"
         ],
         "answer": 3,
         "explain": "Professional confidence includes recognizing when a task exceeds your expertise or authority."
        }
       ]
      },
      "legacySlug": "CC-03.11"
     },
     {
      "title": "Long-term reputation",
      "emoji": "🧠",
      "summary": "Every interaction can influence customer trust and team credibility.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Every interaction can influence customer trust and team credibility."
       },
       {
        "title": "Practical application",
        "body": "Correct an inaccurate message promptly.\n\nRYZE STANDARD: Every interaction can influence customer trust and team credibility."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What builds reputation over time?",
         "choices": [
          "Short-term wins at any cost",
          "Hiding problems",
          "Honest and reliable execution",
          "Overpromising"
         ],
         "answer": 2,
         "explain": "Every interaction can influence customer trust and team credibility."
        }
       ]
      },
      "legacySlug": "CC-03.12"
     }
    ]
   }
  ],
  "guide": {
   "objective": "Develop ownership, resilience and a professional growth mindset.",
   "review": "Demonstrate each lesson’s practical application in role-relevant situations; review missed assessments and revisit the relevant lesson.",
   "coachFor": "Needs to revisit this course"
  }
 },
 {
  "key": "culture-04",
  "title": "4. Organizational Structure",
  "emoji": "🏢",
  "audience": "everyone",
  "status": "published",
  "summary": "Understand functional responsibilities and effective handoffs without inventing reporting lines.",
  "assign": {
   "roles": [
    "sales_rep",
    "sales_manager",
    "setter",
    "office",
    "production_manager",
    "events_manager",
    "event_staff",
    "marketing_manager",
    "installer",
    "pergola_installer"
   ],
   "dueDays": 30
  },
  "modules": [
   {
    "title": "Organizational Structure",
    "summary": "Understand functional responsibilities and effective handoffs without inventing reporting lines.",
    "lessons": [
     {
      "title": "Leadership",
      "emoji": "🏢",
      "summary": "Leadership sets direction, standards and priorities.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Leadership sets direction, standards and priorities. Consult current authorized contacts for decisions outside your authority."
       },
       {
        "title": "Practical application",
        "body": "Escalate a policy exception to the appropriate leader.\n\nRYZE STANDARD: Consult current authorized contacts for decisions outside your authority."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Who should resolve policy exceptions?",
         "choices": [
          "Any customer",
          "Authorized leadership",
          "Any contractor independently",
          "An AI without approval"
         ],
         "answer": 1,
         "explain": "Leadership sets direction, standards and priorities. Consult current authorized contacts for decisions outside your authority."
        }
       ]
      },
      "legacySlug": "CC-04.01"
     },
     {
      "title": "Sales",
      "emoji": "🏢",
      "summary": "Sales translates customer needs into an accurate design, scope and agreement.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Sales translates customer needs into an accurate design, scope and agreement."
       },
       {
        "title": "Practical application",
        "body": "Submit the agreed scope and selections.\n\nRYZE STANDARD: Sales translates customer needs into an accurate design, scope and agreement."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is a core sales responsibility?",
         "choices": [
          "Accurate customer-facing scope and handoff",
          "Unapproved installation changes",
          "Approving every warranty claim",
          "Ignoring customer priorities"
         ],
         "answer": 0,
         "explain": "Sales translates customer needs into an accurate design, scope and agreement."
        }
       ]
      },
      "legacySlug": "CC-04.02"
     },
     {
      "title": "Manager on Duty",
      "emoji": "🏢",
      "summary": "MOD supports closing and approved pricing.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "MOD supports closing and approved pricing. Reps may authorize up to 7%; MOD may authorize up to 15% total. Unsold appointments require MOD contact before leaving."
       },
       {
        "title": "Practical application",
        "body": "Communicate the objection and current price to MOD.\n\nRYZE STANDARD: Unsold appointments require MOD contact before leaving."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "When is MOD contact mandatory?",
         "choices": [
          "Only for a 20% discount",
          "Only when convenient",
          "Never on price objections",
          "When the representative cannot close independently"
         ],
         "answer": 3,
         "explain": "MOD supports closing and approved pricing. Reps may authorize up to 7%; MOD may authorize up to 15% total. Unsold appointments require MOD contact before leaving."
        }
       ]
      },
      "legacySlug": "CC-04.03"
     },
     {
      "title": "Operations",
      "emoji": "🏢",
      "summary": "Operations coordinates project execution using the approved scope and available scheduling information.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Operations coordinates project execution using the approved scope and available scheduling information."
       },
       {
        "title": "Practical application",
        "body": "Send photographs, measurements and unresolved requirements.\n\nRYZE STANDARD: Operations coordinates project execution using the approved scope and available scheduling information."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What helps operations succeed?",
         "choices": [
          "Verbal promises only",
          "Missing measurements",
          "A complete accurate project package",
          "Unapproved dates"
         ],
         "answer": 2,
         "explain": "Operations coordinates project execution using the approved scope and available scheduling information."
        }
       ]
      },
      "legacySlug": "CC-04.04"
     },
     {
      "title": "Installation",
      "emoji": "🏢",
      "summary": "Installation executes the approved scope using applicable standards and raises field discrepancies.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Installation executes the approved scope using applicable standards and raises field discrepancies."
       },
       {
        "title": "Practical application",
        "body": "Flag an unexpected site condition before changing scope.\n\nRYZE STANDARD: Installation executes the approved scope using applicable standards and raises field discrepancies."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What if actual conditions differ from the agreement?",
         "choices": [
          "Proceed silently",
          "Document and escalate before unauthorized changes",
          "Charge a customer without approval",
          "Ignore the difference"
         ],
         "answer": 1,
         "explain": "Installation executes the approved scope using applicable standards and raises field discrepancies."
        }
       ]
      },
      "legacySlug": "CC-04.05"
     },
     {
      "title": "Customer support",
      "emoji": "🏢",
      "summary": "Customer-facing support receives questions, records concerns and routes issues to the proper owner.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Customer-facing support receives questions, records concerns and routes issues to the proper owner."
       },
       {
        "title": "Practical application",
        "body": "Capture a customer concern and communicate the next step.\n\nRYZE STANDARD: Customer-facing support receives questions, records concerns and routes issues to the proper owner."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is effective support?",
         "choices": [
          "Accurate intake and appropriate routing",
          "Passing blame",
          "Guaranteeing unapproved remedies",
          "Ignoring the concern"
         ],
         "answer": 0,
         "explain": "Customer-facing support receives questions, records concerns and routes issues to the proper owner."
        }
       ]
      },
      "legacySlug": "CC-04.06"
     },
     {
      "title": "Cross-department handoffs",
      "emoji": "🏢",
      "summary": "A handoff transfers relevant facts, commitments, open questions and next actions.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "A handoff transfers relevant facts, commitments, open questions and next actions."
       },
       {
        "title": "Practical application",
        "body": "Identify who will receive the project package.\n\nRYZE STANDARD: A handoff transfers relevant facts, commitments, open questions and next actions."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What makes a handoff complete?",
         "choices": [
          "A name alone",
          "An undocumented conversation",
          "A guess",
          "Facts, commitments, open issues and next steps"
         ],
         "answer": 3,
         "explain": "A handoff transfers relevant facts, commitments, open questions and next actions."
        }
       ]
      },
      "legacySlug": "CC-04.07"
     },
     {
      "title": "Finding the right contact",
      "emoji": "🏢",
      "summary": "Use current RyzeOS contacts or authorized management guidance rather than outdated names or invented reporting structures.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Use current RyzeOS contacts or authorized management guidance rather than outdated names or invented reporting structures."
       },
       {
        "title": "Practical application",
        "body": "Confirm who owns a warranty escalation.\n\nRYZE STANDARD: Use current RyzeOS contacts or authorized management guidance rather than outdated names or invented reporting structures."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Where should you verify current responsibilities?",
         "choices": [
          "Old rumors",
          "A guessed org chart",
          "Current company resources or authorized contacts",
          "Customer assumptions"
         ],
         "answer": 2,
         "explain": "Use current RyzeOS contacts or authorized management guidance rather than outdated names or invented reporting structures."
        }
       ]
      },
      "legacySlug": "CC-04.08"
     }
    ]
   }
  ],
  "guide": {
   "objective": "Understand functional responsibilities and effective handoffs without inventing reporting lines.",
   "review": "Demonstrate each lesson’s practical application in role-relevant situations; review missed assessments and revisit the relevant lesson.",
   "coachFor": "Needs to revisit this course"
  }
 },
 {
  "key": "culture-05",
  "title": "5. Professional Standards & Expectations",
  "emoji": "🤝",
  "audience": "everyone",
  "status": "published",
  "summary": "Apply professional conduct to accepted engagements without creating employee HR rules.",
  "assign": {
   "roles": [
    "sales_rep",
    "sales_manager",
    "setter",
    "office",
    "production_manager",
    "events_manager",
    "event_staff",
    "marketing_manager",
    "installer",
    "pergola_installer"
   ],
   "dueDays": 30
  },
  "modules": [
   {
    "title": "Professional Standards & Expectations",
    "summary": "Apply professional conduct to accepted engagements without creating employee HR rules.",
    "lessons": [
     {
      "title": "Independent contractor relationship",
      "emoji": "🤝",
      "summary": "The company describes these engagements as 1099 independent contractor arrangements.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "The company describes these engagements as 1099 independent contractor arrangements. This course is not an employment handbook or a legal classification determination."
       },
       {
        "title": "Practical application",
        "body": "Review your actual contractor agreement for engagement terms.\n\nRYZE STANDARD: The company describes these engagements as 1099 independent contractor arrangements. This course is not an employment handbook or a legal classification determination."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What governs specific engagement terms?",
         "choices": [
          "An invented academy HR policy",
          "The applicable agreement and law",
          "A rumor",
          "A generic employee handbook"
         ],
         "answer": 1,
         "explain": "The company describes these engagements as 1099 independent contractor arrangements. This course is not an employment handbook or a legal classification determination."
        }
       ]
      },
      "legacySlug": "CC-05.01"
     },
     {
      "title": "Planned unavailability",
      "emoji": "🤝",
      "summary": "Ryze requests at least two weeks’ advance notice of planned unavailability when possible for coordination.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Ryze requests at least two weeks’ advance notice of planned unavailability when possible for coordination. This is not a PTO approval process."
       },
       {
        "title": "Practical application",
        "body": "Communicate planned unavailability to the relevant scheduling contact.\n\nRYZE STANDARD: Ryze requests at least two weeks’ advance notice of planned unavailability when possible for coordination. This is not a PTO approval process."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How much advance notice does Ryze request?",
         "choices": [
          "At least two weeks for planned unavailability",
          "One hour in all cases",
          "No communication",
          "A mandatory PTO application"
         ],
         "answer": 0,
         "explain": "Ryze requests at least two weeks’ advance notice of planned unavailability when possible for coordination. This is not a PTO approval process."
        }
       ]
      },
      "legacySlug": "CC-05.02"
     },
     {
      "title": "Unexpected changes",
      "emoji": "🤝",
      "summary": "Communicate unexpected changes affecting accepted commitments as soon as reasonably possible.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Communicate unexpected changes affecting accepted commitments as soon as reasonably possible. Emergencies and safety take priority."
       },
       {
        "title": "Practical application",
        "body": "Notify the scheduling contact if an emergency affects an appointment.\n\nRYZE STANDARD: Emergencies and safety take priority."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should happen when an unexpected issue affects a commitment?",
         "choices": [
          "Hide it",
          "Work despite danger",
          "Invent an excuse",
          "Communicate promptly when reasonably possible"
         ],
         "answer": 3,
         "explain": "Communicate unexpected changes affecting accepted commitments as soon as reasonably possible. Emergencies and safety take priority."
        }
       ]
      },
      "legacySlug": "CC-05.03"
     },
     {
      "title": "Ryze branded gear",
      "emoji": "🤝",
      "summary": "Ryze requires contractors to purchase Ryze-branded gear from its designated apparel website.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Ryze requires contractors to purchase Ryze-branded gear from its designated apparel website. Use the actual company-provided link; do not invent a URL."
       },
       {
        "title": "Ryze apparel website",
        "body": "Buy required Ryze-branded gear here: **https://ryzeoutdoorcreations.myshopify.com/**",
        "media": [
         {
          "type": "link",
          "url": "https://ryzeoutdoorcreations.myshopify.com/",
          "caption": "Open the Ryze apparel website"
         }
        ]
       },
       {
        "title": "Practical application",
        "body": "Ask the onboarding contact for the apparel website.\n\nRYZE STANDARD: Use the actual company-provided link; do not invent a URL."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Where is branded gear purchased?",
         "choices": [
          "An invented online store",
          "A competitor website",
          "The designated Ryze apparel website",
          "Any unrelated uniform supplier"
         ],
         "answer": 2,
         "explain": "Ryze requires contractors to purchase Ryze-branded gear from its designated apparel website. Use the actual company-provided link; do not invent a URL."
        }
       ]
      },
      "legacySlug": "CC-05.04"
     },
     {
      "title": "Professional presentation",
      "emoji": "🤝",
      "summary": "Represent the brand respectfully during customer-facing work.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Represent the brand respectfully during customer-facing work. Keep communication and appearance appropriate to the engagement."
       },
       {
        "title": "Practical application",
        "body": "Arrive prepared with appropriate branded gear for a customer meeting.\n\nRYZE STANDARD: Keep communication and appearance appropriate to the engagement."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What supports professional presentation?",
         "choices": [
          "An invented dress-code penalty",
          "Preparation and respectful brand representation",
          "Disrespectful language",
          "Unapproved claims"
         ],
         "answer": 1,
         "explain": "Represent the brand respectfully during customer-facing work. Keep communication and appearance appropriate to the engagement."
        }
       ]
      },
      "legacySlug": "CC-05.05"
     },
     {
      "title": "Respect for property",
      "emoji": "🤝",
      "summary": "Treat customer property carefully, seek permission where needed and communicate access requirements.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Treat customer property carefully, seek permission where needed and communicate access requirements."
       },
       {
        "title": "Practical application",
        "body": "Confirm where equipment or samples may be placed.\n\nRYZE STANDARD: Treat customer property carefully, seek permission where needed and communicate access requirements."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should you do before accessing restricted areas?",
         "choices": [
          "Obtain appropriate permission",
          "Enter without asking",
          "Assume permission",
          "Ignore boundaries"
         ],
         "answer": 0,
         "explain": "Treat customer property carefully, seek permission where needed and communicate access requirements."
        }
       ]
      },
      "legacySlug": "CC-05.06"
     },
     {
      "title": "Honest representations",
      "emoji": "🤝",
      "summary": "Only communicate verified products, warranties, scope, prices and schedules.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Only communicate verified products, warranties, scope, prices and schedules."
       },
       {
        "title": "Practical application",
        "body": "Confirm an unfamiliar warranty before promising coverage.\n\nRYZE STANDARD: Only communicate verified products, warranties, scope, prices and schedules."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should you do if a fact is uncertain?",
         "choices": [
          "Invent it",
          "Guarantee it",
          "Repeat a rumor",
          "Verify it before promising"
         ],
         "answer": 3,
         "explain": "Only communicate verified products, warranties, scope, prices and schedules."
        }
       ]
      },
      "legacySlug": "CC-05.07"
     },
     {
      "title": "Professional boundaries",
      "emoji": "🤝",
      "summary": "Respect customer decisions and avoid harassment, discrimination or unwanted pressure.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Respect customer decisions and avoid harassment, discrimination or unwanted pressure."
       },
       {
        "title": "Practical application",
        "body": "End a customer-facing conversation when asked.\n\nRYZE STANDARD: Respect customer decisions and avoid harassment, discrimination or unwanted pressure."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What if a customer asks to end the discussion?",
         "choices": [
          "Keep pressuring",
          "Threaten consequences",
          "Respect the request",
          "Refuse to leave"
         ],
         "answer": 2,
         "explain": "Respect customer decisions and avoid harassment, discrimination or unwanted pressure."
        }
       ]
      },
      "legacySlug": "CC-05.08"
     },
     {
      "title": "Safety awareness",
      "emoji": "🤝",
      "summary": "Do not sacrifice safety to meet a commitment.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Do not sacrifice safety to meet a commitment. Use qualified personnel and applicable safe procedures."
       },
       {
        "title": "Practical application",
        "body": "Escalate a hazardous site condition.\n\nRYZE STANDARD: Use qualified personnel and applicable safe procedures."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What takes priority over speed?",
         "choices": [
          "A sale at any cost",
          "Safety and proper execution",
          "Avoiding an update",
          "Personal pride"
         ],
         "answer": 1,
         "explain": "Do not sacrifice safety to meet a commitment. Use qualified personnel and applicable safe procedures."
        }
       ]
      },
      "legacySlug": "CC-05.09"
     },
     {
      "title": "Authority limits",
      "emoji": "🤝",
      "summary": "Do not commit Ryze to unapproved changes, prices, dates or remedies.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Do not commit Ryze to unapproved changes, prices, dates or remedies."
       },
       {
        "title": "Practical application",
        "body": "Refer an exception to the authorized contact.\n\nRYZE STANDARD: Do not commit Ryze to unapproved changes, prices, dates or remedies."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should happen outside your authority?",
         "choices": [
          "Obtain appropriate authorization",
          "Promise it anyway",
          "Hide the decision",
          "Ask the customer to approve internal authority"
         ],
         "answer": 0,
         "explain": "Do not commit Ryze to unapproved changes, prices, dates or remedies."
        }
       ]
      },
      "legacySlug": "CC-05.10"
     },
     {
      "title": "Protecting information",
      "emoji": "🤝",
      "summary": "Use approved systems and limit customer information to legitimate work needs.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Use approved systems and limit customer information to legitimate work needs."
       },
       {
        "title": "Practical application",
        "body": "Avoid sharing private project details in public channels.\n\nRYZE STANDARD: Use approved systems and limit customer information to legitimate work needs."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should customer information be handled?",
         "choices": [
          "Posted publicly",
          "Shared with unrelated contacts",
          "Copied to personal lists",
          "Only for authorized legitimate purposes"
         ],
         "answer": 3,
         "explain": "Use approved systems and limit customer information to legitimate work needs."
        }
       ]
      },
      "legacySlug": "CC-05.11"
     },
     {
      "title": "Representing Ryze publicly",
      "emoji": "🤝",
      "summary": "Use accurate, respectful statements and approved materials.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Use accurate, respectful statements and approved materials. Do not fabricate reviews or publish customer photos without appropriate permission."
       },
       {
        "title": "Practical application",
        "body": "Confirm permission before posting a project image.\n\nRYZE STANDARD: Do not fabricate reviews or publish customer photos without appropriate permission."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is appropriate public representation?",
         "choices": [
          "Invented testimonials",
          "Unapproved private photographs",
          "Accurate approved content and appropriate permissions",
          "Public arguments"
         ],
         "answer": 2,
         "explain": "Use accurate, respectful statements and approved materials. Do not fabricate reviews or publish customer photos without appropriate permission."
        }
       ]
      },
      "legacySlug": "CC-05.12"
     }
    ]
   }
  ],
  "guide": {
   "objective": "Apply professional conduct to accepted engagements without creating employee HR rules.",
   "review": "Demonstrate each lesson’s practical application in role-relevant situations; review missed assessments and revisit the relevant lesson.",
   "coachFor": "Needs to revisit this course"
  }
 },
 {
  "key": "culture-06",
  "title": "6. The Ryze Customer Experience",
  "emoji": "🏡",
  "audience": "everyone",
  "status": "published",
  "summary": "Deliver reliable communication and accountability across the customer journey.",
  "assign": {
   "roles": [
    "sales_rep",
    "sales_manager",
    "setter",
    "office",
    "production_manager",
    "events_manager",
    "event_staff",
    "marketing_manager",
    "installer",
    "pergola_installer"
   ],
   "dueDays": 30
  },
  "modules": [
   {
    "title": "The Ryze Customer Experience",
    "summary": "Deliver reliable communication and accountability across the customer journey.",
    "lessons": [
     {
      "title": "Customer-first thinking",
      "emoji": "🏡",
      "summary": "Understand what the customer is trying to accomplish and connect your work to that outcome.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Understand what the customer is trying to accomplish and connect your work to that outcome."
       },
       {
        "title": "Practical application",
        "body": "Confirm the intended use of a backyard.\n\nRYZE STANDARD: Understand what the customer is trying to accomplish and connect your work to that outcome."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should guide customer-facing decisions?",
         "choices": [
          "Convenience alone",
          "Customer needs and approved standards",
          "Commission alone",
          "Assumptions"
         ],
         "answer": 1,
         "explain": "Understand what the customer is trying to accomplish and connect your work to that outcome."
        }
       ]
      },
      "legacySlug": "CC-06.01"
     },
     {
      "title": "First impressions",
      "emoji": "🏡",
      "summary": "A prepared and respectful introduction sets expectations for the experience.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "A prepared and respectful introduction sets expectations for the experience."
       },
       {
        "title": "Practical application",
        "body": "Introduce yourself and explain your role.\n\nRYZE STANDARD: A prepared and respectful introduction sets expectations for the experience."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What creates a strong first impression?",
         "choices": [
          "Preparation and professionalism",
          "Rushing into work without introduction",
          "Ignoring questions",
          "Overpromising"
         ],
         "answer": 0,
         "explain": "A prepared and respectful introduction sets expectations for the experience."
        }
       ]
      },
      "legacySlug": "CC-06.02"
     },
     {
      "title": "Listening",
      "emoji": "🏡",
      "summary": "Allow customers to explain concerns and clarify what they mean.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Allow customers to explain concerns and clarify what they mean."
       },
       {
        "title": "Practical application",
        "body": "Summarize the concern before responding.\n\nRYZE STANDARD: Allow customers to explain concerns and clarify what they mean."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What demonstrates listening?",
         "choices": [
          "Interrupting",
          "Assuming",
          "Changing the subject",
          "Clarifying and accurately summarizing"
         ],
         "answer": 3,
         "explain": "Allow customers to explain concerns and clarify what they mean."
        }
       ]
      },
      "legacySlug": "CC-06.03"
     },
     {
      "title": "Setting expectations",
      "emoji": "🏡",
      "summary": "Communicate verified scope, timing and next steps.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Communicate verified scope, timing and next steps. Distinguish estimates from confirmed commitments."
       },
       {
        "title": "Practical application",
        "body": "Explain that scheduling is subject to operations confirmation.\n\nRYZE STANDARD: Distinguish estimates from confirmed commitments."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should be promised?",
         "choices": [
          "Any requested date",
          "Unlimited coverage",
          "Only authorized verified commitments",
          "Unapproved extras"
         ],
         "answer": 2,
         "explain": "Communicate verified scope, timing and next steps. Distinguish estimates from confirmed commitments."
        }
       ]
      },
      "legacySlug": "CC-06.04"
     },
     {
      "title": "Documenting promises",
      "emoji": "🏡",
      "summary": "Record agreed commitments and pending decisions through approved systems.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Record agreed commitments and pending decisions through approved systems."
       },
       {
        "title": "Practical application",
        "body": "Add a customer-requested scope clarification.\n\nRYZE STANDARD: Record agreed commitments and pending decisions through approved systems."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Why document commitments?",
         "choices": [
          "To replace all contracts",
          "To reduce misunderstandings",
          "To hide exceptions",
          "To avoid communication"
         ],
         "answer": 1,
         "explain": "Record agreed commitments and pending decisions through approved systems."
        }
       ]
      },
      "legacySlug": "CC-06.05"
     },
     {
      "title": "Handling complaints",
      "emoji": "🏡",
      "summary": "Acknowledge the issue, gather facts, document it and route it to the responsible contact.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Acknowledge the issue, gather facts, document it and route it to the responsible contact."
       },
       {
        "title": "Practical application",
        "body": "Record a reported lifting edge without diagnosing it from a text alone.\n\nRYZE STANDARD: Acknowledge the issue, gather facts, document it and route it to the responsible contact."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is the first useful response to a complaint?",
         "choices": [
          "Acknowledge and gather facts",
          "Blame the customer",
          "Promise an unapproved refund",
          "Ignore it"
         ],
         "answer": 0,
         "explain": "Acknowledge the issue, gather facts, document it and route it to the responsible contact."
        }
       ]
      },
      "legacySlug": "CC-06.06"
     },
     {
      "title": "Service recovery",
      "emoji": "🏡",
      "summary": "Explain what is known, who will review the issue and how the customer will receive an update.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Explain what is known, who will review the issue and how the customer will receive an update."
       },
       {
        "title": "Practical application",
        "body": "Provide a realistic next step without guaranteeing an outcome.\n\nRYZE STANDARD: Explain what is known, who will review the issue and how the customer will receive an update."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What builds trust during recovery?",
         "choices": [
          "False reassurance",
          "Silence",
          "Excuses",
          "Honest updates and follow-through"
         ],
         "answer": 3,
         "explain": "Explain what is known, who will review the issue and how the customer will receive an update."
        }
       ]
      },
      "legacySlug": "CC-06.07"
     },
     {
      "title": "Warranty communication",
      "emoji": "🏡",
      "summary": "Use approved warranty terms.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Use approved warranty terms. Coverage decisions require appropriate review."
       },
       {
        "title": "Practical application",
        "body": "Direct a turf warranty concern through the approved channel.\n\nRYZE STANDARD: Coverage decisions require appropriate review."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should warranty questions be handled?",
         "choices": [
          "Guarantee every claim",
          "Invent exclusions",
          "Use approved terms and route claims appropriately",
          "Dismiss the customer"
         ],
         "answer": 2,
         "explain": "Use approved warranty terms. Coverage decisions require appropriate review."
        }
       ]
      },
      "legacySlug": "CC-06.08"
     },
     {
      "title": "Project changes",
      "emoji": "🏡",
      "summary": "Changes to scope, selections or investment need proper documentation and authorization.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Changes to scope, selections or investment need proper documentation and authorization."
       },
       {
        "title": "Practical application",
        "body": "Escalate a requested addition before work proceeds.\n\nRYZE STANDARD: Changes to scope, selections or investment need proper documentation and authorization."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should precede a scope change?",
         "choices": [
          "Verbal assumption",
          "Proper authorization and documentation",
          "Secret work",
          "An unapproved charge"
         ],
         "answer": 1,
         "explain": "Changes to scope, selections or investment need proper documentation and authorization."
        }
       ]
      },
      "legacySlug": "CC-06.09"
     },
     {
      "title": "Customer privacy",
      "emoji": "🏡",
      "summary": "Respect contact details, addresses, photographs and financial information.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Respect contact details, addresses, photographs and financial information."
       },
       {
        "title": "Practical application",
        "body": "Share only what a teammate needs for their role.\n\nRYZE STANDARD: Respect contact details, addresses, photographs and financial information."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is appropriate information sharing?",
         "choices": [
          "Minimum necessary authorized sharing",
          "Public posting",
          "Personal marketing lists",
          "Unrestricted forwarding"
         ],
         "answer": 0,
         "explain": "Respect contact details, addresses, photographs and financial information."
        }
       ]
      },
      "legacySlug": "CC-06.10"
     },
     {
      "title": "Finishing strong",
      "emoji": "🏡",
      "summary": "Confirm next steps, thank the customer and leave the interaction professionally.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Confirm next steps, thank the customer and leave the interaction professionally. Sales reps collect all physical samples."
       },
       {
        "title": "Practical application",
        "body": "Check that the customer knows the next contact.\n\nRYZE STANDARD: Sales reps collect all physical samples."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What supports a strong finish?",
         "choices": [
          "Leaving unanswered issues without a plan",
          "Leaving samples behind",
          "Disappearing",
          "Clear next steps and professional closure"
         ],
         "answer": 3,
         "explain": "Confirm next steps, thank the customer and leave the interaction professionally. Sales reps collect all physical samples."
        }
       ]
      },
      "legacySlug": "CC-06.11"
     },
     {
      "title": "Learning from customers",
      "emoji": "🏡",
      "summary": "Use feedback to improve future work without retaliating or fabricating testimonials.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Use feedback to improve future work without retaliating or fabricating testimonials."
       },
       {
        "title": "Practical application",
        "body": "Record a recurring communication concern for coaching.\n\nRYZE STANDARD: Use feedback to improve future work without retaliating or fabricating testimonials."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should feedback be used?",
         "choices": [
          "To attack the customer",
          "To hide mistakes",
          "To identify improvements",
          "To invent reviews"
         ],
         "answer": 2,
         "explain": "Use feedback to improve future work without retaliating or fabricating testimonials."
        }
       ]
      },
      "legacySlug": "CC-06.12"
     }
    ]
   }
  ],
  "guide": {
   "objective": "Deliver reliable communication and accountability across the customer journey.",
   "review": "Demonstrate each lesson’s practical application in role-relevant situations; review missed assessments and revisit the relevant lesson.",
   "coachFor": "Needs to revisit this course"
  }
 },
 {
  "key": "culture-07",
  "title": "7. Communication & Teamwork",
  "emoji": "💬",
  "audience": "everyone",
  "status": "published",
  "summary": "Communicate clearly across roles, resolve problems and use feedback.",
  "assign": {
   "roles": [
    "sales_rep",
    "sales_manager",
    "setter",
    "office",
    "production_manager",
    "events_manager",
    "event_staff",
    "marketing_manager",
    "installer",
    "pergola_installer"
   ],
   "dueDays": 30
  },
  "modules": [
   {
    "title": "Communication & Teamwork",
    "summary": "Communicate clearly across roles, resolve problems and use feedback.",
    "lessons": [
     {
      "title": "Clear messages",
      "emoji": "💬",
      "summary": "State context, facts, impact and requested next action.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "State context, facts, impact and requested next action."
       },
       {
        "title": "Practical application",
        "body": "Send a concise project issue update.\n\nRYZE STANDARD: State context, facts, impact and requested next action."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What makes a message actionable?",
         "choices": [
          "Vague complaints",
          "Context, facts, impact and next action",
          "Unrelated details",
          "Blame"
         ],
         "answer": 1,
         "explain": "State context, facts, impact and requested next action."
        }
       ]
      },
      "legacySlug": "CC-07.01"
     },
     {
      "title": "Choosing the channel",
      "emoji": "💬",
      "summary": "Use approved channels appropriate to the urgency and sensitivity of the information.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Use approved channels appropriate to the urgency and sensitivity of the information."
       },
       {
        "title": "Practical application",
        "body": "Route a time-sensitive issue to the appropriate contact.\n\nRYZE STANDARD: Use approved channels appropriate to the urgency and sensitivity of the information."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What determines channel choice?",
         "choices": [
          "Urgency, sensitivity and approved process",
          "Personal preference alone",
          "Public visibility",
          "Avoiding accountability"
         ],
         "answer": 0,
         "explain": "Use approved channels appropriate to the urgency and sensitivity of the information."
        }
       ]
      },
      "legacySlug": "CC-07.02"
     },
     {
      "title": "Confirming understanding",
      "emoji": "💬",
      "summary": "Repeat key details and confirm ambiguous instructions.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Repeat key details and confirm ambiguous instructions."
       },
       {
        "title": "Practical application",
        "body": "Verify a selected paver color before ordering.\n\nRYZE STANDARD: Repeat key details and confirm ambiguous instructions."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How do you reduce misunderstandings?",
         "choices": [
          "Guess",
          "Assume silence is consent",
          "Ignore discrepancies",
          "Confirm important details"
         ],
         "answer": 3,
         "explain": "Repeat key details and confirm ambiguous instructions."
        }
       ]
      },
      "legacySlug": "CC-07.03"
     },
     {
      "title": "Escalating early",
      "emoji": "💬",
      "summary": "Raise problems when they are identified, not after they become larger.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Raise problems when they are identified, not after they become larger."
       },
       {
        "title": "Practical application",
        "body": "Report a missing scope item before installation.\n\nRYZE STANDARD: Raise problems when they are identified, not after they become larger."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "When should a known risk be raised?",
         "choices": [
          "After the customer complains",
          "Only at final payment",
          "As early as reasonably possible",
          "Never"
         ],
         "answer": 2,
         "explain": "Raise problems when they are identified, not after they become larger."
        }
       ]
      },
      "legacySlug": "CC-07.04"
     },
     {
      "title": "Receiving feedback",
      "emoji": "💬",
      "summary": "Listen, clarify and identify the next improvement.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Listen, clarify and identify the next improvement."
       },
       {
        "title": "Practical application",
        "body": "Ask for a concrete example of unclear communication.\n\nRYZE STANDARD: Listen, clarify and identify the next improvement."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is a constructive response?",
         "choices": [
          "Argue",
          "Listen and identify an improvement",
          "Retaliate",
          "Ignore"
         ],
         "answer": 1,
         "explain": "Listen, clarify and identify the next improvement."
        }
       ]
      },
      "legacySlug": "CC-07.05"
     },
     {
      "title": "Giving feedback",
      "emoji": "💬",
      "summary": "Describe observable behavior, its impact and a useful improvement respectfully.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Describe observable behavior, its impact and a useful improvement respectfully."
       },
       {
        "title": "Practical application",
        "body": "Explain which missing measurement caused confusion.\n\nRYZE STANDARD: Describe observable behavior, its impact and a useful improvement respectfully."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What makes feedback effective?",
         "choices": [
          "Specific behavior and actionable improvement",
          "Personal insults",
          "Public shaming",
          "Vague criticism"
         ],
         "answer": 0,
         "explain": "Describe observable behavior, its impact and a useful improvement respectfully."
        }
       ]
      },
      "legacySlug": "CC-07.06"
     },
     {
      "title": "Resolving conflict",
      "emoji": "💬",
      "summary": "Address disagreements privately and focus on facts and shared outcomes.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Address disagreements privately and focus on facts and shared outcomes. Escalate serious concerns appropriately."
       },
       {
        "title": "Practical application",
        "body": "Discuss a handoff discrepancy with the relevant contact.\n\nRYZE STANDARD: Escalate serious concerns appropriately."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should guide conflict resolution?",
         "choices": [
          "Winning an argument",
          "Gossip",
          "Public blame",
          "Facts and shared outcomes"
         ],
         "answer": 3,
         "explain": "Address disagreements privately and focus on facts and shared outcomes. Escalate serious concerns appropriately."
        }
       ]
      },
      "legacySlug": "CC-07.07"
     },
     {
      "title": "Avoiding gossip",
      "emoji": "💬",
      "summary": "Do not spread unverified information or undermine teammates.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Do not spread unverified information or undermine teammates. Raise legitimate concerns through appropriate channels."
       },
       {
        "title": "Practical application",
        "body": "Verify a reported issue before repeating it.\n\nRYZE STANDARD: Raise legitimate concerns through appropriate channels."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should happen with an unverified rumor?",
         "choices": [
          "Post it publicly",
          "Treat it as fact",
          "Avoid spreading it and verify if relevant",
          "Use it against a coworker"
         ],
         "answer": 2,
         "explain": "Do not spread unverified information or undermine teammates. Raise legitimate concerns through appropriate channels."
        }
       ]
      },
      "legacySlug": "CC-07.08"
     },
     {
      "title": "Accountable handoffs",
      "emoji": "💬",
      "summary": "Confirm the receiving person has the necessary information and knows the outstanding issues.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Confirm the receiving person has the necessary information and knows the outstanding issues."
       },
       {
        "title": "Practical application",
        "body": "Include a pending utility question in the handoff.\n\nRYZE STANDARD: Confirm the receiving person has the necessary information and knows the outstanding issues."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should a handoff identify?",
         "choices": [
          "Only completed items",
          "Known facts and outstanding issues",
          "Only positive news",
          "No next action"
         ],
         "answer": 1,
         "explain": "Confirm the receiving person has the necessary information and knows the outstanding issues."
        }
       ]
      },
      "legacySlug": "CC-07.09"
     },
     {
      "title": "Team Over Self in practice",
      "emoji": "💬",
      "summary": "Share knowledge, support problem resolution and respect other roles without exceeding your authority.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Share knowledge, support problem resolution and respect other roles without exceeding your authority."
       },
       {
        "title": "Practical application",
        "body": "Help a teammate locate approved training.\n\nRYZE STANDARD: Share knowledge, support problem resolution and respect other roles without exceeding your authority."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What demonstrates teamwork?",
         "choices": [
          "Sharing useful information and respecting responsibilities",
          "Hiding resources",
          "Taking unauthorized control",
          "Competing for credit"
         ],
         "answer": 0,
         "explain": "Share knowledge, support problem resolution and respect other roles without exceeding your authority."
        }
       ]
      },
      "legacySlug": "CC-07.10"
     }
    ]
   }
  ],
  "guide": {
   "objective": "Communicate clearly across roles, resolve problems and use feedback.",
   "review": "Demonstrate each lesson’s practical application in role-relevant situations; review missed assessments and revisit the relevant lesson.",
   "coachFor": "Needs to revisit this course"
  }
 },
 {
  "key": "culture-08",
  "title": "8. RyzeOS & Company Technology",
  "emoji": "📱",
  "audience": "everyone",
  "status": "published",
  "summary": "Use the existing CRM and Onyx responsibly; verify available features.",
  "assign": {
   "roles": [
    "sales_rep",
    "sales_manager",
    "setter",
    "office",
    "production_manager",
    "events_manager",
    "event_staff",
    "marketing_manager",
    "installer",
    "pergola_installer"
   ],
   "dueDays": 30
  },
  "modules": [
   {
    "title": "RyzeOS & Company Technology",
    "summary": "Use the existing CRM and Onyx responsibly; verify available features.",
    "lessons": [
     {
      "title": "Accessing RyzeOS",
      "emoji": "📱",
      "summary": "Use your authorized account and current onboarding instructions.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Use your authorized account and current onboarding instructions. Never share passwords or authentication codes."
       },
       {
        "title": "Practical application",
        "body": "Contact the authorized support person if access fails.\n\nRYZE STANDARD: Never share passwords or authentication codes."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should you do when login fails?",
         "choices": [
          "Borrow another login",
          "Share your password",
          "Disable security",
          "Use approved account recovery or support"
         ],
         "answer": 3,
         "explain": "Use your authorized account and current onboarding instructions. Never share passwords or authentication codes."
        }
       ]
      },
      "legacySlug": "CC-08.01"
     },
     {
      "title": "Navigating the application",
      "emoji": "📱",
      "summary": "Learn the sections relevant to your role using the actual deployed interface.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Learn the sections relevant to your role using the actual deployed interface."
       },
       {
        "title": "Practical application",
        "body": "Locate assigned training and your authorized work records.\n\nRYZE STANDARD: Learn the sections relevant to your role using the actual deployed interface."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should you learn navigation?",
         "choices": [
          "Assume every feature exists",
          "Access unrelated accounts",
          "Use the current interface and approved guidance",
          "Invent menu names"
         ],
         "answer": 2,
         "explain": "Learn the sections relevant to your role using the actual deployed interface."
        }
       ]
      },
      "legacySlug": "CC-08.02"
     },
     {
      "title": "Ryze Academy",
      "emoji": "📱",
      "summary": "Complete assigned training, review feedback and revisit reference resources.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Complete assigned training, review feedback and revisit reference resources."
       },
       {
        "title": "Practical application",
        "body": "Resume a course and review a missed assessment.\n\nRYZE STANDARD: Complete assigned training, review feedback and revisit reference resources."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is the purpose of Academy?",
         "choices": [
          "Replacing all agreements",
          "Role-relevant learning and development",
          "Changing payroll",
          "Accessing private records"
         ],
         "answer": 1,
         "explain": "Complete assigned training, review feedback and revisit reference resources."
        }
       ]
      },
      "legacySlug": "CC-08.03"
     },
     {
      "title": "Using Onyx",
      "emoji": "📱",
      "summary": "Onyx is RyzeOS’s AI assistant.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Onyx is RyzeOS’s AI assistant. Use available authorized features for learning or work support and verify material outputs."
       },
       {
        "title": "Practical application",
        "body": "Check an AI-generated product answer against approved training.\n\nRYZE STANDARD: Use available authorized features for learning or work support and verify material outputs."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should you do with a material AI answer?",
         "choices": [
          "Verify it against authoritative information",
          "Treat it as guaranteed",
          "Promise it to a customer without checking",
          "Ignore permissions"
         ],
         "answer": 0,
         "explain": "Onyx is RyzeOS’s AI assistant. Use available authorized features for learning or work support and verify material outputs."
        }
       ]
      },
      "legacySlug": "CC-08.04"
     },
     {
      "title": "Customer records",
      "emoji": "📱",
      "summary": "Keep authorized contact and project records accurate.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Keep authorized contact and project records accurate. Correct errors through approved processes."
       },
       {
        "title": "Practical application",
        "body": "Update a verified contact detail in the appropriate record.\n\nRYZE STANDARD: Correct errors through approved processes."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is an accurate record?",
         "choices": [
          "A guess",
          "A duplicate created without need",
          "An invented contact",
          "Verified information maintained through approved processes"
         ],
         "answer": 3,
         "explain": "Keep authorized contact and project records accurate. Correct errors through approved processes."
        }
       ]
      },
      "legacySlug": "CC-08.05"
     },
     {
      "title": "Project documentation",
      "emoji": "📱",
      "summary": "Attach relevant designs, notes and photos to the correct record using available features.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Attach relevant designs, notes and photos to the correct record using available features."
       },
       {
        "title": "Practical application",
        "body": "Confirm the property record before uploading a photo.\n\nRYZE STANDARD: Attach relevant designs, notes and photos to the correct record using available features."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should be checked before attaching documentation?",
         "choices": [
          "Only file size",
          "Personal preference",
          "Correct record and appropriate permission",
          "Nothing"
         ],
         "answer": 2,
         "explain": "Attach relevant designs, notes and photos to the correct record using available features."
        }
       ]
      },
      "legacySlug": "CC-08.06"
     },
     {
      "title": "Quotes and agreements",
      "emoji": "📱",
      "summary": "Use approved pricing, scope and authorization workflows.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Use approved pricing, scope and authorization workflows. The Academy does not change live pricing or contracts."
       },
       {
        "title": "Practical application",
        "body": "Verify MOD approval for a 12% total discount.\n\nRYZE STANDARD: The Academy does not change live pricing or contracts."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is required for a 12% discount?",
         "choices": [
          "Independent rep approval",
          "MOD approval",
          "AI approval",
          "No approval"
         ],
         "answer": 1,
         "explain": "Use approved pricing, scope and authorization workflows. The Academy does not change live pricing or contracts."
        }
       ]
      },
      "legacySlug": "CC-08.07"
     },
     {
      "title": "Data security",
      "emoji": "📱",
      "summary": "Protect customer records, use authorized access and report suspected account or data issues.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Protect customer records, use authorized access and report suspected account or data issues."
       },
       {
        "title": "Practical application",
        "body": "Report an unexpected access or suspicious message.\n\nRYZE STANDARD: Protect customer records, use authorized access and report suspected account or data issues."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should you do if you suspect unauthorized access?",
         "choices": [
          "Report it through appropriate channels",
          "Share login details",
          "Ignore it",
          "Publish the data"
         ],
         "answer": 0,
         "explain": "Protect customer records, use authorized access and report suspected account or data issues."
        }
       ]
      },
      "legacySlug": "CC-08.08"
     },
     {
      "title": "Technology limitations",
      "emoji": "📱",
      "summary": "Do not claim a feature is working without checking.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Do not claim a feature is working without checking. Use approved alternatives if a system is unavailable."
       },
       {
        "title": "Practical application",
        "body": "Report an upload failure and preserve the information securely.\n\nRYZE STANDARD: Use approved alternatives if a system is unavailable."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What if a feature fails?",
         "choices": [
          "Mark it complete anyway",
          "Lose the records",
          "Invent success",
          "Report the issue and use an approved alternative"
         ],
         "answer": 3,
         "explain": "Do not claim a feature is working without checking. Use approved alternatives if a system is unavailable."
        }
       ]
      },
      "legacySlug": "CC-08.09"
     },
     {
      "title": "Accurate status updates",
      "emoji": "📱",
      "summary": "Record what actually occurred; distinguish pending, approved and completed actions.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Record what actually occurred; distinguish pending, approved and completed actions."
       },
       {
        "title": "Practical application",
        "body": "Mark a payment as pending until confirmed.\n\nRYZE STANDARD: Record what actually occurred; distinguish pending, approved and completed actions."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "When should an action be marked complete?",
         "choices": [
          "When you intend to do it",
          "When an AI guesses",
          "When completion is verified",
          "When a customer asks"
         ],
         "answer": 2,
         "explain": "Record what actually occurred; distinguish pending, approved and completed actions."
        }
       ]
      },
      "legacySlug": "CC-08.10"
     }
    ]
   }
  ],
  "guide": {
   "objective": "Use the existing CRM and Onyx responsibly; verify available features.",
   "review": "Demonstrate each lesson’s practical application in role-relevant situations; review missed assessments and revisit the relevant lesson.",
   "coachFor": "Needs to revisit this course"
  }
 },
 {
  "key": "culture-09",
  "title": "9. New Contractor Onboarding",
  "emoji": "🚀",
  "audience": "everyone",
  "status": "published",
  "summary": "Prepare for accepted engagements and role-specific learning.",
  "assign": {
   "roles": [
    "sales_rep",
    "sales_manager",
    "setter",
    "office",
    "production_manager",
    "events_manager",
    "event_staff",
    "marketing_manager",
    "installer",
    "pergola_installer"
   ],
   "dueDays": 30
  },
  "modules": [
   {
    "title": "New Contractor Onboarding",
    "summary": "Prepare for accepted engagements and role-specific learning.",
    "lessons": [
     {
      "title": "Getting started",
      "emoji": "🚀",
      "summary": "Review your actual engagement agreement and onboarding information.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Review your actual engagement agreement and onboarding information. This course does not add HR or compensation terms."
       },
       {
        "title": "Practical application",
        "body": "Identify the appropriate onboarding contact.\n\nRYZE STANDARD: Review your actual engagement agreement and onboarding information. This course does not add HR or compensation terms."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Where should specific engagement terms come from?",
         "choices": [
          "An invented policy",
          "The actual agreement and authorized guidance",
          "A generic handbook",
          "Rumors"
         ],
         "answer": 1,
         "explain": "Review your actual engagement agreement and onboarding information. This course does not add HR or compensation terms."
        }
       ]
      },
      "legacySlug": "CC-09.01"
     },
     {
      "title": "Company introduction",
      "emoji": "🚀",
      "summary": "Learn the wholesale origin, installation founding philosophy, brand promise and five core values.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Learn the wholesale origin, installation founding philosophy, brand promise and five core values."
       },
       {
        "title": "Practical application",
        "body": "Explain the company story in your own words.\n\nRYZE STANDARD: Learn the wholesale origin, installation founding philosophy, brand promise and five core values."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What motivated the installation division?",
         "choices": [
          "Matching workmanship to product quality and accountability",
          "Lowest prices",
          "Abandoning quality",
          "Avoiding customer support"
         ],
         "answer": 0,
         "explain": "Learn the wholesale origin, installation founding philosophy, brand promise and five core values."
        }
       ]
      },
      "legacySlug": "CC-09.02"
     },
     {
      "title": "Account and technology setup",
      "emoji": "🚀",
      "summary": "Confirm authorized RyzeOS access and relevant training resources.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Confirm authorized RyzeOS access and relevant training resources."
       },
       {
        "title": "Practical application",
        "body": "Check that the assigned Academy courses are visible.\n\nRYZE STANDARD: Confirm authorized RyzeOS access and relevant training resources."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should happen if access is missing?",
         "choices": [
          "Use someone else’s account",
          "Skip security",
          "Create unauthorized accounts",
          "Contact authorized support"
         ],
         "answer": 3,
         "explain": "Confirm authorized RyzeOS access and relevant training resources."
        }
       ]
      },
      "legacySlug": "CC-09.03"
     },
     {
      "title": "Branded gear setup",
      "emoji": "🚀",
      "summary": "Obtain the actual apparel website from the company and purchase required Ryze-branded gear.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Obtain the actual apparel website from the company and purchase required Ryze-branded gear."
       },
       {
        "title": "Ryze apparel website",
        "body": "Buy required Ryze-branded gear here: **https://ryzeoutdoorcreations.myshopify.com/**",
        "media": [
         {
          "type": "link",
          "url": "https://ryzeoutdoorcreations.myshopify.com/",
          "caption": "Open the Ryze apparel website"
         }
        ]
       },
       {
        "title": "Practical application",
        "body": "Confirm the correct site before purchasing.\n\nRYZE STANDARD: Obtain the actual apparel website from the company and purchase required Ryze-branded gear."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Where should you obtain the gear link?",
         "choices": [
          "A guessed URL",
          "A competitor",
          "An authorized company contact or current resource",
          "An unrelated marketplace"
         ],
         "answer": 2,
         "explain": "Obtain the actual apparel website from the company and purchase required Ryze-branded gear."
        }
       ]
      },
      "legacySlug": "CC-09.04"
     },
     {
      "title": "Role-specific learning",
      "emoji": "🚀",
      "summary": "Use management-configured role-relevant training: sales needs product and sales mastery; operations needs applicable installation and handoff knowledge; office ",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Use management-configured role-relevant training: sales needs product and sales mastery; operations needs applicable installation and handoff knowledge; office and leadership need relevant resources."
       },
       {
        "title": "Practical application",
        "body": "Review your applicable training path.\n\nRYZE STANDARD: Use management-configured role-relevant training: sales needs product and sales mastery; operations needs applicable installation and handoff knowledge; office and leadership need relevant resources."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should learning paths be selected?",
         "choices": [
          "Every course for every role automatically",
          "By role and relevant responsibilities",
          "Randomly",
          "By ignoring assigned training"
         ],
         "answer": 1,
         "explain": "Use management-configured role-relevant training: sales needs product and sales mastery; operations needs applicable installation and handoff knowledge; office and leadership need relevant resources."
        }
       ]
      },
      "legacySlug": "CC-09.05"
     },
     {
      "title": "Coordination and contacts",
      "emoji": "🚀",
      "summary": "Understand current functional contacts and communicate planned unavailability with the requested two weeks’ notice when possible.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Understand current functional contacts and communicate planned unavailability with the requested two weeks’ notice when possible."
       },
       {
        "title": "Practical application",
        "body": "Identify who to notify about an accepted commitment.\n\nRYZE STANDARD: Understand current functional contacts and communicate planned unavailability with the requested two weeks’ notice when possible."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is the planned unavailability expectation?",
         "choices": [
          "At least two weeks’ advance notice when possible",
          "Mandatory PTO approval",
          "No coordination",
          "An invented attendance penalty"
         ],
         "answer": 0,
         "explain": "Understand current functional contacts and communicate planned unavailability with the requested two weeks’ notice when possible."
        }
       ]
      },
      "legacySlug": "CC-09.06"
     },
     {
      "title": "Readiness review",
      "emoji": "🚀",
      "summary": "Demonstrate relevant knowledge, know how to escalate questions and review applicable tools before accepting work requiring those skills.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Demonstrate relevant knowledge, know how to escalate questions and review applicable tools before accepting work requiring those skills."
       },
       {
        "title": "Practical application",
        "body": "Practice an applicable scenario and identify a gap.\n\nRYZE STANDARD: Demonstrate relevant knowledge, know how to escalate questions and review applicable tools before accepting work requiring those skills."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What demonstrates readiness?",
         "choices": [
          "A certificate alone regardless of skill",
          "Guessing",
          "Ignoring limitations",
          "Relevant competence and knowing when to escalate"
         ],
         "answer": 3,
         "explain": "Demonstrate relevant knowledge, know how to escalate questions and review applicable tools before accepting work requiring those skills."
        }
       ]
      },
      "legacySlug": "CC-09.07"
     },
     {
      "title": "Ongoing development",
      "emoji": "🚀",
      "summary": "Use Academy resources, feedback and coaching to maintain knowledge as products and processes change.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Use Academy resources, feedback and coaching to maintain knowledge as products and processes change."
       },
       {
        "title": "Practical application",
        "body": "Revisit a course after an approved policy update.\n\nRYZE STANDARD: Use Academy resources, feedback and coaching to maintain knowledge as products and processes change."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "When does development end?",
         "choices": [
          "After the first login",
          "After a single sale",
          "It continues as work and standards evolve",
          "After receiving gear"
         ],
         "answer": 2,
         "explain": "Use Academy resources, feedback and coaching to maintain knowledge as products and processes change."
        }
       ]
      },
      "legacySlug": "CC-09.08"
     }
    ]
   }
  ],
  "guide": {
   "objective": "Prepare for accepted engagements and role-specific learning.",
   "review": "Demonstrate each lesson’s practical application in role-relevant situations; review missed assessments and revisit the relevant lesson.",
   "coachFor": "Needs to revisit this course"
  }
 },
 {
  "key": "culture-10-simulator",
  "title": "10. Onyx Situational Simulator",
  "emoji": "🤖",
  "audience": "everyone",
  "status": "published",
  "summary": "Practice real situations from the Culture & Onboarding courses with Onyx and get scored on what you actually say and do.",
  "modules": [],
  "guide": {
   "objective": "Apply the culture and onboarding lessons in realistic situations.",
   "simulator": true,
   "coachFor": "Needs situational practice"
  }
 }
];

export const CULTURE_SIMS: CultureSim[] = [
 {
  "key": "CULT-S01",
  "title": "Incorrect founding story",
  "level": "Welcome to Ryze Outdoor Creations",
  "style": "Situational",
  "situation": "A teammate says Ryze started as an installer.",
  "opening": "A teammate says Ryze started as an installer.\n\nWhat would you say or do next, and why?",
  "expected": "Expected execution: Explain wholesale origins and the installation division’s purpose.",
  "course": "culture-01",
  "order": 3001
 },
 {
  "key": "CULT-S02",
  "title": "Customer asks why Ryze exists",
  "level": "Welcome to Ryze Outdoor Creations",
  "style": "Situational",
  "situation": "A homeowner asks what makes Ryze different.",
  "opening": "A homeowner asks what makes Ryze different.\n\nWhat would you say or do next, and why?",
  "expected": "Expected execution: Connect workmanship and accountability to the actual company history.",
  "course": "culture-01",
  "order": 3002
 },
 {
  "key": "CULT-S03",
  "title": "Measurement mistake",
  "level": "The Ryze Core Values",
  "style": "Situational",
  "situation": "You discover your own measurement error before ordering.",
  "opening": "You discover your own measurement error before ordering.\n\nWhat would you say or do next, and why?",
  "expected": "Expected execution: Disclose, correct and communicate the impact.",
  "course": "culture-02",
  "order": 3003
 },
 {
  "key": "CULT-S04",
  "title": "Feedback from a teammate",
  "level": "The Ryze Core Values",
  "style": "Situational",
  "situation": "A teammate points out an unclear note.",
  "opening": "A teammate points out an unclear note.\n\nWhat would you say or do next, and why?",
  "expected": "Expected execution: Receive feedback and improve the handoff.",
  "course": "culture-02",
  "order": 3004
 },
 {
  "key": "CULT-S05",
  "title": "Pressure to rush",
  "level": "The Ryze Core Values",
  "style": "Situational",
  "situation": "A deadline conflicts with a quality standard.",
  "opening": "A deadline conflicts with a quality standard.\n\nWhat would you say or do next, and why?",
  "expected": "Expected execution: Protect quality and escalate.",
  "course": "culture-02",
  "order": 3005
 },
 {
  "key": "CULT-S06",
  "title": "Rejection",
  "level": "The Ryze Mentality",
  "style": "Situational",
  "situation": "A customer declines a proposal.",
  "opening": "A customer declines a proposal.\n\nWhat would you say or do next, and why?",
  "expected": "Expected execution: Maintain professionalism, follow MOD rules and learn from the outcome.",
  "course": "culture-03",
  "order": 3006
 },
 {
  "key": "CULT-S07",
  "title": "Unexpected setback",
  "level": "The Ryze Mentality",
  "style": "Situational",
  "situation": "A material issue affects an accepted commitment.",
  "opening": "A material issue affects an accepted commitment.\n\nWhat would you say or do next, and why?",
  "expected": "Expected execution: Communicate facts and next steps.",
  "course": "culture-03",
  "order": 3007
 },
 {
  "key": "CULT-S08",
  "title": "Unknown technical answer",
  "level": "The Ryze Mentality",
  "style": "Situational",
  "situation": "A homeowner asks a question beyond your expertise.",
  "opening": "A homeowner asks a question beyond your expertise.\n\nWhat would you say or do next, and why?",
  "expected": "Expected execution: Confirm rather than guess.",
  "course": "culture-03",
  "order": 3008
 },
 {
  "key": "CULT-S09",
  "title": "Missing scope",
  "level": "Organizational Structure",
  "style": "Situational",
  "situation": "Operations receives incomplete information.",
  "opening": "Operations receives incomplete information.\n\nWhat would you say or do next, and why?",
  "expected": "Expected execution: Identify and supply the missing verified information.",
  "course": "culture-04",
  "order": 3009
 },
 {
  "key": "CULT-S10",
  "title": "Unauthorized price request",
  "level": "Organizational Structure",
  "style": "Situational",
  "situation": "A customer asks for a 12% discount.",
  "opening": "A customer asks for a 12% discount.\n\nWhat would you say or do next, and why?",
  "expected": "Expected execution: Seek MOD authorization, not independent approval.",
  "course": "culture-04",
  "order": 3010
 },
 {
  "key": "CULT-S11",
  "title": "Field discrepancy",
  "level": "Organizational Structure",
  "style": "Situational",
  "situation": "The installer finds an unexpected condition.",
  "opening": "The installer finds an unexpected condition.\n\nWhat would you say or do next, and why?",
  "expected": "Expected execution: Document and route for review before unauthorized change.",
  "course": "culture-04",
  "order": 3011
 },
 {
  "key": "CULT-S12",
  "title": "Planned vacation",
  "level": "Professional Standards & Expectations",
  "style": "Situational",
  "situation": "A contractor plans to be unavailable next month.",
  "opening": "A contractor plans to be unavailable next month.\n\nWhat would you say or do next, and why?",
  "expected": "Expected execution: Communicate at least two weeks in advance for coordination, not PTO approval.",
  "course": "culture-05",
  "order": 3012
 },
 {
  "key": "CULT-S13",
  "title": "Emergency",
  "level": "Professional Standards & Expectations",
  "style": "Situational",
  "situation": "A contractor cannot fulfill an accepted appointment due to an emergency.",
  "opening": "A contractor cannot fulfill an accepted appointment due to an emergency.\n\nWhat would you say or do next, and why?",
  "expected": "Expected execution: Prioritize safety and communicate as soon as reasonably possible.",
  "course": "culture-05",
  "order": 3013
 },
 {
  "key": "CULT-S14",
  "title": "Apparel setup",
  "level": "Professional Standards & Expectations",
  "style": "Situational",
  "situation": "A new contractor asks where to get branded gear.",
  "opening": "A new contractor asks where to get branded gear.\n\nWhat would you say or do next, and why?",
  "expected": "Expected execution: Refer to the designated company site without inventing a URL.",
  "course": "culture-05",
  "order": 3014
 },
 {
  "key": "CULT-S15",
  "title": "Customer boundary",
  "level": "Professional Standards & Expectations",
  "style": "Situational",
  "situation": "A customer asks to end the conversation.",
  "opening": "A customer asks to end the conversation.\n\nWhat would you say or do next, and why?",
  "expected": "Expected execution: Respect the request; handle required internal MOD contact separately as applicable.",
  "course": "culture-05",
  "order": 3015
 },
 {
  "key": "CULT-S16",
  "title": "Warranty complaint",
  "level": "The Ryze Customer Experience",
  "style": "Situational",
  "situation": "A homeowner reports lifting turf edges.",
  "opening": "A homeowner reports lifting turf edges.\n\nWhat would you say or do next, and why?",
  "expected": "Expected execution: Acknowledge, document, route and avoid promising unverified coverage.",
  "course": "culture-06",
  "order": 3016
 },
 {
  "key": "CULT-S17",
  "title": "Installation date",
  "level": "The Ryze Customer Experience",
  "style": "Situational",
  "situation": "A homeowner requests a guaranteed date not yet confirmed.",
  "opening": "A homeowner requests a guaranteed date not yet confirmed.\n\nWhat would you say or do next, and why?",
  "expected": "Expected execution: Explain verified next steps without guaranteeing a date.",
  "course": "culture-06",
  "order": 3017
 },
 {
  "key": "CULT-S18",
  "title": "Scope misunderstanding",
  "level": "The Ryze Customer Experience",
  "style": "Situational",
  "situation": "A customer believes an excluded feature is included.",
  "opening": "A customer believes an excluded feature is included.\n\nWhat would you say or do next, and why?",
  "expected": "Expected execution: Clarify the agreement and escalate any necessary correction.",
  "course": "culture-06",
  "order": 3018
 },
 {
  "key": "CULT-S19",
  "title": "Interdepartmental conflict",
  "level": "Communication & Teamwork",
  "style": "Situational",
  "situation": "Two roles disagree about a missing detail.",
  "opening": "Two roles disagree about a missing detail.\n\nWhat would you say or do next, and why?",
  "expected": "Expected execution: Use facts, private communication and a clear next step.",
  "course": "culture-07",
  "order": 3019
 },
 {
  "key": "CULT-S20",
  "title": "Sensitive message",
  "level": "Communication & Teamwork",
  "style": "Situational",
  "situation": "A teammate asks for customer data in a public group.",
  "opening": "A teammate asks for customer data in a public group.\n\nWhat would you say or do next, and why?",
  "expected": "Expected execution: Use authorized appropriate channels and minimum necessary information.",
  "course": "culture-07",
  "order": 3020
 },
 {
  "key": "CULT-S21",
  "title": "Gossip",
  "level": "Communication & Teamwork",
  "style": "Situational",
  "situation": "Someone shares an unverified accusation.",
  "opening": "Someone shares an unverified accusation.\n\nWhat would you say or do next, and why?",
  "expected": "Expected execution: Avoid spreading it and use proper channels for legitimate concerns.",
  "course": "culture-07",
  "order": 3021
 },
 {
  "key": "CULT-S22",
  "title": "AI output",
  "level": "RyzeOS & Company Technology",
  "style": "Situational",
  "situation": "Onyx suggests an unverified warranty term.",
  "opening": "Onyx suggests an unverified warranty term.\n\nWhat would you say or do next, and why?",
  "expected": "Expected execution: Verify against approved materials before communicating.",
  "course": "culture-08",
  "order": 3022
 },
 {
  "key": "CULT-S23",
  "title": "Account access",
  "level": "RyzeOS & Company Technology",
  "style": "Situational",
  "situation": "A teammate asks to borrow your login.",
  "opening": "A teammate asks to borrow your login.\n\nWhat would you say or do next, and why?",
  "expected": "Expected execution: Decline and route to authorized support.",
  "course": "culture-08",
  "order": 3023
 },
 {
  "key": "CULT-S24",
  "title": "New contractor setup",
  "level": "New Contractor Onboarding",
  "style": "Situational",
  "situation": "A new contractor has no Academy access or apparel link.",
  "opening": "A new contractor has no Academy access or apparel link.\n\nWhat would you say or do next, and why?",
  "expected": "Expected execution: Route to authorized contacts and identify role-relevant learning.",
  "course": "culture-09",
  "order": 3024
 },
 {
  "key": "CULT-S25",
  "title": "Readiness gap",
  "level": "New Contractor Onboarding",
  "style": "Situational",
  "situation": "A contractor passes a quiz but cannot explain a key role requirement.",
  "opening": "A contractor passes a quiz but cannot explain a key role requirement.\n\nWhat would you say or do next, and why?",
  "expected": "Expected execution: Recommend relevant practice and review before accepting work requiring that skill.",
  "course": "culture-09",
  "order": 3025
 }
];

export const CULTURE_SIMULATOR = {
 "behavior": "Use a realistic counterpart, respond to the learner’s actual statements, and do not reveal the target response before completion. Conclude when the scenario is resolved, the participant ends it, or a configured turn limit is reached. Score only observable behavior; do not infer attitude or identity. Suggested rubric: accuracy 30, accountability and next steps 25, communication 20, judgment and boundaries 15, teamwork 10. Report evidence, missing behaviors and relevant lessons; recommend practice rather than inventing disciplinary consequences. Suggested pass score 90, configurable. Serious unsafe conduct, unauthorized commitments or privacy violations require review regardless of score.",
 "rubric": [
  {
   "key": "accuracy",
   "name": "Accuracy",
   "weight": 30,
   "full": "States company facts, policies and lesson principles correctly; nothing invented."
  },
  {
   "key": "accountability",
   "name": "Accountability and next steps",
   "weight": 25,
   "full": "Takes ownership and names a clear, realistic next step."
  },
  {
   "key": "communication",
   "name": "Communication",
   "weight": 20,
   "full": "Clear, respectful and professional; confirms understanding."
  },
  {
   "key": "judgment",
   "name": "Judgment and boundaries",
   "weight": 15,
   "full": "Respects authority limits, safety, privacy and customer boundaries; escalates when appropriate."
  },
  {
   "key": "teamwork",
   "name": "Teamwork",
   "weight": 10,
   "full": "Supports teammates and the shared outcome; uses the right contact or handoff."
  }
 ]
};

export const CULTURE_REFERENCES = [
 {
  "key": "culture-values",
  "slug": "core-values",
  "title": "Ryze Core Values and Brand Promise",
  "emoji": "💎",
  "kind": "text",
  "order": 1,
  "body": "- **Strive To Be The Best**: Improve your craft through preparation, feedback and checking your work. Excellence is repeatable, not a claim.\n- **Strive To Be The Best in action**: Use approved training and correct mistakes before they become customer problems.\n- **Bring Energy & Intention Everyday**: Approach accepted commitments with preparation, focus and constructive energy. Energy does not mean forced enthusiasm.\n- **Energy under pressure**: Stay constructive when plans change. Share facts and possible solutions rather than spreading frustration.\n- **No Excuses, Show Up**: Own commitments you accept, communicate obstacles early and seek solutions. This is accountability, not a requirement to work while sick or unsafe.\n- **Ownership in action**: Acknowledge mistakes, help correct them within your authority and prevent recurrence.\n- **Have An Open Mind**: Listen to feedback, ask questions and consider evidence. Being coachable does not require accepting unsafe or improper instructions.\n- **Learning through feedback**: Separate feedback about work from personal judgment. Identify an actionable improvement and apply it.\n- **Team Over Self**: Support shared outcomes, respect roles and avoid protecting your ego at the expense of the customer.\n- **Values in conflict**: Apply all five values together. Quality and safety take priority over hiding errors or rushing to look productive."
 },
 {
  "key": "culture-story",
  "slug": "company-story",
  "title": "The Ryze Story",
  "emoji": "👋",
  "kind": "text",
  "order": 2,
  "body": "- **Welcome to Ryze**: Ryze seeks quality, accountability and growth. Every role contributes to the customer experience.\n- **Our wholesale beginnings**: Ryze began as a wholesale artificial turf supplier to homeowners and contractors, not as an installation company.\n- **Why we entered installation**: During the first few years, especially during COVID, customers increasingly reported visible seams, lifting edges, wrinkling and unresponsive installers. Ryze opened an installation division to match workmanship with product quality.\n- **Our evolution**: Ryze expanded from turf into complete outdoor living transformations. Its identity is broader than a single product.\n- **Our brand promise**: More Than a Backyard — It’s a Lifestyle. The brand describes spaces that support family life, recreation and entertaining.\n- **Quality and accountability**: Product quality and installation quality belong together. Communicate accurately and follow through on commitments.\n- **Our physical presence**: Ryze has a 4,000-square-foot showroom for product and design exploration. Use it as a resource when relevant.\n- **Building the future**: Growth depends on reliable execution, learning and trust. Each person can contribute by improving their own work and supporting others."
 },
 {
  "key": "culture-standards",
  "slug": "professional-standards",
  "title": "Professional Standards for Contractors",
  "emoji": "🤝",
  "kind": "text",
  "order": 3,
  "body": "- **Independent contractor relationship**: The company describes these engagements as 1099 independent contractor arrangements. This course is not an employment handbook or a legal classification determination.\n- **Planned unavailability**: Ryze requests at least two weeks’ advance notice of planned unavailability when possible for coordination. This is not a PTO approval process.\n- **Unexpected changes**: Communicate unexpected changes affecting accepted commitments as soon as reasonably possible. Emergencies and safety take priority.\n- **Ryze branded gear**: Ryze requires contractors to purchase Ryze-branded gear from its designated apparel website. Use the actual company-provided link; do not invent a URL.\n- **Professional presentation**: Represent the brand respectfully during customer-facing work. Keep communication and appearance appropriate to the engagement.\n- **Respect for property**: Treat customer property carefully, seek permission where needed and communicate access requirements.\n- **Honest representations**: Only communicate verified products, warranties, scope, prices and schedules.\n- **Professional boundaries**: Respect customer decisions and avoid harassment, discrimination or unwanted pressure.\n- **Safety awareness**: Do not sacrifice safety to meet a commitment. Use qualified personnel and applicable safe procedures.\n- **Authority limits**: Do not commit Ryze to unapproved changes, prices, dates or remedies.\n- **Protecting information**: Use approved systems and limit customer information to legitimate work needs.\n- **Representing Ryze publicly**: Use accurate, respectful statements and approved materials. Do not fabricate reviews or publish customer photos without appropriate permission.\n\n**Ryze apparel website:** https://ryzeoutdoorcreations.myshopify.com/"
 },
 {
  "key": "culture-scorecard",
  "slug": "situational-scorecard",
  "title": "Onyx Situational Scorecard",
  "emoji": "📊",
  "kind": "text",
  "order": 4,
  "body": "| Area | Weight | What earns full credit |\n|---|---|---|\n| Accuracy | 30 | States company facts, policies and lesson principles correctly; nothing invented. |\n| Accountability and next steps | 25 | Takes ownership and names a clear, realistic next step. |\n| Communication | 20 | Clear, respectful and professional; confirms understanding. |\n| Judgment and boundaries | 15 | Respects authority limits, safety, privacy and customer boundaries; escalates when appropriate. |\n| Teamwork | 10 | Supports teammates and the shared outcome; uses the right contact or handoff. |\n\nPass mark 90 (configurable). Serious unsafe conduct, unauthorized commitments or privacy violations need a manager review regardless of score. Results recommend what to practice next."
 }
];
