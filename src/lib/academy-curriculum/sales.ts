/**
 * Ryze 10-Step Sales Process (David, 2026-12-06). GENERATED from David's sales curriculum (every lesson, word track,
 * Ryze Standard, knowledge check, common mistakes, roleplay scenario and execution checklist comes from it).
 * Loaded once into the database by ensureSalesProgram() (src/lib/academy-seed.ts, setting academy.salesProgram =
 * SALES_VERSION); after that Owner/Admin edit everything in the app. Course keys, lesson keys (legacySlug
 * "sales10-01.01") and scenario/reference keys are stable, so loading twice never makes duplicates.
 * Quiz choices are in curriculum order with `answer` = the right one; the lesson page shuffles them for every learner.
 */
import type { SeedCourse } from "../academy-seed-content";
import type { CourseGuide } from "../academy-program";

export const SALES_VERSION = "2026-12-06";
export const SALES_PROGRAM = {
  key: "sales10",
  title: "Ryze 10-Step Sales Process",
  summary: "Master the complete Ryze sales process, from the moment you arrive at the customer's property through contract signing and the post-close experience. Learn how to build trust, establish value, design outdoor living spaces, overcome objections, and consistently earn the customer's business.",
  certificate: "Ryze 10-Step Sales Process Certification",
  values: ["Strive To Be The Best", "Bring Energy & Intention Everyday", "No Excuses, Show Up", "Have An Open Mind", "Team Over Self"],
  tagline: "More Than a Backyard — It's a Lifestyle.",
};

export type SalesCourse = SeedCourse & { guide: CourseGuide };
export type SalesScenario = { wordTrack: string; key: string; course: string; title: string; persona: string; focus: string; difficulty: number; objective: string; expected: string; mistakes: string[]; criteria: string[] };
export type SalesReference = { key: string; slug: string; title: string; emoji: string; kind: "text" | "discount_calculator"; body: string; order: number };

export const SALES_COURSES: SalesCourse[] = [
 {
  "key": "sales10-01-arrival",
  "title": "01. Arrival / Warm Up",
  "emoji": "🤝",
  "audience": "team",
  "status": "published",
  "summary": "Establish trust, build genuine rapport, demonstrate professionalism, and take control of the appointment before discussing the project.",
  "assign": {
   "roles": [
    "sales_rep",
    "sales_manager"
   ],
   "dueDays": 30
  },
  "modules": [
   {
    "title": "Arrival / Warm Up",
    "summary": "Establish trust, build genuine rapport, demonstrate professionalism, and take control of the appointment before discussing the project.",
    "lessons": [
     {
      "title": "First Impressions",
      "emoji": "🤝",
      "summary": "The appointment begins the moment you arrive at the customer's property.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "The appointment begins the moment you arrive at the customer's property. Show up on time, present yourself professionally, maintain positive energy, and respect the customer's home. Your appearance, attitude, body language, and confidence influence the customer's perception of Ryze.\n\nRYZE STANDARD: Show up with energy and intention."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "When does the sales appointment begin?",
         "choices": [
          "When pricing is presented",
          "The moment the representative arrives",
          "When measurements begin",
          "During the Company Story"
         ],
         "answer": 1,
         "explain": "The appointment begins the moment you arrive at the customer's property. Show up on time, present yourself professionally, maintain positive energy, and respect the customer's home."
        }
       ]
      },
      "legacySlug": "sales10-01.01"
     },
     {
      "title": "Professional Introduction",
      "emoji": "🤝",
      "summary": "Introduce yourself confidently, use the customer's name, identify Ryze Outdoor Creations, and establish a comfortable introduction.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Introduce yourself confidently, use the customer's name, identify Ryze Outdoor Creations, and establish a comfortable introduction."
       },
       {
        "title": "Word track",
        "body": "\"Hey, John! How's it going? I'm David with Ryze Outdoor Creations. It's great to finally meet you. How's your day going so far?\""
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should a professional introduction establish?",
         "choices": [
          "Pricing expectations",
          "Discount availability",
          "Identity, professionalism, and initial rapport",
          "Installation availability"
         ],
         "answer": 2,
         "explain": "Introduce yourself confidently, use the customer's name, identify Ryze Outdoor Creations, and establish a comfortable introduction."
        }
       ]
      },
      "legacySlug": "sales10-01.02"
     },
     {
      "title": "Building Genuine Rapport",
      "emoji": "🤝",
      "summary": "Build a personal connection before discussing construction.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Build a personal connection before discussing construction. Ask genuine questions about the customer's interests, family, hobbies, career, pets, or home. Be interested rather than trying to be interesting."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is the primary purpose of rapport?",
         "choices": [
          "Establishing genuine connection and trust",
          "Filling time",
          "Determining income",
          "Avoiding the sales presentation"
         ],
         "answer": 0,
         "explain": "Build a personal connection before discussing construction. Ask genuine questions about the customer's interests, family, hobbies, career, pets, or home."
        }
       ]
      },
      "legacySlug": "sales10-01.03"
     },
     {
      "title": "The FORD Method",
      "emoji": "🤝",
      "summary": "Use Family, Occupation, Recreation, and Dreams as conversational categories when appropriate.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Use Family, Occupation, Recreation, and Dreams as conversational categories when appropriate. Do not force personal questions or treat the conversation like an interview."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What does FORD stand for?",
         "choices": [
          "Financing, Options, Revenue, Design",
          "Features, Objections, Rapport, Discounts",
          "Family, Ownership, Revenue, Decisions",
          "Family, Occupation, Recreation, Dreams"
         ],
         "answer": 3,
         "explain": "Use Family, Occupation, Recreation, and Dreams as conversational categories when appropriate. Do not force personal questions or treat the conversation like an interview."
        }
       ]
      },
      "legacySlug": "sales10-01.04"
     },
     {
      "title": "Reading the Customer's Personality",
      "emoji": "🤝",
      "summary": "Adapt your communication style to the customer.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Adapt your communication style to the customer. Some customers are conversational, some analytical, some direct, and others reserved. Maintain your professionalism while adjusting your pace and communication."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should representatives communicate with different personalities?",
         "choices": [
          "Use the same delivery regardless of the customer",
          "Adapt their communication style while maintaining professionalism",
          "Avoid reserved customers",
          "Only focus on talkative customers"
         ],
         "answer": 1,
         "explain": "Adapt your communication style to the customer. Some customers are conversational, some analytical, some direct, and others reserved."
        }
       ]
      },
      "legacySlug": "sales10-01.05"
     },
     {
      "title": "Taking Professional Control",
      "emoji": "🤝",
      "summary": "Lead the appointment without becoming aggressive or controlling.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Lead the appointment without becoming aggressive or controlling. Customers rely on your expertise to guide them through the process."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What does taking control mean?",
         "choices": [
          "Interrupting the customer",
          "Ignoring their preferences",
          "Professionally guiding the appointment",
          "Demanding an immediate purchase"
         ],
         "answer": 2,
         "explain": "Lead the appointment without becoming aggressive or controlling. Customers rely on your expertise to guide them through the process."
        }
       ]
      },
      "legacySlug": "sales10-01.06"
     },
     {
      "title": "Don't Rush Into the Backyard",
      "emoji": "🤝",
      "summary": "Do not immediately begin measuring.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Do not immediately begin measuring. Establish rapport, communicate the agenda, and complete Power Questions before beginning the property inspection."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should happen before measurements?",
         "choices": [
          "Warm Up, Agenda, and Power Questions",
          "Contract Signing",
          "Pricing presentation",
          "MOD Call"
         ],
         "answer": 0,
         "explain": "Do not immediately begin measuring. Establish rapport, communicate the agenda, and complete Power Questions before beginning the property inspection."
        }
       ]
      },
      "legacySlug": "sales10-01.07"
     },
     {
      "title": "Active Listening",
      "emoji": "🤝",
      "summary": "Listen carefully, avoid interrupting, ask meaningful follow-up questions, and acknowledge what the customer communicates.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Listen carefully, avoid interrupting, ask meaningful follow-up questions, and acknowledge what the customer communicates."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What demonstrates active listening?",
         "choices": [
          "Talking over the customer",
          "Checking your phone",
          "Immediately changing the subject",
          "Listening and asking relevant follow-up questions"
         ],
         "answer": 3,
         "explain": "Listen carefully, avoid interrupting, ask meaningful follow-up questions, and acknowledge what the customer communicates."
        }
       ]
      },
      "legacySlug": "sales10-01.08"
     },
     {
      "title": "Establishing Trust",
      "emoji": "🤝",
      "summary": "Customers need to feel comfortable with the representative before trusting their recommendations.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Customers need to feel comfortable with the representative before trusting their recommendations. Demonstrate honesty, confidence, respect, and genuine interest."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What builds customer trust?",
         "choices": [
          "Offering immediate discounts",
          "Professionalism, honesty, and genuine interest",
          "Criticizing competitors",
          "Making exaggerated promises"
         ],
         "answer": 1,
         "explain": "Customers need to feel comfortable with the representative before trusting their recommendations. Demonstrate honesty, confidence, respect, and genuine interest."
        }
       ]
      },
      "legacySlug": "sales10-01.09"
     },
     {
      "title": "Transition Into the Agenda",
      "emoji": "🤝",
      "summary": "Once rapport has been established, professionally transition into the appointment agenda.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Once rapport has been established, professionally transition into the appointment agenda."
       },
       {
        "title": "Word track",
        "body": "\"I'm excited to see what we can do with your backyard. Before we get started, let me quickly explain how our appointments work and what we're going to accomplish together today.\""
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What follows Arrival / Warm Up?",
         "choices": [
          "Closing",
          "Measurements",
          "Agenda",
          "Company Story"
         ],
         "answer": 2,
         "explain": "Once rapport has been established, professionally transition into the appointment agenda."
        }
       ]
      },
      "legacySlug": "sales10-01.10"
     }
    ]
   }
  ],
  "guide": {
   "objective": "Establish trust, build genuine rapport, demonstrate professionalism, and take control of the appointment before discussing the project.",
   "standard": "Build the relationship before trying to sell the project.",
   "mistakes": [
    "Low energy",
    "Unprofessional appearance",
    "Rushing into the backyard",
    "Discussing price prematurely",
    "Forced small talk",
    "Excessive personal storytelling",
    "Interrupting",
    "Checking your phone",
    "Skipping the agenda"
   ],
   "checklist": [
    "Professional introduction",
    "positive energy",
    "genuine rapport",
    "appropriate non-project questions",
    "active listening",
    "professional control",
    "transition into Agenda"
   ],
   "coachFor": "Weak rapport or first impression"
  }
 },
 {
  "key": "sales10-02-agenda",
  "title": "02. Agenda",
  "emoji": "🗓️",
  "audience": "team",
  "status": "published",
  "summary": "Establish the appointment structure, communicate expectations, and introduce the opportunity for a same-day purchasing decision.",
  "assign": {
   "roles": [
    "sales_rep",
    "sales_manager"
   ],
   "dueDays": 30
  },
  "modules": [
   {
    "title": "Agenda",
    "summary": "Establish the appointment structure, communicate expectations, and introduce the opportunity for a same-day purchasing decision.",
    "lessons": [
     {
      "title": "Purpose of the Agenda",
      "emoji": "🗓️",
      "summary": "The agenda establishes professional control and explains the complete customer experience.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "The agenda establishes professional control and explains the complete customer experience. It prevents the appointment from becoming a measurement-and-estimate visit."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is the purpose of the agenda?",
         "choices": [
          "Establishing customer expectations and appointment structure",
          "Determining commission",
          "Presenting discounts",
          "Scheduling installation"
         ],
         "answer": 0,
         "explain": "The agenda establishes professional control and explains the complete customer experience. It prevents the appointment from becoming a measurement-and-estimate visit."
        }
       ]
      },
      "legacySlug": "sales10-02.01"
     },
     {
      "title": "Positioning Yourself as a Design Consultant",
      "emoji": "🗓️",
      "summary": "Ryze representatives are outdoor living design consultants.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Ryze representatives are outdoor living design consultants. We understand customer needs, design solutions, explain products, and guide purchasing decisions."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should a Ryze representative position themselves?",
         "choices": [
          "Material supplier",
          "Professional outdoor living design consultant",
          "Measurement technician",
          "Quote delivery representative"
         ],
         "answer": 1,
         "explain": "Ryze representatives are outdoor living design consultants. We understand customer needs, design solutions, explain products, and guide purchasing decisions."
        }
       ]
      },
      "legacySlug": "sales10-02.02"
     },
     {
      "title": "The Complete Ryze Agenda",
      "emoji": "🗓️",
      "summary": "Explain discovery, property inspection, measurements, design time, in-home presentation, company introduction, product demonstrations, warranties, and investmen",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Explain discovery, property inspection, measurements, design time, in-home presentation, company introduction, product demonstrations, warranties, and investment."
       },
       {
        "title": "Word track",
        "body": "\"Here's how our appointment is going to work today. First, I'm going to ask you guys a few questions so I can understand exactly what you're looking to accomplish.\n\nThen we'll head outside, walk the property together, discuss your ideas, and I'll take all the measurements I need.\n\nOnce I have everything, I'll spend about 15 to 20 minutes putting together your design. You're welcome to head back inside while I work on that.\n\nAfterward, we'll sit down inside, review the design, talk about Ryze, go over our products, installation methods, and warranties, and I'll show you exactly what your investment looks like.\n\nIf everything makes sense and we've put together exactly what you're looking for, we can get your project started today. Does that sound fair?\""
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should the agenda communicate?",
         "choices": [
          "Pricing only",
          "Measurements and an emailed estimate",
          "The complete consultation and purchasing opportunity",
          "Installation dates only"
         ],
         "answer": 2,
         "explain": "Explain discovery, property inspection, measurements, design time, in-home presentation, company introduction, product demonstrations, warranties, and investment."
        }
       ]
      },
      "legacySlug": "sales10-02.03"
     },
     {
      "title": "Establishing the In-Home Presentation",
      "emoji": "🗓️",
      "summary": "Set the expectation early that the design and product presentation will occur inside at the customer's table whenever possible.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Set the expectation early that the design and product presentation will occur inside at the customer's table whenever possible."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "When should the in-home presentation expectation be established?",
         "choices": [
          "During Closing",
          "After signing",
          "After installation",
          "During the Agenda"
         ],
         "answer": 3,
         "explain": "Set the expectation early that the design and product presentation will occur inside at the customer's table whenever possible."
        }
       ]
      },
      "legacySlug": "sales10-02.04"
     },
     {
      "title": "Establishing Same-Day Purchasing Expectations",
      "emoji": "🗓️",
      "summary": "Introduce the opportunity to move forward if the design, products, company, and investment meet the customer's expectations.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Introduce the opportunity to move forward if the design, products, company, and investment meet the customer's expectations."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Why establish a same-day purchasing opportunity?",
         "choices": [
          "To create clear expectations without surprising the customer",
          "To force a signature",
          "To eliminate discovery",
          "To avoid product education"
         ],
         "answer": 0,
         "explain": "Introduce the opportunity to move forward if the design, products, company, and investment meet the customer's expectations."
        }
       ]
      },
      "legacySlug": "sales10-02.05"
     },
     {
      "title": "Obtaining Customer Agreement",
      "emoji": "🗓️",
      "summary": "Ask the customer whether the proposed appointment structure works for them.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Ask the customer whether the proposed appointment structure works for them. Agreement to the agenda does not constitute agreement to purchase."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What follows delivery of the agenda?",
         "choices": [
          "An immediate discount",
          "Customer acknowledgment",
          "Payment collection",
          "Contract Signing"
         ],
         "answer": 1,
         "explain": "Ask the customer whether the proposed appointment structure works for them. Agreement to the agenda does not constitute agreement to purchase."
        }
       ]
      },
      "legacySlug": "sales10-02.06"
     },
     {
      "title": "Customers Who Only Want a Price",
      "emoji": "🗓️",
      "summary": "Explain why discovery, design, product selection, and installation requirements are necessary to provide accurate pricing.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Explain why discovery, design, product selection, and installation requirements are necessary to provide accurate pricing."
       },
       {
        "title": "Word track",
        "body": "\"I'll absolutely make sure you get pricing today. I also want to make sure we're pricing the right design and products rather than just throwing a number at you.\""
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should representatives respond to an estimate-only request?",
         "choices": [
          "Immediately leave",
          "Offer the lowest price",
          "Explain the value of the complete consultation",
          "Skip discovery"
         ],
         "answer": 2,
         "explain": "Explain why discovery, design, product selection, and installation requirements are necessary to provide accurate pricing."
        }
       ]
      },
      "legacySlug": "sales10-02.07"
     },
     {
      "title": "Customer Time Restrictions",
      "emoji": "🗓️",
      "summary": "Identify available appointment time and determine whether a professional consultation can be completed.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Identify available appointment time and determine whether a professional consultation can be completed. Respect the customer's schedule and arrange an alternative when necessary."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should happen when a customer has limited time?",
         "choices": [
          "Skip every step",
          "Rush through pricing",
          "Demand more time",
          "Establish the available time and determine how to proceed"
         ],
         "answer": 3,
         "explain": "Identify available appointment time and determine whether a professional consultation can be completed. Respect the customer's schedule and arrange an alternative when necessary."
        }
       ]
      },
      "legacySlug": "sales10-02.08"
     },
     {
      "title": "Delivering the Agenda Naturally",
      "emoji": "🗓️",
      "summary": "Understand the message instead of simply memorizing a script.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Understand the message instead of simply memorizing a script. Maintain confidence, appropriate eye contact, positive energy, and conversational delivery."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should the agenda be delivered?",
         "choices": [
          "Naturally and confidently",
          "As quickly as possible",
          "Without customer interaction",
          "By skipping key components"
         ],
         "answer": 0,
         "explain": "Understand the message instead of simply memorizing a script. Maintain confidence, appropriate eye contact, positive energy, and conversational delivery."
        }
       ]
      },
      "legacySlug": "sales10-02.09"
     },
     {
      "title": "Transition Into Power Questions",
      "emoji": "🗓️",
      "summary": "Once the customer understands the agenda, begin discovery.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Once the customer understands the agenda, begin discovery."
       },
       {
        "title": "Word track",
        "body": "\"Awesome. Before we head outside, let me ask you guys a few questions so I can make sure we're designing the right backyard for you.\""
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What follows the Agenda?",
         "choices": [
          "Contract Signing",
          "Power Questions",
          "Closing",
          "MOD Call"
         ],
         "answer": 1,
         "explain": "Once the customer understands the agenda, begin discovery."
        }
       ]
      },
      "legacySlug": "sales10-02.10"
     }
    ]
   }
  ],
  "guide": {
   "objective": "Establish the appointment structure, communicate expectations, and introduce the opportunity for a same-day purchasing decision.",
   "standard": "If you don't establish the process at the beginning, you risk losing control of it throughout the appointment.",
   "mistakes": [
    "Skipping the agenda",
    "Failing to establish a sit-down presentation",
    "Avoiding purchasing expectations",
    "Sounding robotic",
    "Failing to obtain acknowledgment",
    "Allowing the appointment to become an estimate-only visit"
   ],
   "checklist": [
    "Clear agenda",
    "discovery explained",
    "walkthrough explained",
    "design time explained",
    "in-home presentation established",
    "products and pricing explained",
    "same-day opportunity introduced",
    "customer acknowledgment",
    "transition into Power Questions"
   ],
   "coachFor": "Losing control of the appointment (no agenda)"
  }
 },
 {
  "key": "sales10-03-power-questions",
  "title": "03. Power Questions",
  "emoji": "❓",
  "audience": "team",
  "status": "published",
  "summary": "Understand the customer's motivations, problems, lifestyle, expectations, and purchasing considerations before designing their project.",
  "assign": {
   "roles": [
    "sales_rep",
    "sales_manager"
   ],
   "dueDays": 30
  },
  "modules": [
   {
    "title": "Power Questions",
    "summary": "Understand the customer's motivations, problems, lifestyle, expectations, and purchasing considerations before designing their project.",
    "lessons": [
     {
      "title": "Purpose of Power Questions",
      "emoji": "❓",
      "summary": "Discovery is about understanding why the customer wants the project, not simply what they want installed.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Discovery is about understanding why the customer wants the project, not simply what they want installed."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is the purpose of Power Questions?",
         "choices": [
          "Calculate material quantities",
          "Determine commissions",
          "Uncover customer needs and motivations",
          "Shorten the appointment"
         ],
         "answer": 2,
         "explain": "Discovery is about understanding why the customer wants the project, not simply what they want installed."
        }
       ]
      },
      "legacySlug": "sales10-03.01"
     },
     {
      "title": "Understanding the Customer's Why",
      "emoji": "❓",
      "summary": "Ask why the project is important, what motivated them to start, and what completing it would mean for their family.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Ask why the project is important, what motivated them to start, and what completing it would mean for their family."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Why understand the customer's motivation?",
         "choices": [
          "To skip measurements",
          "To calculate discounts",
          "To determine creditworthiness",
          "To personalize the design and presentation"
         ],
         "answer": 3,
         "explain": "Ask why the project is important, what motivated them to start, and what completing it would mean for their family."
        }
       ]
      },
      "legacySlug": "sales10-03.02"
     },
     {
      "title": "Identifying Pain Points",
      "emoji": "❓",
      "summary": "Identify frustrations such as dirt, mud, maintenance, lack of shade, unusable space, and previous contractor problems.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Identify frustrations such as dirt, mud, maintenance, lack of shade, unusable space, and previous contractor problems."
       },
       {
        "title": "Word track",
        "body": "\"What's the biggest thing you dislike about your backyard right now?\""
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should follow identification of a pain point?",
         "choices": [
          "A recommendation that addresses it",
          "An immediate discount",
          "An unrelated product recommendation",
          "Contract Signing"
         ],
         "answer": 0,
         "explain": "Identify frustrations such as dirt, mud, maintenance, lack of shade, unusable space, and previous contractor problems."
        }
       ]
      },
      "legacySlug": "sales10-03.03"
     },
     {
      "title": "Uncovering the Customer's Vision",
      "emoji": "❓",
      "summary": "Understand how customers want to use their outdoor space, including entertaining, family activities, pets, relaxation, and recreation.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Understand how customers want to use their outdoor space, including entertaining, family activities, pets, relaxation, and recreation."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should influence the design?",
         "choices": [
          "The highest commission",
          "The customer's lifestyle and intended use",
          "The representative's personal preferences",
          "The previous customer's design"
         ],
         "answer": 1,
         "explain": "Understand how customers want to use their outdoor space, including entertaining, family activities, pets, relaxation, and recreation."
        }
       ]
      },
      "legacySlug": "sales10-03.04"
     },
     {
      "title": "Establishing Project Urgency",
      "emoji": "❓",
      "summary": "Understand why the customer wants the project now, their desired timeline, and any upcoming events.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Understand why the customer wants the project now, their desired timeline, and any upcoming events. Never manufacture false urgency or guarantee unauthorized dates."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Why establish urgency?",
         "choices": [
          "To pressure the customer",
          "To increase pricing",
          "To understand genuine customer timing and motivations",
          "To guarantee immediate installation"
         ],
         "answer": 2,
         "explain": "Understand why the customer wants the project now, their desired timeline, and any upcoming events. Never manufacture false urgency or guarantee unauthorized dates."
        }
       ]
      },
      "legacySlug": "sales10-03.05"
     },
     {
      "title": "Previous Contractor Experiences",
      "emoji": "❓",
      "summary": "Ask customers about previous contractor experiences and concerns.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Ask customers about previous contractor experiences and concerns. Use their answers to explain relevant Ryze standards without criticizing competitors."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should negative contractor experiences be addressed?",
         "choices": [
          "Criticize the previous installer",
          "Automatically discount",
          "Ignore them",
          "Explain how Ryze's actual procedures address those concerns"
         ],
         "answer": 3,
         "explain": "Ask customers about previous contractor experiences and concerns. Use their answers to explain relevant Ryze standards without criticizing competitors."
        }
       ]
      },
      "legacySlug": "sales10-03.06"
     },
     {
      "title": "Identifying Buying Criteria",
      "emoji": "❓",
      "summary": "Determine what matters most when choosing a company, including trust, quality, communication, warranties, design, and investment.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Determine what matters most when choosing a company, including trust, quality, communication, warranties, design, and investment."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Why identify buying criteria?",
         "choices": [
          "To understand what the customer values",
          "To overcharge",
          "To avoid warranties",
          "To eliminate product demonstrations"
         ],
         "answer": 0,
         "explain": "Determine what matters most when choosing a company, including trust, quality, communication, warranties, design, and investment."
        }
       ]
      },
      "legacySlug": "sales10-03.07"
     },
     {
      "title": "Understanding Decision-Makers",
      "emoji": "❓",
      "summary": "Identify everyone involved in approving the project and attempt to include them in the consultation.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Identify everyone involved in approving the project and attempt to include them in the consultation."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "When should decision-makers be identified?",
         "choices": [
          "After installation",
          "During Power Questions",
          "After payment collection",
          "After Closing"
         ],
         "answer": 1,
         "explain": "Identify everyone involved in approving the project and attempt to include them in the consultation."
        }
       ]
      },
      "legacySlug": "sales10-03.08"
     },
     {
      "title": "Financial Expectations",
      "emoji": "❓",
      "summary": "Understand investment expectations without prejudging the customer's ability to purchase.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Understand investment expectations without prejudging the customer's ability to purchase. Discuss project phasing or financing when appropriate."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What if the customer has no established budget?",
         "choices": [
          "Assume they cannot afford the project",
          "End the appointment",
          "Continue discovery and establish realistic expectations",
          "Immediately recommend the cheapest product"
         ],
         "answer": 2,
         "explain": "Understand investment expectations without prejudging the customer's ability to purchase. Discuss project phasing or financing when appropriate."
        }
       ]
      },
      "legacySlug": "sales10-03.09"
     },
     {
      "title": "Understanding the Competition",
      "emoji": "❓",
      "summary": "Ask whether the customer has met other companies, what they learned, what stood out, and what prevented them from proceeding.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Ask whether the customer has met other companies, what they learned, what stood out, and what prevented them from proceeding."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Why ask about competing estimates?",
         "choices": [
          "To criticize competitors",
          "To immediately price-match",
          "To determine commission",
          "To uncover customer expectations and unresolved concerns"
         ],
         "answer": 3,
         "explain": "Ask whether the customer has met other companies, what they learned, what stood out, and what prevented them from proceeding."
        }
       ]
      },
      "legacySlug": "sales10-03.10"
     },
     {
      "title": "Asking Follow-Up Questions",
      "emoji": "❓",
      "summary": "Do not settle for surface-level answers.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Do not settle for surface-level answers. Ask additional questions to uncover the actual motivation behind a customer's initial response."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should follow a vague answer?",
         "choices": [
          "Meaningful follow-up questions",
          "An immediate discount",
          "Contract Signing",
          "An unrelated question"
         ],
         "answer": 0,
         "explain": "Do not settle for surface-level answers. Ask additional questions to uncover the actual motivation behind a customer's initial response."
        }
       ]
      },
      "legacySlug": "sales10-03.11"
     },
     {
      "title": "Listening Without Interrupting",
      "emoji": "❓",
      "summary": "Ask the question, stop talking, and listen.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Ask the question, stop talking, and listen. Do not answer questions on the customer's behalf or prematurely introduce products."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should representatives do after asking a question?",
         "choices": [
          "Answer it themselves",
          "Allow the customer to respond",
          "Begin measuring",
          "Introduce financing"
         ],
         "answer": 1,
         "explain": "Ask the question, stop talking, and listen. Do not answer questions on the customer's behalf or prematurely introduce products."
        }
       ]
      },
      "legacySlug": "sales10-03.12"
     },
     {
      "title": "Using Discovery Throughout the Presentation",
      "emoji": "❓",
      "summary": "Connect customer answers to design recommendations, product selections, installation explanations, warranty protection, and closing strategies.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Connect customer answers to design recommendations, product selections, installation explanations, warranty protection, and closing strategies."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should discovery information be used?",
         "choices": [
          "Recorded and forgotten",
          "Used exclusively to determine discounts",
          "Incorporated throughout the design and presentation",
          "Discussed only after contract signing"
         ],
         "answer": 2,
         "explain": "Connect customer answers to design recommendations, product selections, installation explanations, warranty protection, and closing strategies."
        }
       ]
      },
      "legacySlug": "sales10-03.13"
     },
     {
      "title": "Summarizing Customer Needs",
      "emoji": "❓",
      "summary": "Summarize the customer's priorities and obtain confirmation before beginning the property walkthrough.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Summarize the customer's priorities and obtain confirmation before beginning the property walkthrough."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should happen before Inspection / Design?",
         "choices": [
          "Present pricing",
          "Collect payment",
          "Call MOD",
          "Confirm customer priorities and motivations"
         ],
         "answer": 3,
         "explain": "Summarize the customer's priorities and obtain confirmation before beginning the property walkthrough."
        }
       ]
      },
      "legacySlug": "sales10-03.14"
     }
    ]
   }
  ],
  "guide": {
   "objective": "Understand the customer's motivations, problems, lifestyle, expectations, and purchasing considerations before designing their project.",
   "standard": "Stop selling what you think the customer wants. Start selling solutions to the problems they've actually told you they have.",
   "mistakes": [
    "Only asking what the customer wants",
    "Failing to uncover why",
    "Interrupting",
    "Assuming price is the primary concern",
    "Ignoring buying criteria",
    "Asking only closed-ended questions",
    "Treating discovery like an interrogation",
    "Forgetting customer answers"
   ],
   "checklist": [
    "Motivation",
    "pain points",
    "vision",
    "urgency",
    "contractor experiences",
    "buying criteria",
    "decision-makers",
    "financial expectations",
    "competition",
    "follow-up questions",
    "active listening",
    "confirmed priorities"
   ],
   "coachFor": "Weak discovery / Power Questions"
  }
 },
 {
  "key": "sales10-04-inspection-design",
  "title": "04. Inspection / Design",
  "emoji": "📐",
  "audience": "team",
  "status": "published",
  "summary": "Conduct a professional property inspection, identify construction requirements, accurately measure the project, and create a customer-focused outdoor living design.",
  "assign": {
   "roles": [
    "sales_rep",
    "sales_manager"
   ],
   "dueDays": 30
  },
  "modules": [
   {
    "title": "Inspection / Design",
    "summary": "Conduct a professional property inspection, identify construction requirements, accurately measure the project, and create a customer-focused outdoor living design.",
    "lessons": [
     {
      "title": "Conducting the Property Walkthrough",
      "emoji": "📐",
      "summary": "Walk the project area with the customer.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Walk the project area with the customer. Discuss their vision, inspect existing conditions, and begin developing recommendations."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is the purpose of the walkthrough?",
         "choices": [
          "Understand the property and design opportunities",
          "Immediately present pricing",
          "Calculate commission",
          "Avoid customer interaction"
         ],
         "answer": 0,
         "explain": "Walk the project area with the customer. Discuss their vision, inspect existing conditions, and begin developing recommendations."
        }
       ]
      },
      "legacySlug": "sales10-04.01"
     },
     {
      "title": "Connecting Discovery to Design",
      "emoji": "📐",
      "summary": "Use the answers from Power Questions to create functional design recommendations.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Use the answers from Power Questions to create functional design recommendations. Each major feature should address a customer need."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should primarily influence the design?",
         "choices": [
          "Available discounts",
          "Customer needs identified during discovery",
          "Highest-priced products",
          "Representative preferences"
         ],
         "answer": 1,
         "explain": "Use the answers from Power Questions to create functional design recommendations. Each major feature should address a customer need."
        }
       ]
      },
      "legacySlug": "sales10-04.02"
     },
     {
      "title": "Becoming the Design Expert",
      "emoji": "📐",
      "summary": "Provide confident recommendations instead of simply agreeing with everything the customer suggests.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Provide confident recommendations instead of simply agreeing with everything the customer suggests."
       },
       {
        "title": "Word track",
        "body": "\"If this was my backyard, here's what I would do, and let me explain why.\""
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should representatives introduce a better design solution?",
         "choices": [
          "Change the design without approval",
          "Criticize the customer's idea",
          "Explain the recommendation and customer benefit",
          "Ignore the opportunity"
         ],
         "answer": 2,
         "explain": "Provide confident recommendations instead of simply agreeing with everything the customer suggests."
        }
       ]
      },
      "legacySlug": "sales10-04.03"
     },
     {
      "title": "Inspecting Existing Conditions",
      "emoji": "📐",
      "summary": "Inspect existing turf, grass, gravel, concrete, pavers, structures, elevations, drainage, utilities, and installation obstructions.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Inspect existing turf, grass, gravel, concrete, pavers, structures, elevations, drainage, utilities, and installation obstructions."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Why inspect existing conditions?",
         "choices": [
          "Determine the customer's income",
          "Eliminate measurements",
          "Determine commission",
          "Identify installation requirements and potential complications"
         ],
         "answer": 3,
         "explain": "Inspect existing turf, grass, gravel, concrete, pavers, structures, elevations, drainage, utilities, and installation obstructions."
        }
       ]
      },
      "legacySlug": "sales10-04.04"
     },
     {
      "title": "Evaluating Property Access",
      "emoji": "📐",
      "summary": "Inspect gate width, equipment access, material delivery locations, travel distance, and potential material-handling requirements.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Inspect gate width, equipment access, material delivery locations, travel distance, and potential material-handling requirements."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "When should poor-access conditions be identified?",
         "choices": [
          "During the inspection",
          "After installation",
          "After collecting final payment",
          "After material delivery"
         ],
         "answer": 0,
         "explain": "Inspect gate width, equipment access, material delivery locations, travel distance, and potential material-handling requirements."
        }
       ]
      },
      "legacySlug": "sales10-04.05"
     },
     {
      "title": "Identifying Demolition",
      "emoji": "📐",
      "summary": "Determine which existing materials require removal and include the appropriate demolition services in the proposal.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Determine which existing materials require removal and include the appropriate demolition services in the proposal."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should required demolition be handled?",
         "choices": [
          "Assume it is included",
          "Accurately document and quote it",
          "Leave it for installers to resolve",
          "Ignore it to reduce pricing"
         ],
         "answer": 1,
         "explain": "Determine which existing materials require removal and include the appropriate demolition services in the proposal."
        }
       ]
      },
      "legacySlug": "sales10-04.06"
     },
     {
      "title": "Elevations and Drainage",
      "emoji": "📐",
      "summary": "Identify water flow, low areas, door thresholds, patio transitions, foundation drainage, and elevation differences.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Identify water flow, low areas, door thresholds, patio transitions, foundation drainage, and elevation differences. Escalate technical concerns requiring additional expertise."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should happen when a significant drainage concern is identified?",
         "choices": [
          "Ignore it",
          "Guarantee the installation will solve it",
          "Document it and confirm an appropriate solution",
          "Automatically add gravel"
         ],
         "answer": 2,
         "explain": "Identify water flow, low areas, door thresholds, patio transitions, foundation drainage, and elevation differences. Escalate technical concerns requiring additional expertise."
        }
       ]
      },
      "legacySlug": "sales10-04.07"
     },
     {
      "title": "Utilities and Irrigation",
      "emoji": "📐",
      "summary": "Identify visible irrigation, electrical, gas, plumbing, and utility considerations.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Identify visible irrigation, electrical, gas, plumbing, and utility considerations. Ensure required utility locating occurs before excavation through appropriate procedures."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "When should utility requirements be identified?",
         "choices": [
          "During installation",
          "After payment",
          "When installers request additional money",
          "During inspection and design"
         ],
         "answer": 3,
         "explain": "Identify visible irrigation, electrical, gas, plumbing, and utility considerations. Ensure required utility locating occurs before excavation through appropriate procedures."
        }
       ]
      },
      "legacySlug": "sales10-04.08"
     },
     {
      "title": "Accurate Measurements",
      "emoji": "📐",
      "summary": "Measure each project area accurately.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Measure each project area accurately. Account for square footage, linear footage, wall courses, pergola dimensions, product configurations, and accessory quantities as applicable."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Why are accurate measurements important?",
         "choices": [
          "They affect estimating, materials, installation, and profitability",
          "They guarantee a sale",
          "They replace discovery",
          "They eliminate product knowledge"
         ],
         "answer": 0,
         "explain": "Measure each project area accurately. Account for square footage, linear footage, wall courses, pergola dimensions, product configurations, and accessory quantities as applicable."
        }
       ]
      },
      "legacySlug": "sales10-04.09"
     },
     {
      "title": "Applying Ryze Installation Standards",
      "emoji": "📐",
      "summary": "Design projects according to the approved Product Knowledge & Installation Standards curriculum.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Design projects according to the approved Product Knowledge & Installation Standards curriculum. Follow applicable turf roll dimensions, foundation requirements, wall limitations, and construction methods.\n\nDo not sell unsupported construction methods or designs that violate approved standards."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What if a requested design conflicts with installation standards?",
         "choices": [
          "Sell it anyway",
          "Explain the limitation and recommend an appropriate alternative",
          "Change the installation standard",
          "Let installers resolve it later"
         ],
         "answer": 1,
         "explain": "Design projects according to the approved Product Knowledge & Installation Standards curriculum. Follow applicable turf roll dimensions, foundation requirements, wall limitations, and construction methods."
        }
       ]
      },
      "legacySlug": "sales10-04.10"
     },
     {
      "title": "Designing With Intention",
      "emoji": "📐",
      "summary": "Consider traffic flow, furniture placement, shade, recreation, entertaining, and how different outdoor living areas connect.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Consider traffic flow, furniture placement, shade, recreation, entertaining, and how different outdoor living areas connect."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What makes a design successful?",
         "choices": [
          "Including every product",
          "Maximizing contract value",
          "Creating a functional space that meets customer needs",
          "Using only premium products"
         ],
         "answer": 2,
         "explain": "Consider traffic flow, furniture placement, shade, recreation, entertaining, and how different outdoor living areas connect."
        }
       ]
      },
      "legacySlug": "sales10-04.11"
     },
     {
      "title": "Additional Design Opportunities",
      "emoji": "📐",
      "summary": "Identify additional features that would genuinely improve the finished design.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Identify additional features that would genuinely improve the finished design. Explain their benefits without adding unwanted products."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should additional features be introduced?",
         "choices": [
          "Add them automatically",
          "Only recommend high-margin products",
          "Recommend everything available",
          "Explain how they improve functionality or design"
         ],
         "answer": 3,
         "explain": "Identify additional features that would genuinely improve the finished design. Explain their benefits without adding unwanted products."
        }
       ]
      },
      "legacySlug": "sales10-04.12"
     },
     {
      "title": "Property Documentation",
      "emoji": "📐",
      "summary": "Capture clear photographs, measurements, access conditions, demolition requirements, drainage concerns, utilities, existing structures, and customer-specific re",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Capture clear photographs, measurements, access conditions, demolition requirements, drainage concerns, utilities, existing structures, and customer-specific requests. Submit applicable information through RyzeOS."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Why document property conditions?",
         "choices": [
          "To improve communication and reduce installation misunderstandings",
          "To replace measurements",
          "To replace the contract",
          "To avoid inspections"
         ],
         "answer": 0,
         "explain": "Capture clear photographs, measurements, access conditions, demolition requirements, drainage concerns, utilities, existing structures, and customer-specific requests. Submit applicable information through RyzeOS."
        }
       ]
      },
      "legacySlug": "sales10-04.13"
     },
     {
      "title": "Never Guess",
      "emoji": "📐",
      "summary": "When uncertain about a technical requirement, construction method, warranty, structural limitation, or pricing exception, contact the appropriate company resour",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "When uncertain about a technical requirement, construction method, warranty, structural limitation, or pricing exception, contact the appropriate company resource."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should representatives do when uncertain?",
         "choices": [
          "Guess",
          "Confirm with the appropriate department",
          "Promise whatever the customer wants",
          "Omit the concern"
         ],
         "answer": 1,
         "explain": "When uncertain about a technical requirement, construction method, warranty, structural limitation, or pricing exception, contact the appropriate company resource."
        }
       ]
      },
      "legacySlug": "sales10-04.14"
     },
     {
      "title": "Independent Design Time",
      "emoji": "📐",
      "summary": "After completing discovery, the property walkthrough, and measurements, give customers the option to return inside.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "After completing discovery, the property walkthrough, and measurements, give customers the option to return inside.\n\nSpend approximately 15–20 minutes completing the backyard design."
       },
       {
        "title": "Required word track",
        "body": "\"Alright, I think I've got everything I need. If you guys want to head back inside and relax, I'm going to spend about 15 to 20 minutes putting together your backyard design. Once I'm finished, I'll come inside, we'll sit down at the table, and I'll walk you through what I've created for you.\""
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should follow the property walkthrough?",
         "choices": [
          "Immediate pricing",
          "Leaving and emailing an estimate",
          "Optional customer return inside while the representative designs for approximately 15–20 minutes",
          "Requiring the customer to remain outside"
         ],
         "answer": 2,
         "explain": "After completing discovery, the property walkthrough, and measurements, give customers the option to return inside."
        }
       ]
      },
      "legacySlug": "sales10-04.15"
     },
     {
      "title": "In-Home Design Presentation",
      "emoji": "📐",
      "summary": "Return inside, sit down at the customer's table whenever possible, present the design, explain recommendations, and confirm customer alignment.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Return inside, sit down at the customer's table whenever possible, present the design, explain recommendations, and confirm customer alignment.\n\nMake necessary adjustments before transitioning into Company Story."
       },
       {
        "title": "Word track",
        "body": "\"I've got something really cool put together for you guys. Let me walk you through what I've designed and explain why I went in this direction based on everything we talked about.\""
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What follows completion of the design?",
         "choices": [
          "Email the design",
          "Immediately present pricing",
          "Call MOD",
          "Present the design inside and confirm customer satisfaction"
         ],
         "answer": 3,
         "explain": "Return inside, sit down at the customer's table whenever possible, present the design, explain recommendations, and confirm customer alignment."
        }
       ]
      },
      "legacySlug": "sales10-04.16"
     }
    ]
   }
  ],
  "guide": {
   "objective": "Conduct a professional property inspection, identify construction requirements, accurately measure the project, and create a customer-focused outdoor living design.",
   "standard": "Anyone can measure a backyard. Our responsibility is to design an outdoor living space that genuinely improves the customer's lifestyle.",
   "mistakes": [
    "Walking the yard without the customer",
    "Simply taking measurements",
    "Forgetting discovery",
    "Overlooking access and demolition",
    "Ignoring drainage or utilities",
    "Guessing technical requirements",
    "Poor documentation",
    "Failing to explain design time",
    "Presenting the design in the driveway instead of inside whenever possible"
   ],
   "checklist": [
    "Customer walkthrough",
    "discovery referenced",
    "design recommendations",
    "existing conditions",
    "installation requirements",
    "additional opportunities",
    "technical knowledge",
    "design concerns",
    "15–20-minute design time",
    "in-home presentation and design confirmation"
   ],
   "coachFor": "Rushed inspection, inaccurate measurements or weak design"
  }
 },
 {
  "key": "sales10-05-company-story",
  "title": "05. Company Story",
  "emoji": "🏢",
  "audience": "team",
  "status": "published",
  "summary": "Establish customer confidence in Ryze by communicating our history, founding philosophy, product quality, installation standards, and commitment to customer service.",
  "assign": {
   "roles": [
    "sales_rep",
    "sales_manager"
   ],
   "dueDays": 30
  },
  "modules": [
   {
    "title": "Company Story",
    "summary": "Establish customer confidence in Ryze by communicating our history, founding philosophy, product quality, installation standards, and commitment to customer service.",
    "lessons": [
     {
      "title": "Purpose of the Company Story",
      "emoji": "🏢",
      "summary": "The Company Story establishes credibility and differentiates Ryze.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "The Company Story establishes credibility and differentiates Ryze. Customers need to understand who they are trusting with their home and investment."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is the primary purpose of the Company Story?",
         "choices": [
          "Discuss pricing",
          "Establish company credibility and trust",
          "Explain employee compensation",
          "Fill appointment time"
         ],
         "answer": 1,
         "explain": "The Company Story establishes credibility and differentiates Ryze. Customers need to understand who they are trusting with their home and investment."
        }
       ]
      },
      "legacySlug": "sales10-05.01"
     },
     {
      "title": "The Correct History of Ryze",
      "emoji": "🏢",
      "summary": "Ryze originally started as a wholesale artificial turf company selling artificial turf directly to homeowners and contractors.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Ryze originally started as a wholesale artificial turf company selling artificial turf directly to homeowners and contractors.\n\nDuring the first few years, particularly during COVID, homeowners increasingly returned with complaints about their installations. They experienced visible seams, edges lifting, turf wrinkling, and contractors failing to respond.\n\nThe installation division was created to provide the same quality of workmanship as the quality of products being sold and to stand behind the installation.\n\nThe company eventually expanded into complete outdoor living transformations and became Ryze Outdoor Creations."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Why did Ryze enter the installation business?",
         "choices": [
          "To sell lower-quality turf",
          "To become the cheapest installer",
          "To stop selling wholesale",
          "To address poor workmanship and a lack of contractor accountability"
         ],
         "answer": 3,
         "explain": "Ryze originally started as a wholesale artificial turf company selling artificial turf directly to homeowners and contractors."
        }
       ]
      },
      "legacySlug": "sales10-05.02"
     },
     {
      "title": "Our Brand and Mission",
      "emoji": "🏢",
      "summary": "Our tagline is \"More Than a Backyard — It's a Lifestyle.\"",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Our tagline is \"More Than a Backyard — It's a Lifestyle.\"\n\nRyze creates functional outdoor living environments where families spend time together, entertain, relax, and create memories."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What does the Ryze tagline represent?",
         "choices": [
          "Creating outdoor living experiences that improve customer lifestyles",
          "Providing the cheapest installation",
          "Installing artificial turf exclusively",
          "Completing projects without design"
         ],
         "answer": 0,
         "explain": "Our tagline is \"More Than a Backyard — It's a Lifestyle.\""
        }
       ]
      },
      "legacySlug": "sales10-05.03"
     },
     {
      "title": "Ryze Core Values",
      "emoji": "🏢",
      "summary": "Ryze Core Values",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Know and demonstrate the five company core values:\n\n- Strive To Be The Best.\n- Bring Energy & Intention Everyday.\n- No Excuses, Show Up.\n- Have An Open Mind.\n- Team Over Self."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Which value emphasizes accountability and following through?",
         "choices": [
          "Team Over Self",
          "Have An Open Mind",
          "No Excuses, Show Up",
          "Strive To Be The Best"
         ],
         "answer": 2,
         "explain": ""
        }
       ]
      },
      "legacySlug": "sales10-05.04"
     },
     {
      "title": "Our Physical Showroom",
      "emoji": "🏢",
      "summary": "Ryze operates a 4,000-square-foot showroom where customers can experience products and explore design selections.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Ryze operates a 4,000-square-foot showroom where customers can experience products and explore design selections.\n\nUse the showroom to establish credibility and accessibility."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is a major benefit of the showroom?",
         "choices": [
          "It guarantees the lowest prices",
          "Customers can physically experience products and design selections",
          "It replaces the sales appointment",
          "It eliminates product demonstrations"
         ],
         "answer": 1,
         "explain": "Ryze operates a 4,000-square-foot showroom where customers can experience products and explore design selections."
        }
       ]
      },
      "legacySlug": "sales10-05.05"
     },
     {
      "title": "Complete Outdoor Living Solutions",
      "emoji": "🏢",
      "summary": "Ryze provides comprehensive outdoor living designs incorporating artificial turf, putting greens, pavers, decorative walls, pergolas, outdoor kitchens, fire fea",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Ryze provides comprehensive outdoor living designs incorporating artificial turf, putting greens, pavers, decorative walls, pergolas, outdoor kitchens, fire features, lighting, irrigation, gravel, and plants."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is an advantage of working with Ryze on a complete transformation?",
         "choices": [
          "Customers coordinate every installer independently",
          "Ryze only installs turf",
          "Each feature is designed independently",
          "Customers can work with one company on a cohesive design"
         ],
         "answer": 3,
         "explain": "Ryze provides comprehensive outdoor living designs incorporating artificial turf, putting greens, pavers, decorative walls, pergolas, outdoor kitchens, fire features, lighting, irrigation, gravel, and plants."
        }
       ]
      },
      "legacySlug": "sales10-05.06"
     },
     {
      "title": "Our Product Quality",
      "emoji": "🏢",
      "summary": "Ryze selects products based on quality, appearance, performance, functionality, and suitability for Arizona.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Ryze selects products based on quality, appearance, performance, functionality, and suitability for Arizona. We work directly with our artificial turf manufacturer to develop products suited to our climate."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is an artificial turf differentiator?",
         "choices": [
          "Direct manufacturer collaboration for Arizona-specific products",
          "Purchasing only the cheapest products",
          "Guaranteeing turf never gets hot",
          "Treating all turf products as identical"
         ],
         "answer": 0,
         "explain": "Ryze selects products based on quality, appearance, performance, functionality, and suitability for Arizona. We work directly with our artificial turf manufacturer to develop products suited to our climate."
        }
       ]
      },
      "legacySlug": "sales10-05.07"
     },
     {
      "title": "Our Installation Standards",
      "emoji": "🏢",
      "summary": "The finished appearance is only part of the project.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "The finished appearance is only part of the project. Explain why foundations, installation methods, construction quality, and approved procedures matter."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Why explain installation quality?",
         "choices": [
          "To overwhelm customers",
          "To avoid discussing products",
          "Long-term performance depends on proper installation",
          "To make the appointment longer"
         ],
         "answer": 2,
         "explain": "The finished appearance is only part of the project. Explain why foundations, installation methods, construction quality, and approved procedures matter."
        }
       ]
      },
      "legacySlug": "sales10-05.08"
     },
     {
      "title": "Standing Behind Our Work",
      "emoji": "🏢",
      "summary": "Explain applicable warranties, including the 20-year artificial turf labor and material warranty and lifetime paver and hardscape workmanship and labor warranty",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Explain applicable warranties, including the 20-year artificial turf labor and material warranty and lifetime paver and hardscape workmanship and labor warranty. Use the approved product-specific warranty terms."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is the Ryze artificial turf warranty?",
         "choices": [
          "Five-year workmanship",
          "Twenty-year labor and material",
          "Lifetime material-only",
          "Ten-year labor-only"
         ],
         "answer": 1,
         "explain": "Explain applicable warranties, including the 20-year artificial turf labor and material warranty and lifetime paver and hardscape workmanship and labor warranty. Use the approved product-specific warranty terms."
        }
       ]
      },
      "legacySlug": "sales10-05.09"
     },
     {
      "title": "Selling the Customer Experience",
      "emoji": "🏢",
      "summary": "Explain the complete customer experience, including professional design, documented scope, project planning, communication, Client Portal access, and applicable",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Explain the complete customer experience, including professional design, documented scope, project planning, communication, Client Portal access, and applicable warranty support."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "When does the Ryze customer relationship end?",
         "choices": [
          "When the deposit is collected",
          "When the contract is signed",
          "When materials arrive",
          "It continues beyond installation through applicable customer support"
         ],
         "answer": 3,
         "explain": "Explain the complete customer experience, including professional design, documented scope, project planning, communication, Client Portal access, and applicable warranty support."
        }
       ]
      },
      "legacySlug": "sales10-05.10"
     },
     {
      "title": "Using Social Proof",
      "emoji": "🏢",
      "summary": "Use genuine reviews, approved project photographs, testimonials, and relevant completed projects.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Use genuine reviews, approved project photographs, testimonials, and relevant completed projects. Never fabricate customer experiences or company statistics."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is the most relevant project example?",
         "choices": [
          "An actual completed Ryze project similar to the customer's design",
          "A competitor's project presented as our own",
          "An unrelated internet image",
          "A fabricated testimonial"
         ],
         "answer": 0,
         "explain": "Use genuine reviews, approved project photographs, testimonials, and relevant completed projects. Never fabricate customer experiences or company statistics."
        }
       ]
      },
      "legacySlug": "sales10-05.11"
     },
     {
      "title": "Differentiating Without Badmouthing Competitors",
      "emoji": "🏢",
      "summary": "Focus on Ryze's actual strengths.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Focus on Ryze's actual strengths. Never criticize competitors or make unsupported assumptions about their work."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should Ryze be differentiated?",
         "choices": [
          "Criticize other installers",
          "Claim every competitor cuts corners",
          "Explain verified products, installation methods, warranties, and service",
          "Guarantee every competitor is inferior"
         ],
         "answer": 2,
         "explain": "Focus on Ryze's actual strengths. Never criticize competitors or make unsupported assumptions about their work."
        }
       ]
      },
      "legacySlug": "sales10-05.12"
     },
     {
      "title": "Personalizing the Company Story",
      "emoji": "🏢",
      "summary": "Use customer concerns from Power Questions to emphasize relevant company strengths, such as accountability, workmanship, communication, warranties, or design ex",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Use customer concerns from Power Questions to emphasize relevant company strengths, such as accountability, workmanship, communication, warranties, or design expertise."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should the Company Story be personalized?",
         "choices": [
          "Change company facts",
          "Emphasize strengths relevant to customer priorities",
          "Skip the history",
          "Discuss only price"
         ],
         "answer": 1,
         "explain": "Use customer concerns from Power Questions to emphasize relevant company strengths, such as accountability, workmanship, communication, warranties, or design expertise."
        }
       ]
      },
      "legacySlug": "sales10-05.13"
     },
     {
      "title": "Establishing Company Buy-In",
      "emoji": "🏢",
      "summary": "Confirm that the customer feels comfortable with Ryze and address remaining company-related concerns before presenting products.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Confirm that the customer feels comfortable with Ryze and address remaining company-related concerns before presenting products."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What must be established before Product Demo / Samples?",
         "choices": [
          "A signed contract",
          "The maximum discount",
          "Financing approval",
          "Customer confidence in Ryze"
         ],
         "answer": 3,
         "explain": "Confirm that the customer feels comfortable with Ryze and address remaining company-related concerns before presenting products."
        }
       ]
      },
      "legacySlug": "sales10-05.14"
     }
    ]
   }
  ],
  "guide": {
   "objective": "Establish customer confidence in Ryze by communicating our history, founding philosophy, product quality, installation standards, and commitment to customer service.",
   "standard": "We entered installation because homeowners deserved workmanship that matched the quality of the products they were purchasing and a company that would actually stand behind its work.",
   "mistakes": [
    "Skipping the Company Story",
    "Incorrectly explaining our founding history",
    "Making unsupported claims",
    "Criticizing competitors",
    "Forgetting warranties",
    "Sounding robotic",
    "Failing to connect the company's strengths to the customer's concerns"
   ],
   "checklist": [
    "Accurate wholesale history",
    "installation division origin",
    "founding philosophy",
    "company mission",
    "showroom",
    "complete outdoor living capabilities",
    "product quality",
    "installation quality",
    "warranties",
    "customer experience",
    "appropriate social proof",
    "company buy-in"
   ],
   "coachFor": "Low customer trust in Ryze (Company Story)"
  }
 },
 {
  "key": "sales10-06-product-demo",
  "title": "06. Product Demo / Samples",
  "emoji": "🧪",
  "audience": "team",
  "status": "published",
  "summary": "Demonstrate products, communicate installation value, explain applicable warranties, and guide customers toward appropriate product selections.",
  "assign": {
   "roles": [
    "sales_rep",
    "sales_manager"
   ],
   "dueDays": 30
  },
  "modules": [
   {
    "title": "Product Demo / Samples",
    "summary": "Demonstrate products, communicate installation value, explain applicable warranties, and guide customers toward appropriate product selections.",
    "lessons": [
     {
      "title": "Purpose of the Product Demonstration",
      "emoji": "🧪",
      "summary": "Establish product quality, customer benefits, installation confidence, warranty protection, and product selection before pricing.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Establish product quality, customer benefits, installation confidence, warranty protection, and product selection before pricing."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is the purpose of the product demonstration?",
         "choices": [
          "Determine commission",
          "Establish product value and installation confidence",
          "Show every available product",
          "Schedule installation"
         ],
         "answer": 1,
         "explain": "Establish product quality, customer benefits, installation confidence, warranty protection, and product selection before pricing."
        }
       ]
      },
      "legacySlug": "sales10-06.01"
     },
     {
      "title": "Presenting Products Inside",
      "emoji": "🧪",
      "summary": "Conduct the demonstration at the customer's table whenever possible.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Conduct the demonstration at the customer's table whenever possible. Bring the relevant samples inside and create a professional presentation environment."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Where should product demonstrations occur whenever possible?",
         "choices": [
          "Inside the vehicle",
          "In the driveway",
          "At the customer's table",
          "Over the phone later"
         ],
         "answer": 2,
         "explain": "Conduct the demonstration at the customer's table whenever possible. Bring the relevant samples inside and create a professional presentation environment."
        }
       ]
      },
      "legacySlug": "sales10-06.02"
     },
     {
      "title": "Connecting Products to Discovery",
      "emoji": "🧪",
      "summary": "Connect every meaningful recommendation to the customer's needs.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Connect every meaningful recommendation to the customer's needs.\n\nExamples include Alpha K9 82 for suitable pet applications, Cool Tech infill for applicable children and pet areas, and appropriate pavers and pergolas based on design needs."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What determines product recommendations?",
         "choices": [
          "Customer needs",
          "Highest commission",
          "Most expensive materials",
          "Representative preferences"
         ],
         "answer": 0,
         "explain": "Connect every meaningful recommendation to the customer's needs."
        }
       ]
      },
      "legacySlug": "sales10-06.03"
     },
     {
      "title": "Presenting Artificial Turf Samples",
      "emoji": "🧪",
      "summary": "Select two or three appropriate products instead of presenting the entire turf collection.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Select two or three appropriate products instead of presenting the entire turf collection.\n\nThe Ryze turf product line includes Origin 80, Elevate 92, Apex 104, Luxe 104, Legacy 110, Alpha K9 82, and Tour Pro.\n\nExplain relevant differences and recommend the best fit."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How many turf samples should generally be presented?",
         "choices": [
          "Every available product",
          "Seven",
          "Only the most expensive product",
          "Two or three appropriate products"
         ],
         "answer": 3,
         "explain": "Select two or three appropriate products instead of presenting the entire turf collection."
        }
       ]
      },
      "legacySlug": "sales10-06.04"
     },
     {
      "title": "Making a Confident Recommendation",
      "emoji": "🧪",
      "summary": "Give customers professional direction.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Give customers professional direction."
       },
       {
        "title": "Word track",
        "body": "\"If this was my backyard, based on how you're going to be using it, this is the product I would go with. Here's why.\""
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should follow an explanation of product differences?",
         "choices": [
          "Leave the customer to decide without guidance",
          "Make a confident, customer-focused recommendation",
          "Recommend the most expensive option",
          "Immediately present pricing"
         ],
         "answer": 1,
         "explain": "Give customers professional direction."
        }
       ]
      },
      "legacySlug": "sales10-06.05"
     },
     {
      "title": "Demonstrating Turf Quality",
      "emoji": "🧪",
      "summary": "Explain relevant pile height, density, thatch, blade shape, backing, drainage, softness, color, and intended applications.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Explain relevant pile height, density, thatch, blade shape, backing, drainage, softness, color, and intended applications. Allow customers to physically compare products."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should turf quality be demonstrated?",
         "choices": [
          "Discuss price only",
          "State that all turf is identical",
          "Physically compare products and explain meaningful differences",
          "Only discuss total weight"
         ],
         "answer": 2,
         "explain": "Explain relevant pile height, density, thatch, blade shape, backing, drainage, softness, color, and intended applications. Allow customers to physically compare products."
        }
       ]
      },
      "legacySlug": "sales10-06.06"
     },
     {
      "title": "Selling Cool Tech Infill",
      "emoji": "🧪",
      "summary": "Explain applicable evaporative cooling and antimicrobial benefits.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Explain applicable evaporative cooling and antimicrobial benefits. Recommend Cool Tech particularly for suitable pet and family applications. Communicate realistic performance expectations."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Which customers should particularly be considered for Cool Tech?",
         "choices": [
          "Households with children and pets",
          "Only paver customers",
          "Only pergola customers",
          "Customers who never use their yard"
         ],
         "answer": 0,
         "explain": "Explain applicable evaporative cooling and antimicrobial benefits. Recommend Cool Tech particularly for suitable pet and family applications."
        }
       ]
      },
      "legacySlug": "sales10-06.07"
     },
     {
      "title": "Presenting Pavers",
      "emoji": "🧪",
      "summary": "Start with Phoenix Paver as the value-oriented manufacturer.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Start with Phoenix Paver as the value-oriented manufacturer. Establish one suitable paver style before presenting color options. Introduce Belgard when appropriate for a premium alternative."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should be established before paver colors?",
         "choices": [
          "Discount amount",
          "Installation date",
          "Pallet quantity",
          "Paver style"
         ],
         "answer": 3,
         "explain": "Start with Phoenix Paver as the value-oriented manufacturer. Establish one suitable paver style before presenting color options."
        }
       ]
      },
      "legacySlug": "sales10-06.08"
     },
     {
      "title": "Features Versus Benefits",
      "emoji": "🧪",
      "summary": "A feature describes a product.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "A feature describes a product. A benefit explains why that feature matters.\n\nFor example, a properly prepared foundation supports stability, and aluminum pergolas avoid certain maintenance concerns associated with wood."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is the difference between a feature and a benefit?",
         "choices": [
          "There is no difference",
          "A feature describes the product; a benefit explains its value",
          "Benefits are discounts",
          "Features only apply to warranties"
         ],
         "answer": 1,
         "explain": "A feature describes a product. A benefit explains why that feature matters."
        }
       ]
      },
      "legacySlug": "sales10-06.09"
     },
     {
      "title": "Demonstrating Installation Quality",
      "emoji": "🧪",
      "summary": "Explain approved installation methods, including applicable foundation depths, securing methods, infill requirements, bedding sand, perimeter restraints, and jo",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Explain approved installation methods, including applicable foundation depths, securing methods, infill requirements, bedding sand, perimeter restraints, and joint stabilization.\n\nUse the Product Knowledge & Installation Standards curriculum as the authoritative technical reference."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Why explain installation methods?",
         "choices": [
          "Long-term performance depends on product quality and proper installation",
          "To avoid samples",
          "To overwhelm customers",
          "To increase appointment length"
         ],
         "answer": 0,
         "explain": "Explain approved installation methods, including applicable foundation depths, securing methods, infill requirements, bedding sand, perimeter restraints, and joint stabilization."
        }
       ]
      },
      "legacySlug": "sales10-06.10"
     },
     {
      "title": "Demonstrating Additional Products",
      "emoji": "🧪",
      "summary": "Explain relevant decorative walls, pergolas, outdoor kitchens, lighting, irrigation, gravel, plants, and other products included in the approved design.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Explain relevant decorative walls, pergolas, outdoor kitchens, lighting, irrigation, gravel, plants, and other products included in the approved design. Use appropriate samples and approved product images."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Which products should be demonstrated?",
         "choices": [
          "Artificial turf exclusively",
          "Only premium products",
          "Products relevant to the customer's project",
          "Every available product regardless of relevance"
         ],
         "answer": 2,
         "explain": "Explain relevant decorative walls, pergolas, outdoor kitchens, lighting, irrigation, gravel, plants, and other products included in the approved design. Use appropriate samples and approved product images."
        }
       ]
      },
      "legacySlug": "sales10-06.11"
     },
     {
      "title": "Communicating Warranties",
      "emoji": "🧪",
      "summary": "All coverage remains subject to the approved warranty terms.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Explain the applicable approved warranties:\n\n| Product | Warranty |\n| --- | --- |\n| Artificial turf | 20-year labor and material |\n| Pavers and hardscapes | Lifetime workmanship and labor |\n| Decorative landscape walls | Lifetime workmanship and labor |\n| Pergolas | 10-year workmanship; limited lifetime manufacturer |\n| Outdoor kitchens | 10 years |\n| Landscape lighting | 5-year Ryze; 2-year manufacturer |\n| Irrigation | 2 years |\n\nAll coverage remains subject to the approved warranty terms."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What warranty applies to artificial turf?",
         "choices": [
          "Five-year workmanship",
          "Lifetime material-only",
          "Ten-year labor-only",
          "Twenty-year labor and material"
         ],
         "answer": 3,
         "explain": "All coverage remains subject to the approved warranty terms."
        }
       ]
      },
      "legacySlug": "sales10-06.12"
     },
     {
      "title": "Avoiding Information Overload",
      "emoji": "🧪",
      "summary": "Communicate relevant product differences, installation methods, benefits, and warranties without overwhelming customers with unnecessary technical details.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Communicate relevant product differences, installation methods, benefits, and warranties without overwhelming customers with unnecessary technical details."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What information should be prioritized?",
         "choices": [
          "Every specification available",
          "Information relevant to customer value and suitability",
          "Installer payout rates",
          "Competitor complaints"
         ],
         "answer": 1,
         "explain": "Communicate relevant product differences, installation methods, benefits, and warranties without overwhelming customers with unnecessary technical details."
        }
       ]
      },
      "legacySlug": "sales10-06.13"
     },
     {
      "title": "Product Sample Management",
      "emoji": "🧪",
      "summary": "Product samples are professional sales tools.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Product samples are professional sales tools. Representatives must collect all physical samples and return them to their sample kit before leaving.\n\nRyze does not leave samples with customers.\n\nCustomers can visit the showroom when additional physical product review is needed."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should happen to product samples?",
         "choices": [
          "Leave the preferred samples",
          "Leave samples only on unsold appointments",
          "Collect all samples before leaving",
          "Allow customers to keep one"
         ],
         "answer": 2,
         "explain": "Product samples are professional sales tools. Representatives must collect all physical samples and return them to their sample kit before leaving."
        }
       ]
      },
      "legacySlug": "sales10-06.14"
     },
     {
      "title": "Obtaining Product Buy-In",
      "emoji": "🧪",
      "summary": "Confirm the customer's product selections, installation confidence, and understanding of applicable warranties.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Confirm the customer's product selections, installation confidence, and understanding of applicable warranties. Address outstanding product concerns before pricing."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What must be established before Pre-Close?",
         "choices": [
          "Maximum discount",
          "Credit score",
          "Installation availability",
          "Customer confidence in the products and installation"
         ],
         "answer": 3,
         "explain": "Confirm the customer's product selections, installation confidence, and understanding of applicable warranties. Address outstanding product concerns before pricing."
        }
       ]
      },
      "legacySlug": "sales10-06.15"
     },
     {
      "title": "Transition Into Pre-Close",
      "emoji": "🧪",
      "summary": "Summarize the completed design, selected products, installation methods, and warranty protection.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Summarize the completed design, selected products, installation methods, and warranty protection."
       },
       {
        "title": "Word track",
        "body": "\"We've got the design figured out, selected the products that are right for your backyard, and gone over how everything is installed. Before I put the final investment in front of you, let me ask you guys a couple of questions.\""
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What follows Product Demo / Samples?",
         "choices": [
          "Pre-Close",
          "Contract Signing",
          "MOD Call",
          "Power Questions"
         ],
         "answer": 0,
         "explain": "Summarize the completed design, selected products, installation methods, and warranty protection."
        }
       ]
      },
      "legacySlug": "sales10-06.16"
     }
    ]
   }
  ],
  "guide": {
   "objective": "Demonstrate products, communicate installation value, explain applicable warranties, and guide customers toward appropriate product selections.",
   "standard": "Don't just show customers a product. Teach them why it's the right product, why we install it the way we do, and why they should purchase it from Ryze.",
   "mistakes": [
    "Showing too many turf products",
    "Presenting colors before paver styles",
    "Failing to make recommendations",
    "Neglecting customer benefits",
    "Overpromising product performance",
    "Skipping installation explanations",
    "Misrepresenting warranties",
    "Leaving physical samples",
    "Presenting pricing prematurely"
   ],
   "checklist": [
    "Professional presentation",
    "discovery-based recommendations",
    "appropriate sample selection",
    "confident recommendation",
    "features and benefits",
    "installation standards",
    "appropriate infill",
    "warranties",
    "realistic product limitations",
    "product concerns resolved",
    "product buy-in",
    "transition into Pre-Close"
   ],
   "coachFor": "Weak product demonstration or recommendations"
  }
 },
 {
  "key": "sales10-07-pre-close",
  "title": "07. Pre-Close",
  "emoji": "✅",
  "audience": "team",
  "status": "published",
  "summary": "Establish customer buy-in, identify unresolved concerns, isolate purchasing objections, and prepare for the investment presentation.",
  "assign": {
   "roles": [
    "sales_rep",
    "sales_manager"
   ],
   "dueDays": 30
  },
  "modules": [
   {
    "title": "Pre-Close",
    "summary": "Establish customer buy-in, identify unresolved concerns, isolate purchasing objections, and prepare for the investment presentation.",
    "lessons": [
     {
      "title": "Understanding the Pre-Close",
      "emoji": "✅",
      "summary": "The Pre-Close identifies and addresses unresolved concerns before pricing is presented.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "The Pre-Close identifies and addresses unresolved concerns before pricing is presented."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is the primary purpose of Pre-Close?",
         "choices": [
          "Offer discounts",
          "Identify concerns and establish purchasing readiness",
          "Collect payment",
          "Schedule installation"
         ],
         "answer": 1,
         "explain": "The Pre-Close identifies and addresses unresolved concerns before pricing is presented."
        }
       ]
      },
      "legacySlug": "sales10-07.01"
     },
     {
      "title": "Four Areas of Customer Buy-In",
      "emoji": "✅",
      "summary": "Establish confidence in the representative, company, design, and products, including installation and warranties.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Establish confidence in the representative, company, design, and products, including installation and warranties."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Which four areas require customer confidence?",
         "choices": [
          "Financing, discounts, scheduling, deposits",
          "Measurements, demolition, delivery, installation",
          "Pricing, commission, materials, labor",
          "Representative, company, design, products"
         ],
         "answer": 3,
         "explain": "Establish confidence in the representative, company, design, and products, including installation and warranties."
        }
       ]
      },
      "legacySlug": "sales10-07.02"
     },
     {
      "title": "Confirming Design Buy-In",
      "emoji": "✅",
      "summary": "Ask customers whether the proposed design meets their expectations and whether anything needs changing.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Ask customers whether the proposed design meets their expectations and whether anything needs changing."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What if the customer dislikes part of the design?",
         "choices": [
          "Address the concern before pricing",
          "Immediately discount",
          "Ignore it",
          "Present the contract"
         ],
         "answer": 0,
         "explain": "Ask customers whether the proposed design meets their expectations and whether anything needs changing."
        }
       ]
      },
      "legacySlug": "sales10-07.03"
     },
     {
      "title": "Confirming Company Buy-In",
      "emoji": "✅",
      "summary": "Confirm that the customer feels comfortable hiring Ryze and address unresolved credibility concerns.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Confirm that the customer feels comfortable hiring Ryze and address unresolved credibility concerns."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What if the customer is uncertain about Ryze?",
         "choices": [
          "Ignore the concern",
          "Call MOD for a discount",
          "Identify and address the concern",
          "Tell them they are wrong"
         ],
         "answer": 2,
         "explain": "Confirm that the customer feels comfortable hiring Ryze and address unresolved credibility concerns."
        }
       ]
      },
      "legacySlug": "sales10-07.04"
     },
     {
      "title": "Confirming Product and Installation Buy-In",
      "emoji": "✅",
      "summary": "Confirm comfort with product selections, installation methods, and applicable warranty protection.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Confirm comfort with product selections, installation methods, and applicable warranty protection."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "When should unresolved product concerns be addressed?",
         "choices": [
          "After signing",
          "Before presenting the investment",
          "After installation",
          "Only after a rejected price"
         ],
         "answer": 1,
         "explain": "Confirm comfort with product selections, installation methods, and applicable warranty protection."
        }
       ]
      },
      "legacySlug": "sales10-07.05"
     },
     {
      "title": "Temperature Check",
      "emoji": "✅",
      "summary": "Ask customers how excited they are about the design on a scale from one to ten.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Ask customers how excited they are about the design on a scale from one to ten. If appropriate, ask what would improve their rating."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should follow a rating of seven out of ten?",
         "choices": [
          "Immediate pricing",
          "Automatic discounting",
          "Criticism of the customer",
          "Ask what is keeping the design from being a ten"
         ],
         "answer": 3,
         "explain": "Ask customers how excited they are about the design on a scale from one to ten. If appropriate, ask what would improve their rating."
        }
       ]
      },
      "legacySlug": "sales10-07.06"
     },
     {
      "title": "Isolating the Investment",
      "emoji": "✅",
      "summary": "Ask whether anything other than the investment would prevent the customer from proceeding.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Ask whether anything other than the investment would prevent the customer from proceeding."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Why isolate the investment?",
         "choices": [
          "To uncover remaining non-price objections",
          "To pressure the customer",
          "To determine credit score",
          "To establish maximum discounts"
         ],
         "answer": 0,
         "explain": "Ask whether anything other than the investment would prevent the customer from proceeding."
        }
       ]
      },
      "legacySlug": "sales10-07.07"
     },
     {
      "title": "Conditional Commitment",
      "emoji": "✅",
      "summary": "Ask whether the customer would feel comfortable proceeding if the remaining investment concern could be resolved.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Ask whether the customer would feel comfortable proceeding if the remaining investment concern could be resolved.\n\nA conditional commitment is not a legally binding purchase agreement."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is a conditional commitment?",
         "choices": [
          "A signed contract",
          "Payment authorization",
          "An indication of purchasing intent if conditions are met",
          "An irrevocable promise"
         ],
         "answer": 2,
         "explain": "Ask whether the customer would feel comfortable proceeding if the remaining investment concern could be resolved."
        }
       ]
      },
      "legacySlug": "sales10-07.08"
     },
     {
      "title": "We Need to Think About It",
      "emoji": "✅",
      "summary": "If customers express hesitation before seeing the investment, determine whether the concern involves the design, products, company, timing, or another factor.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "If customers express hesitation before seeing the investment, determine whether the concern involves the design, products, company, timing, or another factor."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should follow this objection?",
         "choices": [
          "Immediate discount",
          "Identify what the customer needs to consider",
          "End the appointment",
          "Demand a purchase"
         ],
         "answer": 1,
         "explain": "If customers express hesitation before seeing the investment, determine whether the concern involves the design, products, company, timing, or another factor."
        }
       ]
      },
      "legacySlug": "sales10-07.09"
     },
     {
      "title": "Additional Estimates",
      "emoji": "✅",
      "summary": "Understand what customers hope to learn from other companies and whether there are concerns Ryze has not addressed.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Understand what customers hope to learn from other companies and whether there are concerns Ryze has not addressed."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should representatives respond to additional-estimate objections?",
         "choices": [
          "Match unknown prices",
          "Criticize competitors",
          "Refuse to provide pricing",
          "Identify what the customer hopes to accomplish through comparisons"
         ],
         "answer": 3,
         "explain": "Understand what customers hope to learn from other companies and whether there are concerns Ryze has not addressed."
        }
       ]
      },
      "legacySlug": "sales10-07.10"
     },
     {
      "title": "Never Negotiate Against Yourself",
      "emoji": "✅",
      "summary": "Do not introduce discounts before presenting the investment and identifying a reason for a pricing adjustment.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Do not introduce discounts before presenting the investment and identifying a reason for a pricing adjustment."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "When should pricing adjustments be considered?",
         "choices": [
          "After presenting pricing and identifying a legitimate objection",
          "During warm-up",
          "Before design",
          "Before the customer sees the investment"
         ],
         "answer": 0,
         "explain": "Do not introduce discounts before presenting the investment and identifying a reason for a pricing adjustment."
        }
       ]
      },
      "legacySlug": "sales10-07.11"
     },
     {
      "title": "The Power of Silence",
      "emoji": "✅",
      "summary": "After asking a Pre-Close question, stop talking and allow the customer to respond.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "After asking a Pre-Close question, stop talking and allow the customer to respond. Do not answer your own question or introduce unnecessary concessions."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should follow a conditional commitment question?",
         "choices": [
          "An immediate discount",
          "Financing explanations",
          "Allow the customer to respond",
          "Answer for the customer"
         ],
         "answer": 2,
         "explain": "After asking a Pre-Close question, stop talking and allow the customer to respond. Do not answer your own question or introduce unnecessary concessions."
        }
       ]
      },
      "legacySlug": "sales10-07.12"
     },
     {
      "title": "Recognizing Customer Readiness",
      "emoji": "✅",
      "summary": "Recognize positive buying signals, confirm the customer's intentions, and transition into pricing when appropriate.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Recognize positive buying signals, confirm the customer's intentions, and transition into pricing when appropriate."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What if the customer says they love everything and it depends on price?",
         "choices": [
          "Automatically discount",
          "Confirm the remaining investment concern and transition into Closing",
          "Restart the presentation",
          "Collect payment"
         ],
         "answer": 1,
         "explain": "Recognize positive buying signals, confirm the customer's intentions, and transition into pricing when appropriate."
        }
       ]
      },
      "legacySlug": "sales10-07.13"
     },
     {
      "title": "Transition Into Closing",
      "emoji": "✅",
      "summary": "Recap the areas of customer confidence and transition into the investment presentation with confidence.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Recap the areas of customer confidence and transition into the investment presentation with confidence."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What follows Pre-Close?",
         "choices": [
          "Company Story",
          "Inspection",
          "Contract Signing",
          "Closing"
         ],
         "answer": 3,
         "explain": "Recap the areas of customer confidence and transition into the investment presentation with confidence."
        }
       ]
      },
      "legacySlug": "sales10-07.14"
     }
    ]
   }
  ],
  "guide": {
   "objective": "Establish customer buy-in, identify unresolved concerns, isolate purchasing objections, and prepare for the investment presentation.",
   "standard": "Never present a price to find out if the customer wants the project. Find out if the customer wants the project, then present the investment.",
   "mistakes": [
    "Skipping Pre-Close",
    "Assuming design or company buy-in",
    "Ignoring product concerns",
    "Failing to isolate objections",
    "Discounting prematurely",
    "Calling MOD prematurely",
    "Talking over customer responses",
    "Treating conditional commitment as a completed sale"
   ],
   "checklist": [
    "Design satisfaction",
    "product selection",
    "installation confidence",
    "warranty understanding",
    "company confidence",
    "unresolved concerns addressed",
    "investment isolated",
    "conditional commitment requested",
    "customer response allowed",
    "no premature discounts",
    "Pre-Close completed before pricing"
   ],
   "coachFor": "Presenting price without buy-in (Pre-Close)"
  }
 },
 {
  "key": "sales10-08-closing",
  "title": "08. Closing",
  "emoji": "🎯",
  "audience": "team",
  "status": "published",
  "summary": "Confidently present the investment, identify objections, communicate appropriate solutions, and earn the customer's business during the appointment.",
  "assign": {
   "roles": [
    "sales_rep",
    "sales_manager"
   ],
   "dueDays": 30
  },
  "modules": [
   {
    "title": "Closing",
    "summary": "Confidently present the investment, identify objections, communicate appropriate solutions, and earn the customer's business during the appointment.",
    "lessons": [
     {
      "title": "The One-Call Close",
      "emoji": "🎯",
      "summary": "Ryze operates using a one-call close sales model.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Ryze operates using a one-call close sales model. The objective is to complete the entire sales process and earn the customer's business during the initial appointment without inappropriate pressure."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is the objective of the one-call close?",
         "choices": [
          "Deliver an estimate and leave",
          "Earn the customer's business during the initial appointment",
          "Pressure every customer",
          "Automatically offer the lowest price"
         ],
         "answer": 1,
         "explain": "Ryze operates using a one-call close sales model. The objective is to complete the entire sales process and earn the customer's business during the initial appointment without inappropriate pressure."
        }
       ]
      },
      "legacySlug": "sales10-08.01"
     },
     {
      "title": "Reviewing the Project Scope",
      "emoji": "🎯",
      "summary": "Before presenting pricing, briefly review the approved design, selected products, installation requirements, included services, and applicable warranties.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Before presenting pricing, briefly review the approved design, selected products, installation requirements, included services, and applicable warranties."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should precede the investment presentation?",
         "choices": [
          "Commission calculations",
          "Maximum discount disclosure",
          "Installer payout discussions",
          "A recap of the agreed scope and value"
         ],
         "answer": 3,
         "explain": "Before presenting pricing, briefly review the approved design, selected products, installation requirements, included services, and applicable warranties."
        }
       ]
      },
      "legacySlug": "sales10-08.02"
     },
     {
      "title": "Presenting the Investment Confidently",
      "emoji": "🎯",
      "summary": "Present the investment clearly, directly, and without apologizing.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Present the investment clearly, directly, and without apologizing."
       },
       {
        "title": "Word track",
        "body": "\"For everything we've designed, including the products, installation, and warranties we've discussed, your total investment comes out to $24,875.\""
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should the investment be presented?",
         "choices": [
          "Confidently and clearly",
          "Apologetically",
          "With an immediate discount",
          "Without revealing the total price"
         ],
         "answer": 0,
         "explain": "Present the investment clearly, directly, and without apologizing."
        }
       ]
      },
      "legacySlug": "sales10-08.03"
     },
     {
      "title": "Silence After Presenting Price",
      "emoji": "🎯",
      "summary": "After presenting pricing, stop talking and allow the customer to respond.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "After presenting pricing, stop talking and allow the customer to respond. Silence is not automatically a pricing objection."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should happen immediately after presenting price?",
         "choices": [
          "Offer a discount",
          "Call MOD",
          "Allow the customer to respond",
          "Remove products"
         ],
         "answer": 2,
         "explain": "After presenting pricing, stop talking and allow the customer to respond. Silence is not automatically a pricing objection."
        }
       ]
      },
      "legacySlug": "sales10-08.04"
     },
     {
      "title": "Asking for the Business",
      "emoji": "🎯",
      "summary": "Every completed presentation must include a direct closing attempt.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Every completed presentation must include a direct closing attempt."
       },
       {
        "title": "Word track",
        "body": "\"Are you guys comfortable moving forward with everything we've put together?\""
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What must representatives do after completing the presentation?",
         "choices": [
          "Wait for the customer to request a contract",
          "Ask for the business",
          "Automatically email the estimate",
          "Leave without asking for a decision"
         ],
         "answer": 1,
         "explain": "Every completed presentation must include a direct closing attempt."
        }
       ]
      },
      "legacySlug": "sales10-08.05"
     },
     {
      "title": "Recognizing Buying Signals",
      "emoji": "🎯",
      "summary": "Recognize customer questions about deposits, financing, installation timing, selections, and next steps as potential buying signals.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Recognize customer questions about deposits, financing, installation timing, selections, and next steps as potential buying signals. Confirm intent before proceeding."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should follow a customer asking about the deposit?",
         "choices": [
          "Restart the Company Story",
          "Ignore the question",
          "Automatically discount",
          "Explain the payment requirements and confirm readiness"
         ],
         "answer": 3,
         "explain": "Recognize customer questions about deposits, financing, installation timing, selections, and next steps as potential buying signals. Confirm intent before proceeding."
        }
       ]
      },
      "legacySlug": "sales10-08.06"
     },
     {
      "title": "Understanding the Actual Objection",
      "emoji": "🎯",
      "summary": "Determine whether hesitation involves price, value, company trust, product selection, timing, another decision-maker, or something else.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Determine whether hesitation involves price, value, company trust, product selection, timing, another decision-maker, or something else."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is the first step in addressing an objection?",
         "choices": [
          "Understand the actual concern",
          "Offer the maximum discount",
          "End the appointment",
          "Call MOD without information"
         ],
         "answer": 0,
         "explain": "Determine whether hesitation involves price, value, company trust, product selection, timing, another decision-maker, or something else."
        }
       ]
      },
      "legacySlug": "sales10-08.07"
     },
     {
      "title": "Overcoming Price Objections",
      "emoji": "🎯",
      "summary": "Determine whether the concern involves overall affordability, monthly payments, or perceived value.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Determine whether the concern involves overall affordability, monthly payments, or perceived value."
       },
       {
        "title": "Word track",
        "body": "\"When you say it's more than you were expecting, is it that the investment is outside your budget, or is it that you're having a hard time seeing the value compared to what you were expecting?\""
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should be established when pricing is challenged?",
         "choices": [
          "Maximum commission",
          "Which standards can be eliminated",
          "The customer's actual financial or value concern",
          "Whether the customer should be removed from the pipeline"
         ],
         "answer": 2,
         "explain": "Determine whether the concern involves overall affordability, monthly payments, or perceived value."
        }
       ]
      },
      "legacySlug": "sales10-08.08"
     },
     {
      "title": "We Need to Think About It",
      "emoji": "🎯",
      "summary": "Identify what the customer needs to consider.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Identify what the customer needs to consider. Address specific concerns while respecting the customer's decision to take additional time."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is the appropriate first response?",
         "choices": [
          "Immediately reduce price",
          "Ask what specifically they need to consider",
          "Fabricate an offer expiration",
          "Immediately leave"
         ],
         "answer": 1,
         "explain": "Identify what the customer needs to consider. Address specific concerns while respecting the customer's decision to take additional time."
        }
       ]
      },
      "legacySlug": "sales10-08.09"
     },
     {
      "title": "Additional Estimates",
      "emoji": "🎯",
      "summary": "Understand what the customer hopes to learn through additional consultations.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Understand what the customer hopes to learn through additional consultations. Help them compare actual value without criticizing competitors."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should additional-estimate objections be handled?",
         "choices": [
          "Guarantee competitors are inferior",
          "Match every price",
          "Demand cancellation of other appointments",
          "Identify what the customer hopes to accomplish through comparisons"
         ],
         "answer": 3,
         "explain": "Understand what the customer hopes to learn through additional consultations. Help them compare actual value without criticizing competitors."
        }
       ]
      },
      "legacySlug": "sales10-08.10"
     },
     {
      "title": "Lower Competing Estimates",
      "emoji": "🎯",
      "summary": "Compare relevant product specifications, demolition, quantities, installation methods, accessories, warranties, exclusions, and total scope.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Compare relevant product specifications, demolition, quantities, installation methods, accessories, warranties, exclusions, and total scope."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should be established before comparing prices?",
         "choices": [
          "Whether the proposals are comparable in scope and value",
          "Competitor employee count",
          "Competitor showroom size",
          "The competitor's commission"
         ],
         "answer": 0,
         "explain": "Compare relevant product specifications, demolition, quantities, installation methods, accessories, warranties, exclusions, and total scope."
        }
       ]
      },
      "legacySlug": "sales10-08.11"
     },
     {
      "title": "Financing as a Payment Solution",
      "emoji": "🎯",
      "summary": "Present approved financing as an available payment option alongside paying outright.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Present approved financing as an available payment option alongside paying outright. Never guarantee approval or invent rates, payments, or terms."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should financing be introduced?",
         "choices": [
          "Only to customers who appear unable to afford the project",
          "With guaranteed approval",
          "As an available payment option",
          "Using invented financing rates"
         ],
         "answer": 2,
         "explain": "Present approved financing as an available payment option alongside paying outright. Never guarantee approval or invent rates, payments, or terms."
        }
       ]
      },
      "legacySlug": "sales10-08.12"
     },
     {
      "title": "Protecting the Original Design",
      "emoji": "🎯",
      "summary": "Before removing desired features, explore appropriate financing, authorized pricing adjustments, or suitable product alternatives.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Before removing desired features, explore appropriate financing, authorized pricing adjustments, or suitable product alternatives. Consider project phasing when necessary."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should precede removing desired features?",
         "choices": [
          "Automatically remove the highest-priced product",
          "Explore appropriate payment and pricing solutions",
          "Reduce installation standards",
          "Remove warranties"
         ],
         "answer": 1,
         "explain": "Before removing desired features, explore appropriate financing, authorized pricing adjustments, or suitable product alternatives. Consider project phasing when necessary."
        }
       ]
      },
      "legacySlug": "sales10-08.13"
     },
     {
      "title": "Never Discount Without a Reason",
      "emoji": "🎯",
      "summary": "Discounts are strategic closing tools.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Discounts are strategic closing tools. They are not automatic, and representatives must never negotiate against themselves."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "When should a discount be considered?",
         "choices": [
          "During warm-up",
          "Before presenting pricing",
          "Automatically on every appointment",
          "After identifying a legitimate pricing objection"
         ],
         "answer": 3,
         "explain": "Discounts are strategic closing tools. They are not automatic, and representatives must never negotiate against themselves."
        }
       ]
      },
      "legacySlug": "sales10-08.14"
     },
     {
      "title": "Discount Authorization",
      "emoji": "🎯",
      "summary": "Representatives can independently authorize a maximum total discount of 10%.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Representatives can independently authorize a maximum total discount of 10%.\n\nAny discount exceeding 10% requires MOD approval. The MOD can approve up to 15% total; above that needs David or a Super Admin."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is the representative's independent discount authority?",
         "choices": [
          "10%",
          "7%",
          "15%",
          "20%"
         ],
         "answer": 0,
         "explain": "Representatives can independently authorize a maximum total discount of 10%."
        }
       ]
      },
      "legacySlug": "sales10-08.15"
     },
     {
      "title": "Conditional Closing Questions",
      "emoji": "🎯",
      "summary": "Before offering an additional discount or requesting management assistance, determine whether resolving the stated objection would allow the customer to proceed",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Before offering an additional discount or requesting management assistance, determine whether resolving the stated objection would allow the customer to proceed."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Why obtain conditional purchasing intent?",
         "choices": [
          "To legally bind the customer",
          "To authorize payment",
          "To establish whether resolving the concern would help earn the sale",
          "To skip contract review"
         ],
         "answer": 2,
         "explain": "Before offering an additional discount or requesting management assistance, determine whether resolving the stated objection would allow the customer to proceed."
        }
       ]
      },
      "legacySlug": "sales10-08.16"
     },
     {
      "title": "Joint Purchasing Decisions",
      "emoji": "🎯",
      "summary": "Identify required decision-makers and attempt to appropriately include them.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Identify required decision-makers and attempt to appropriately include them. Never pressure a customer into bypassing another required participant."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should happen if another decision-maker is needed?",
         "choices": [
          "Ignore them",
          "Attempt to appropriately involve them",
          "Automatically discount",
          "Sign on their behalf"
         ],
         "answer": 1,
         "explain": "Identify required decision-makers and attempt to appropriately include them. Never pressure a customer into bypassing another required participant."
        }
       ]
      },
      "legacySlug": "sales10-08.17"
     },
     {
      "title": "Maintaining Confidence During Objections",
      "emoji": "🎯",
      "summary": "Remain professional, calm, and positive.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Remain professional, calm, and positive. Listen, clarify concerns, explain relevant value, and provide appropriate solutions."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should pricing challenges be handled?",
         "choices": [
          "Become defensive",
          "Criticize the customer",
          "Immediately abandon the appointment",
          "Remain professional and address the actual concern"
         ],
         "answer": 3,
         "explain": "Remain professional, calm, and positive. Listen, clarify concerns, explain relevant value, and provide appropriate solutions."
        }
       ]
      },
      "legacySlug": "sales10-08.18"
     },
     {
      "title": "Preparing for the MOD Call",
      "emoji": "🎯",
      "summary": "Establish the project scope, original investment, current pricing, discounts already offered, customer objection, financial expectations, financing consideratio",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Establish the project scope, original investment, current pricing, discounts already offered, customer objection, financial expectations, financing considerations, and conditional purchasing intent."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What information should be prepared?",
         "choices": [
          "Current pricing, project scope, actual objection, and purchasing intent",
          "Customer name only",
          "Square footage only",
          "Commission only"
         ],
         "answer": 0,
         "explain": "Establish the project scope, original investment, current pricing, discounts already offered, customer objection, financial expectations, financing considerations, and conditional purchasing intent."
        }
       ]
      },
      "legacySlug": "sales10-08.19"
     },
     {
      "title": "Transition Into MOD or Contract Signing",
      "emoji": "🎯",
      "summary": "If the representative closes independently within authorized pricing limits, proceed into Contract Signing.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "If the representative closes independently within authorized pricing limits, proceed into Contract Signing.\n\nIf the representative cannot close independently, a MOD call is mandatory before leaving."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is required when the representative cannot independently close?",
         "choices": [
          "Immediately email the proposal and leave",
          "Automatically offer 15%",
          "Complete the mandatory MOD call",
          "Mark the opportunity lost"
         ],
         "answer": 2,
         "explain": "If the representative closes independently within authorized pricing limits, proceed into Contract Signing."
        }
       ]
      },
      "legacySlug": "sales10-08.20"
     }
    ]
   }
  ],
  "guide": {
   "objective": "Confidently present the investment, identify objections, communicate appropriate solutions, and earn the customer's business during the appointment.",
   "standard": "We are closers, not quote generators. Never confuse delivering an estimate with completing a sales appointment.",
   "mistakes": [
    "Apologizing for pricing",
    "Discounting before customers respond",
    "Failing to ask for the business",
    "Assuming every objection is price",
    "Giving away maximum discounts",
    "Overlooking financing",
    "Prematurely removing products",
    "Compromising installation standards",
    "Arguing",
    "Unauthorized discounts",
    "False urgency",
    "Leaving an unsold appointment without calling MOD"
   ],
   "checklist": [
    "Project recap",
    "confident pricing",
    "customer response allowed",
    "direct closing attempt",
    "buying signals",
    "objection identification",
    "objection handling",
    "reinforced value",
    "financing when appropriate",
    "authorized discounts",
    "conditional intent",
    "mandatory MOD call when applicable",
    "professionalism"
   ],
   "coachFor": "Weak closing or objection handling"
  }
 },
 {
  "key": "sales10-09-mod-call",
  "title": "09. MOD Call",
  "emoji": "📞",
  "audience": "team",
  "status": "published",
  "summary": "Effectively utilize the Manager on Duty to overcome objections, obtain authorized pricing assistance, and give Ryze the best opportunity to earn every customer's business.",
  "assign": {
   "roles": [
    "sales_rep",
    "sales_manager"
   ],
   "dueDays": 30
  },
  "modules": [
   {
    "title": "MOD Call",
    "summary": "Effectively utilize the Manager on Duty to overcome objections, obtain authorized pricing assistance, and give Ryze the best opportunity to earn every customer's business.",
    "lessons": [
     {
      "title": "Understanding the MOD",
      "emoji": "📞",
      "summary": "The MOD is an additional closing resource responsible for supporting representatives, addressing objections, identifying solutions, reviewing pricing, and prote",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "The MOD is an additional closing resource responsible for supporting representatives, addressing objections, identifying solutions, reviewing pricing, and protecting profitability."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is the purpose of the MOD?",
         "choices": [
          "Calculate commissions",
          "Support closing opportunities while protecting profitability",
          "Automatically discount every project",
          "Replace the representative"
         ],
         "answer": 1,
         "explain": "The MOD is an additional closing resource responsible for supporting representatives, addressing objections, identifying solutions, reviewing pricing, and protecting profitability."
        }
       ]
      },
      "legacySlug": "sales10-09.01"
     },
     {
      "title": "Completing the Previous Eight Steps",
      "emoji": "📞",
      "summary": "Execute the sales process before relying on management to overcome objections.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Execute the sales process before relying on management to overcome objections. The MOD should not have to compensate for consistently incomplete discovery or weak presentations."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should precede MOD closing assistance?",
         "choices": [
          "Maximum discounting",
          "Measurements only",
          "An unfinished estimate",
          "Execution of the previous sales steps"
         ],
         "answer": 3,
         "explain": "Execute the sales process before relying on management to overcome objections. The MOD should not have to compensate for consistently incomplete discovery or weak presentations."
        }
       ]
      },
      "legacySlug": "sales10-09.02"
     },
     {
      "title": "Mandatory MOD Call",
      "emoji": "📞",
      "summary": "Every appointment the representative cannot independently close requires a MOD call before leaving.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Every appointment the representative cannot independently close requires a MOD call before leaving.\n\nThis includes customers who need additional estimates, want to think about it, have financial concerns, are not ready, need another decision-maker, or have any other unresolved objection.\n\nIndependently closed deals within representative authority do not require a MOD call."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "When is a MOD call mandatory?",
         "choices": [
          "Every appointment the representative cannot independently close",
          "Only on projects exceeding $20,000",
          "Only when the customer requests a discount",
          "Only when the representative believes management can help"
         ],
         "answer": 0,
         "explain": "Every appointment the representative cannot independently close requires a MOD call before leaving."
        }
       ]
      },
      "legacySlug": "sales10-09.03"
     },
     {
      "title": "Preparing the MOD Information",
      "emoji": "📞",
      "summary": "Prepare the customer's name, project scope, original investment, current price, previously offered discounts, actual objection, desired investment, financing di",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Prepare the customer's name, project scope, original investment, current price, previously offered discounts, actual objection, desired investment, financing discussions, and purchasing intent."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What information is required?",
         "choices": [
          "Representative schedule",
          "Customer occupation",
          "Project scope, accurate pricing, objection, and purchasing intent",
          "Commission percentage only"
         ],
         "answer": 2,
         "explain": "Prepare the customer's name, project scope, original investment, current price, previously offered discounts, actual objection, desired investment, financing discussions, and purchasing intent."
        }
       ]
      },
      "legacySlug": "sales10-09.04"
     },
     {
      "title": "Establishing Conditional Commitment",
      "emoji": "📞",
      "summary": "Before requesting a pricing exception, determine whether resolving the financial concern would meaningfully help earn the sale.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Before requesting a pricing exception, determine whether resolving the financial concern would meaningfully help earn the sale."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Why establish conditional commitment?",
         "choices": [
          "Legally bind the customer",
          "Understand whether resolving the objection would help close the deal",
          "Guarantee financing",
          "Avoid explaining the scope"
         ],
         "answer": 1,
         "explain": "Before requesting a pricing exception, determine whether resolving the financial concern would meaningfully help earn the sale."
        }
       ]
      },
      "legacySlug": "sales10-09.05"
     },
     {
      "title": "Positioning the MOD Professionally",
      "emoji": "📞",
      "summary": "Introduce management as an additional resource, not someone who automatically makes projects cheaper.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Introduce management as an additional resource, not someone who automatically makes projects cheaper."
       },
       {
        "title": "Word track",
        "body": "\"I know we've put together something you guys really like. Let me reach out to my manager, explain what we've put together, and see what options we have available.\""
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should the MOD be positioned?",
         "choices": [
          "Automatic discount provider",
          "Someone who fixes overpriced estimates",
          "A guaranteed price-match resource",
          "An additional management resource"
         ],
         "answer": 3,
         "explain": "Introduce management as an additional resource, not someone who automatically makes projects cheaper."
        }
       ]
      },
      "legacySlug": "sales10-09.06"
     },
     {
      "title": "Communicating With the MOD",
      "emoji": "📞",
      "summary": "Communicate accurately, clearly, and efficiently.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Communicate accurately, clearly, and efficiently.\n\nThe requested $28,000 investment is approximately 13.85% below the original price and falls within MOD authority if approved."
       },
       {
        "title": "Example MOD call",
        "body": "\"Hey, I've got a customer here in Gilbert. We're doing 1,200 square feet of artificial turf, 800 square feet of pavers, and a solid roof pergola.\n\nOur original investment was $32,500. I've applied my authorized 7% discount, bringing the investment to $30,225.\n\nThey love the design, they're comfortable with our company and products, and their stated concern is the investment. They're looking to be around $28,000, and they've indicated that if we can make that work, they're comfortable moving forward today. What options do we have?\""
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What makes a MOD call effective?",
         "choices": [
          "Accurate pricing, project details, objections, and purchasing intent",
          "Requesting the biggest possible discount",
          "Hiding previous discounts",
          "Providing incomplete information"
         ],
         "answer": 0,
         "explain": "Communicate accurately, clearly, and efficiently."
        }
       ]
      },
      "legacySlug": "sales10-09.07"
     },
     {
      "title": "Understanding Discount Authorization",
      "emoji": "📞",
      "summary": "Any discount above 10% requires MOD approval.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "| Position | Maximum total discount |\n| --- | --- |\n| Sales Representative | 10% |\n| MOD | 15% |\n\nAny discount above 10% requires MOD approval. The total discount cannot exceed 15% without David or a Super Admin."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Who must authorize a 12% discount?",
         "choices": [
          "Installation department",
          "Representative independently",
          "MOD",
          "Customer"
         ],
         "answer": 2,
         "explain": "Any discount above 10% requires MOD approval. The total discount cannot exceed 15% without David or a Super Admin."
        }
       ]
      },
      "legacySlug": "sales10-09.08"
     },
     {
      "title": "Financial Impact of Discounts",
      "emoji": "📞",
      "summary": "Teach representatives how discounts affect contract revenue.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Discounts reduce contract revenue. Discounts are calculated from the original investment.\n\n| Original investment | Discount | Discount amount | Final investment |\n| --- | --- | --- | --- |\n| $30,000 | 5% | $1,500 | $28,500 |\n| $30,000 | 7% | $2,100 | $27,900 |\n| $30,000 | 10% | $3,000 | $27,000 |\n| $30,000 | 12% | $3,600 | $26,400 |\n| $30,000 | 15% | $4,500 | $25,500 |"
       },
       {
        "title": "Try it",
        "body": "Use the discount calculator: enter the original investment and a discount to see the discount amount, the final investment and who has to approve it. It is for training only and never approves a discount.",
        "media": [
         {
          "type": "link",
          "url": "/academy/p/sales10/reference/discount-calculator",
          "caption": "Open the discount calculator"
         }
        ]
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is the final investment on a $30,000 project with a 15% discount?",
         "choices": [
          "$24,000",
          "$25,500",
          "$27,900",
          "$26,500"
         ],
         "answer": 1,
         "explain": "Teach representatives how discounts affect contract revenue. Discounts are calculated from the original investment."
        }
       ]
      },
      "legacySlug": "sales10-09.09"
     },
     {
      "title": "MOD Is Not Just for Discounts",
      "emoji": "📞",
      "summary": "Management can help address affordability, company confidence, product uncertainty, installation concerns, scheduling, competing estimates, and other purchasing",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Management can help address affordability, company confidence, product uncertainty, installation concerns, scheduling, competing estimates, and other purchasing objections."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should MOD do when the objection is unrelated to price?",
         "choices": [
          "Automatically discount",
          "Reduce installation standards",
          "Ignore the objection",
          "Address the actual concern"
         ],
         "answer": 3,
         "explain": "Management can help address affordability, company confidence, product uncertainty, installation concerns, scheduling, competing estimates, and other purchasing objections."
        }
       ]
      },
      "legacySlug": "sales10-09.10"
     },
     {
      "title": "MOD Speaking With the Customer",
      "emoji": "📞",
      "summary": "When appropriate, and with customer permission, facilitate direct communication between management and the customer.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "When appropriate, and with customer permission, facilitate direct communication between management and the customer."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is the benefit of direct MOD communication?",
         "choices": [
          "Another opportunity to address concerns and establish confidence",
          "A guaranteed sale",
          "Elimination of representative responsibilities",
          "An automatic discount"
         ],
         "answer": 0,
         "explain": "When appropriate, and with customer permission, facilitate direct communication between management and the customer."
        }
       ]
      },
      "legacySlug": "sales10-09.11"
     },
     {
      "title": "Never Undermine Management",
      "emoji": "📞",
      "summary": "Representatives and management must communicate a unified message.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Representatives and management must communicate a unified message. Handle internal disagreements privately and respect authorized decisions."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What if the representative disagrees with the MOD?",
         "choices": [
          "Criticize management",
          "Override the decision",
          "Maintain professionalism and discuss privately",
          "Promise unauthorized pricing"
         ],
         "answer": 2,
         "explain": "Representatives and management must communicate a unified message. Handle internal disagreements privately and respect authorized decisions."
        }
       ]
      },
      "legacySlug": "sales10-09.12"
     },
     {
      "title": "Presenting an Approved Offer",
      "emoji": "📞",
      "summary": "Present the authorized investment confidently, explain any applicable scope changes, and directly ask for the business again.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Present the authorized investment confidently, explain any applicable scope changes, and directly ask for the business again."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What follows a MOD-approved offer?",
         "choices": [
          "Another automatic discount",
          "A direct closing attempt",
          "Immediate departure",
          "Unauthorized scheduling"
         ],
         "answer": 1,
         "explain": "Present the authorized investment confidently, explain any applicable scope changes, and directly ask for the business again."
        }
       ]
      },
      "legacySlug": "sales10-09.13"
     },
     {
      "title": "Never Create False Urgency",
      "emoji": "📞",
      "summary": "Only communicate legitimate offer expiration dates, scheduling constraints, or approved pricing conditions.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Only communicate legitimate offer expiration dates, scheduling constraints, or approved pricing conditions. Never fabricate urgency."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "When can an offer expiration be communicated?",
         "choices": [
          "Whenever the customer hesitates",
          "Whenever the representative wants a faster close",
          "Every time MOD approves a discount",
          "When an actual authorized expiration exists"
         ],
         "answer": 3,
         "explain": "Only communicate legitimate offer expiration dates, scheduling constraints, or approved pricing conditions. Never fabricate urgency."
        }
       ]
      },
      "legacySlug": "sales10-09.14"
     },
     {
      "title": "Documenting the MOD Call",
      "emoji": "📞",
      "summary": "Document management contact, customer objection, original and revised pricing, approved discounts, solutions discussed, final outcome, and follow-up requirement",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Document management contact, customer objection, original and revised pricing, approved discounts, solutions discussed, final outcome, and follow-up requirements in RyzeOS using available functionality."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Why document the call?",
         "choices": [
          "Accountability, pricing accuracy, and sales visibility",
          "To replace the contract",
          "To approve future discounts automatically",
          "To eliminate follow-up"
         ],
         "answer": 0,
         "explain": "Document management contact, customer objection, original and revised pricing, approved discounts, solutions discussed, final outcome, and follow-up requirements in RyzeOS using available functionality."
        }
       ]
      },
      "legacySlug": "sales10-09.15"
     },
     {
      "title": "Unsuccessful MOD Call",
      "emoji": "📞",
      "summary": "When management assistance does not result in a sale, maintain professionalism, document the outcome, and establish appropriate follow-up.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "When management assistance does not result in a sale, maintain professionalism, document the outcome, and establish appropriate follow-up. Respect the customer's decision."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What follows an unsuccessful MOD call?",
         "choices": [
          "Frustration with the customer",
          "Unauthorized discounting",
          "Documentation, professionalism, and appropriate follow-up",
          "Deleting the opportunity"
         ],
         "answer": 2,
         "explain": "When management assistance does not result in a sale, maintain professionalism, document the outcome, and establish appropriate follow-up. Respect the customer's decision."
        }
       ]
      },
      "legacySlug": "sales10-09.16"
     },
     {
      "title": "Transition Into Contract Signing",
      "emoji": "📞",
      "summary": "Once the customer agrees to proceed, confirm approved scope and pricing and transition into Contract Signing.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Once the customer agrees to proceed, confirm approved scope and pricing and transition into Contract Signing.\n\nDo not continue negotiating after obtaining agreement."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What follows customer agreement?",
         "choices": [
          "Additional discounts",
          "Confirm approved scope and complete Contract Signing",
          "Send the contract several days later without explanation",
          "Begin construction without an agreement"
         ],
         "answer": 1,
         "explain": "Once the customer agrees to proceed, confirm approved scope and pricing and transition into Contract Signing."
        }
       ]
      },
      "legacySlug": "sales10-09.17"
     }
    ]
   }
  ],
  "guide": {
   "objective": "Effectively utilize the Manager on Duty to overcome objections, obtain authorized pricing assistance, and give Ryze the best opportunity to earn every customer's business.",
   "standard": "10% representative authority. 15% maximum MOD authority. Every independently unclosed appointment requires a MOD call.",
   "mistakes": [
    "Leaving without calling MOD",
    "Incomplete sales execution",
    "Treating MOD exclusively as a discount department",
    "Failing to identify objections",
    "Inaccurate pricing information",
    "Unauthorized discounts",
    "Undermining management",
    "Failing to ask for the business again",
    "Poor documentation",
    "Continuing to negotiate after customer agreement"
   ],
   "checklist": [
    "Initial closing attempt",
    "actual objection",
    "conditional intent where applicable",
    "professional MOD introduction",
    "mandatory MOD call on unsold appointments",
    "accurate pricing",
    "management guidance utilized",
    "unified company message",
    "approved offer presented",
    "direct closing attempt",
    "professionalism",
    "appropriate final disposition"
   ],
   "coachFor": "Leaving without a MOD call / discount policy issues",
   "closing": "Team Over Self."
  }
 },
 {
  "key": "sales10-10-contract-signing",
  "title": "10. Contract Signing & Post-Close Questions",
  "emoji": "✍️",
  "audience": "team",
  "status": "published",
  "summary": "Professionally finalize the sale, verify project accuracy, complete contract and payment requirements, reinforce customer confidence, and create a seamless transition into operations.",
  "assign": {
   "roles": [
    "sales_rep",
    "sales_manager"
   ],
   "dueDays": 30
  },
  "modules": [
   {
    "title": "Contract Signing & Post-Close Questions",
    "summary": "Professionally finalize the sale, verify project accuracy, complete contract and payment requirements, reinforce customer confidence, and create a seamless transition into operations.",
    "lessons": [
     {
      "title": "Recognizing When the Sale Is Made",
      "emoji": "✍️",
      "summary": "Once the customer agrees to purchase, stop selling and transition into contract signing.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Once the customer agrees to purchase, stop selling and transition into contract signing. Do not introduce unnecessary discounts or new objections."
       },
       {
        "title": "Word track",
        "body": "\"Awesome! I'm excited to get this backyard started for you guys. Let's get everything officially taken care of and go over what happens from here.\""
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should happen after the customer agrees to purchase?",
         "choices": [
          "Offer another discount",
          "Transition into Contract Signing",
          "Restart the product demonstration",
          "Introduce additional products"
         ],
         "answer": 1,
         "explain": "Once the customer agrees to purchase, stop selling and transition into contract signing. Do not introduce unnecessary discounts or new objections."
        }
       ]
      },
      "legacySlug": "sales10-10.01"
     },
     {
      "title": "Reinforcing the Customer's Decision",
      "emoji": "✍️",
      "summary": "Reconnect customers with their original vision and express genuine enthusiasm for their project.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Reconnect customers with their original vision and express genuine enthusiasm for their project."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Why reinforce the customer's decision?",
         "choices": [
          "Increase pricing",
          "Reopen negotiations",
          "Sell additional products",
          "Establish confidence and excitement"
         ],
         "answer": 3,
         "explain": "Reconnect customers with their original vision and express genuine enthusiasm for their project."
        }
       ]
      },
      "legacySlug": "sales10-10.02"
     },
     {
      "title": "Verifying Customer Information",
      "emoji": "✍️",
      "summary": "Verify legal names, property address, contact information, required contract signers, and applicable billing information.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Verify legal names, property address, contact information, required contract signers, and applicable billing information."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "When should customer information be verified?",
         "choices": [
          "Before completing the contract",
          "After installation",
          "When final payment is due",
          "Only when a correction is requested"
         ],
         "answer": 0,
         "explain": "Verify legal names, property address, contact information, required contract signers, and applicable billing information."
        }
       ]
      },
      "legacySlug": "sales10-10.03"
     },
     {
      "title": "Reviewing Final Project Scope",
      "emoji": "✍️",
      "summary": "Ensure all agreed products, quantities, demolition, accessories, design features, applicable utilities, exclusions, additional charges, and commitments are accu",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Ensure all agreed products, quantities, demolition, accessories, design features, applicable utilities, exclusions, additional charges, and commitments are accurately documented.\n\nClearly identify any pending selections."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should agreed project features be handled?",
         "choices": [
          "Verbally communicate them later",
          "Assume they are included",
          "Accurately document them in the agreement",
          "Omit them to simplify the contract"
         ],
         "answer": 2,
         "explain": "Ensure all agreed products, quantities, demolition, accessories, design features, applicable utilities, exclusions, additional charges, and commitments are accurately documented."
        }
       ]
      },
      "legacySlug": "sales10-10.04"
     },
     {
      "title": "Verifying Final Pricing",
      "emoji": "✍️",
      "summary": "Confirm that the final investment matches the agreed amount.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Confirm that the final investment matches the agreed amount. Representatives can approve up to 10%; discounts exceeding 10% require MOD approval, with a MOD maximum total discount of 15% (above that needs David or a Super Admin)."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is required for a 12% discount?",
         "choices": [
          "No additional approval",
          "MOD authorization",
          "Installer authorization",
          "Customer approval alone"
         ],
         "answer": 1,
         "explain": "Confirm that the final investment matches the agreed amount. Representatives can approve up to 10%; discounts exceeding 10% require MOD approval, with a MOD maximum total discount of 15% (above that needs David or a Super Admin)."
        }
       ]
      },
      "legacySlug": "sales10-10.05"
     },
     {
      "title": "Reviewing the Final Design",
      "emoji": "✍️",
      "summary": "Review the final design with the customer and confirm that all agreed changes are reflected in the approved layout and project scope.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Review the final design with the customer and confirm that all agreed changes are reflected in the approved layout and project scope."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What if the design changed during Closing?",
         "choices": [
          "Ignore the change",
          "Verbally notify the installer later",
          "Leave the original design unchanged",
          "Update the design and agreement"
         ],
         "answer": 3,
         "explain": "Review the final design with the customer and confirm that all agreed changes are reflected in the approved layout and project scope."
        }
       ]
      },
      "legacySlug": "sales10-10.06"
     },
     {
      "title": "Included and Excluded Services",
      "emoji": "✍️",
      "summary": "Clearly explain included and excluded services, particularly electrical, gas, plumbing, permitting, HOA approvals, demolition, accessories, and customer-supplie",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Clearly explain included and excluded services, particularly electrical, gas, plumbing, permitting, HOA approvals, demolition, accessories, and customer-supplied items."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What if a customer assumes an excluded service is included?",
         "choices": [
          "Clarify and appropriately adjust the scope before signing",
          "Allow the misunderstanding",
          "Leave it for installers",
          "Ignore it"
         ],
         "answer": 0,
         "explain": "Clearly explain included and excluded services, particularly electrical, gas, plumbing, permitting, HOA approvals, demolition, accessories, and customer-supplied items."
        }
       ]
      },
      "legacySlug": "sales10-10.07"
     },
     {
      "title": "Reviewing the Contract",
      "emoji": "✍️",
      "summary": "Professionally walk customers through the agreement, project scope, investment, payment requirements, and relevant terms.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Professionally walk customers through the agreement, project scope, investment, payment requirements, and relevant terms. Allow sufficient review time and accurately communicate applicable cancellation rights and required notices."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should the contract be presented?",
         "choices": [
          "Tell the customer to sign without reading",
          "Skip relevant terms",
          "Review the agreement and allow questions",
          "Sign for the customer"
         ],
         "answer": 2,
         "explain": "Professionally walk customers through the agreement, project scope, investment, payment requirements, and relevant terms. Allow sufficient review time and accurately communicate applicable cancellation rights and required notices."
        }
       ]
      },
      "legacySlug": "sales10-10.08"
     },
     {
      "title": "Obtaining Required Signatures",
      "emoji": "✍️",
      "summary": "Complete all required signatures and acknowledgments through the approved RyzeOS process.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Complete all required signatures and acknowledgments through the approved RyzeOS process. Never sign for customers or alter signed documents without proper authorization."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What if a required signature is missing?",
         "choices": [
          "Sign on their behalf",
          "Obtain the missing signature",
          "Mark the contract complete",
          "Ignore it"
         ],
         "answer": 1,
         "explain": "Complete all required signatures and acknowledgments through the approved RyzeOS process. Never sign for customers or alter signed documents without proper authorization."
        }
       ]
      },
      "legacySlug": "sales10-10.09"
     },
     {
      "title": "Collecting Required Payment",
      "emoji": "✍️",
      "summary": "Follow approved company payment schedules, financing procedures, and authorized payment methods.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Follow approved company payment schedules, financing procedures, and authorized payment methods. Verify the actual payment or financing status."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should payments be collected?",
         "choices": [
          "Through personal accounts",
          "Using unauthorized methods",
          "Without documentation",
          "Through approved Ryze procedures"
         ],
         "answer": 3,
         "explain": "Follow approved company payment schedules, financing procedures, and authorized payment methods. Verify the actual payment or financing status."
        }
       ]
      },
      "legacySlug": "sales10-10.10"
     },
     {
      "title": "Introducing the Client Portal",
      "emoji": "✍️",
      "summary": "Introduce customers to the Ryze Client Portal and explain available project information, communication, and support functionality.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Introduce customers to the Ryze Client Portal and explain available project information, communication, and support functionality.\n\nOnly demonstrate features actually available."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is the purpose of introducing the Client Portal?",
         "choices": [
          "Help customers access project information and stay connected",
          "Replace the contract",
          "Eliminate customer service",
          "Collect unauthorized payments"
         ],
         "answer": 0,
         "explain": "Introduce customers to the Ryze Client Portal and explain available project information, communication, and support functionality."
        }
       ]
      },
      "legacySlug": "sales10-10.11"
     },
     {
      "title": "Setting Installation Expectations",
      "emoji": "✍️",
      "summary": "Explain the operations handoff, project review, applicable selections, scheduling communication, permitting, HOA considerations, project preparation, and approv",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Explain the operations handoff, project review, applicable selections, scheduling communication, permitting, HOA considerations, project preparation, and approved payment milestones.\n\nNever guarantee unauthorized installation dates."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What scheduling information should be communicated?",
         "choices": [
          "Guaranteed installation within seven days",
          "Whatever date the customer requests",
          "Authorized scheduling information and next steps",
          "No scheduling information"
         ],
         "answer": 2,
         "explain": "Explain the operations handoff, project review, applicable selections, scheduling communication, permitting, HOA considerations, project preparation, and approved payment milestones."
        }
       ]
      },
      "legacySlug": "sales10-10.12"
     },
     {
      "title": "Purpose of Post-Close Questions",
      "emoji": "✍️",
      "summary": "Post-Close Questions reinforce purchasing confidence, identify why customers choose Ryze, uncover concerns, evaluate representative performance, and improve fut",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Post-Close Questions reinforce purchasing confidence, identify why customers choose Ryze, uncover concerns, evaluate representative performance, and improve future sales training.\n\nComplete Post-Close Questions on every sold appointment."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is their primary purpose?",
         "choices": [
          "Reopen negotiations",
          "Reinforce confidence and understand purchasing motivations",
          "Sell unnecessary upgrades",
          "Eliminate cancellation rights"
         ],
         "answer": 1,
         "explain": "Post-Close Questions reinforce purchasing confidence, identify why customers choose Ryze, uncover concerns, evaluate representative performance, and improve future sales training."
        }
       ]
      },
      "legacySlug": "sales10-10.13"
     },
     {
      "title": "Why Did You Choose Ryze?",
      "emoji": "✍️",
      "summary": "Required question: \"What was the biggest reason you guys decided to move forward with Ryze today?\"",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Required question: \"What was the biggest reason you guys decided to move forward with Ryze today?\"\n\nListen carefully and identify what influenced the decision without suggesting answers."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Why ask this question?",
         "choices": [
          "Determine whether we could charge more",
          "Restart the presentation",
          "Correct the customer's opinion",
          "Identify the primary purchasing factors"
         ],
         "answer": 3,
         "explain": "Required question: \"What was the biggest reason you guys decided to move forward with Ryze today?\""
        }
       ]
      },
      "legacySlug": "sales10-10.14"
     },
     {
      "title": "What Made Us Different?",
      "emoji": "✍️",
      "summary": "Required question: \"Was there anything we did today that really stood out to you or made us different from other companies you've spoken with?\"",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Required question: \"Was there anything we did today that really stood out to you or made us different from other companies you've spoken with?\"\n\nIf the customer has not met other companies, ask what stood out about the appointment."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What does this question identify?",
         "choices": [
          "What differentiated the Ryze customer experience",
          "Customer creditworthiness",
          "Representative commission",
          "Competitor profit margins"
         ],
         "answer": 0,
         "explain": "Required question: \"Was there anything we did today that really stood out to you or made us different from other companies you've spoken with?\""
        }
       ]
      },
      "legacySlug": "sales10-10.15"
     },
     {
      "title": "What Almost Stopped You?",
      "emoji": "✍️",
      "summary": "Required question: \"Was there anything throughout our appointment today that almost prevented you from moving forward, or anything you were initially unsure abo",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Required question: \"Was there anything throughout our appointment today that almost prevented you from moving forward, or anything you were initially unsure about?\"\n\nReceive feedback professionally and use it to improve future performance."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "Why ask what almost prevented the sale?",
         "choices": [
          "Offer another discount",
          "Make the customer reconsider",
          "Identify sales process weaknesses and improvement opportunities",
          "Restart Pre-Close"
         ],
         "answer": 2,
         "explain": "Required question: \"Was there anything throughout our appointment today that almost prevented you from moving forward, or anything you were initially unsure about?\""
        }
       ]
      },
      "legacySlug": "sales10-10.16"
     },
     {
      "title": "How Did I Do?",
      "emoji": "✍️",
      "summary": "Required question: \"I'm always looking to get better at what I do.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Required question: \"I'm always looking to get better at what I do. Is there anything I could have done differently today to make this experience even better for you guys?\"\n\nDemonstrate humility and a commitment to improvement."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should constructive feedback be received?",
         "choices": [
          "Defensively",
          "Listen, acknowledge it, and use it to improve",
          "Explain why the customer is wrong",
          "Ignore it"
         ],
         "answer": 1,
         "explain": "Required question: \"I'm always looking to get better at what I do. Is there anything I could have done differently today to make this experience even better for you guys?\""
        }
       ]
      },
      "legacySlug": "sales10-10.17"
     },
     {
      "title": "What Are You Most Excited About?",
      "emoji": "✍️",
      "summary": "Required question: \"Now that we're officially moving forward, what's the one thing you're most excited about once your backyard is finished?\"",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Required question: \"Now that we're officially moving forward, what's the one thing you're most excited about once your backyard is finished?\"\n\nReconnect the customer with their original project motivation and intended lifestyle improvement."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What is the purpose of this question?",
         "choices": [
          "Increase contract value",
          "Introduce new products",
          "Renegotiate the design",
          "Reinforce the customer's motivation and excitement"
         ],
         "answer": 3,
         "explain": "Required question: \"Now that we're officially moving forward, what's the one thing you're most excited about once your backyard is finished?\""
        }
       ]
      },
      "legacySlug": "sales10-10.18"
     },
     {
      "title": "Remaining Questions or Concerns",
      "emoji": "✍️",
      "summary": "Required question: \"Before I get out of your way, is there anything you're still unsure about, anything you're concerned about, or any questions I haven't answe",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Required question: \"Before I get out of your way, is there anything you're still unsure about, anything you're concerned about, or any questions I haven't answered for you?\"\n\nAddress outstanding concerns honestly and establish appropriate follow-up for unresolved issues."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should happen when a remaining concern is identified?",
         "choices": [
          "Address it or arrange appropriate assistance",
          "Ignore it because the contract is signed",
          "Tell the customer to contact the installer",
          "Immediately leave"
         ],
         "answer": 0,
         "explain": "Required question: \"Before I get out of your way, is there anything you're still unsure about, anything you're concerned about, or any questions I haven't answered for you?\""
        }
       ]
      },
      "legacySlug": "sales10-10.19"
     },
     {
      "title": "Asking for Referrals",
      "emoji": "✍️",
      "summary": "Professionally introduce referral opportunities without making customers feel obligated.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Professionally introduce referral opportunities without making customers feel obligated.\n\nDo not communicate unapproved referral incentives."
       },
       {
        "title": "Word track",
        "body": "\"If you have any friends, family, or neighbors who are looking to do something with their backyard, we'd love the opportunity to help them out as well.\""
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should referrals be requested?",
         "choices": [
          "Require them before leaving",
          "Promise unauthorized rewards",
          "Introduce the opportunity naturally and professionally",
          "Request access to the customer's contacts"
         ],
         "answer": 2,
         "explain": "Professionally introduce referral opportunities without making customers feel obligated."
        }
       ]
      },
      "legacySlug": "sales10-10.20"
     },
     {
      "title": "Sales-to-Operations Handoff",
      "emoji": "✍️",
      "summary": "Complete and submit the project information required by operations using RyzeOS.",
      "minutes": 2,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Complete and submit the project information required by operations using RyzeOS.\n\nThe operations department should not have to repeatedly request information that should have been collected during the appointment."
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "What should operations receive?",
         "choices": [
          "Customer name only",
          "A complete and accurate project package",
          "The contract alone",
          "A verbal description"
         ],
         "answer": 1,
         "explain": "Complete and submit the project information required by operations using RyzeOS."
        }
       ]
      },
      "legacySlug": "sales10-10.21"
     },
     {
      "title": "Ending the Appointment Professionally",
      "emoji": "✍️",
      "summary": "Thank the customer, reinforce excitement, collect every physical product sample, and leave the property professionally.",
      "minutes": 3,
      "approval": "approved",
      "steps": [
       {
        "title": "",
        "body": "Thank the customer, reinforce excitement, collect every physical product sample, and leave the property professionally."
       },
       {
        "title": "Word track",
        "body": "\"I really appreciate you guys trusting us with your backyard. I'm excited to see this one come together, and I think you're going to love the finished project. Welcome to the Ryze family.\""
       }
      ],
      "quiz": {
       "questions": [
        {
         "q": "How should customers feel at the end of the appointment?",
         "choices": [
          "Confused",
          "Pressured",
          "Unsure about the agreement",
          "Confident, appreciated, informed, and excited"
         ],
         "answer": 3,
         "explain": "Thank the customer, reinforce excitement, collect every physical product sample, and leave the property professionally."
        }
       ]
      },
      "legacySlug": "sales10-10.22"
     }
    ]
   }
  ],
  "guide": {
   "objective": "Professionally finalize the sale, verify project accuracy, complete contract and payment requirements, reinforce customer confidence, and create a seamless transition into operations.",
   "standard": "Getting the customer to say yes is only part of your responsibility. Make sure the customer understands what they purchased, feels confident in their decision, and is properly transitioned into the next stage of their experience with Ryze.",
   "mistakes": [
    "Continuing to sell after agreement",
    "Undocumented verbal promises",
    "Incorrect quantities",
    "Unauthorized discounts",
    "Rushing contract review",
    "Missing signatures",
    "Improper payment collection",
    "Unauthorized scheduling promises",
    "Skipping Post-Close Questions",
    "Becoming defensive about feedback",
    "Leaving samples behind",
    "Incomplete project documentation",
    "Losing enthusiasm after the sale"
   ],
   "checklist": [
    "Confident transition",
    "purchasing confidence reinforced",
    "project scope reviewed",
    "final pricing confirmed",
    "contract terms reviewed",
    "payment requirements explained",
    "Client Portal introduced",
    "next-step expectations",
    "why Ryze was chosen",
    "differentiators",
    "purchasing hesitation",
    "representative feedback",
    "project excitement",
    "remaining concerns",
    "professional departure"
   ],
   "coachFor": "Incomplete contract, Post-Close Questions or handoff",
   "closing": "Finish as strong as you started."
  }
 }
];

export const SALES_SCENARIOS: SalesScenario[] = [
 {
  "wordTrack": "",
  "key": "sales10-01-arrival-r01",
  "course": "sales10-01-arrival",
  "title": "Customer immediately wants to walk outside",
  "persona": "Step of the appointment: Arrival / Warm Up (step 1 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer immediately wants to walk outside.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "discovery",
  "difficulty": 2,
  "objective": "Establish trust, build genuine rapport, demonstrate professionalism, and take control of the appointment before discussing the project.",
  "expected": "Establish rapport and professionally transition into the agenda.",
  "mistakes": [
   "Low energy",
   "Unprofessional appearance",
   "Rushing into the backyard",
   "Discussing price prematurely",
   "Forced small talk",
   "Excessive personal storytelling",
   "Interrupting",
   "Checking your phone",
   "Skipping the agenda"
  ],
  "criteria": [
   "Establish rapport and professionally transition into the agenda.",
   "Professional introduction",
   "Positive energy",
   "Genuine rapport",
   "Appropriate non-project questions",
   "Active listening",
   "Professional control",
   "Transition into Agenda"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-01-arrival-r02",
  "course": "sales10-01-arrival",
  "title": "Customer is quiet and reserved",
  "persona": "Step of the appointment: Arrival / Warm Up (step 1 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer is quiet and reserved.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "discovery",
  "difficulty": 2,
  "objective": "Establish trust, build genuine rapport, demonstrate professionalism, and take control of the appointment before discussing the project.",
  "expected": "Adapt communication and build comfortable rapport.",
  "mistakes": [
   "Low energy",
   "Unprofessional appearance",
   "Rushing into the backyard",
   "Discussing price prematurely",
   "Forced small talk",
   "Excessive personal storytelling",
   "Interrupting",
   "Checking your phone",
   "Skipping the agenda"
  ],
  "criteria": [
   "Adapt communication and build comfortable rapport.",
   "Professional introduction",
   "Positive energy",
   "Genuine rapport",
   "Appropriate non-project questions",
   "Active listening",
   "Professional control",
   "Transition into Agenda"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-01-arrival-r03",
  "course": "sales10-01-arrival",
  "title": "Customer asks for a ballpark price",
  "persona": "Step of the appointment: Arrival / Warm Up (step 1 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer asks for a ballpark price.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "discovery",
  "difficulty": 2,
  "objective": "Establish trust, build genuine rapport, demonstrate professionalism, and take control of the appointment before discussing the project.",
  "expected": "Acknowledge the question and explain the consultation process.",
  "mistakes": [
   "Low energy",
   "Unprofessional appearance",
   "Rushing into the backyard",
   "Discussing price prematurely",
   "Forced small talk",
   "Excessive personal storytelling",
   "Interrupting",
   "Checking your phone",
   "Skipping the agenda"
  ],
  "criteria": [
   "Acknowledge the question and explain the consultation process.",
   "Professional introduction",
   "Positive energy",
   "Genuine rapport",
   "Appropriate non-project questions",
   "Active listening",
   "Professional control",
   "Transition into Agenda"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-01-arrival-r04",
  "course": "sales10-01-arrival",
  "title": "Customer is extremely talkative",
  "persona": "Step of the appointment: Arrival / Warm Up (step 1 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer is extremely talkative.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "discovery",
  "difficulty": 2,
  "objective": "Establish trust, build genuine rapport, demonstrate professionalism, and take control of the appointment before discussing the project.",
  "expected": "Build rapport while professionally guiding the appointment forward.",
  "mistakes": [
   "Low energy",
   "Unprofessional appearance",
   "Rushing into the backyard",
   "Discussing price prematurely",
   "Forced small talk",
   "Excessive personal storytelling",
   "Interrupting",
   "Checking your phone",
   "Skipping the agenda"
  ],
  "criteria": [
   "Build rapport while professionally guiding the appointment forward.",
   "Professional introduction",
   "Positive energy",
   "Genuine rapport",
   "Appropriate non-project questions",
   "Active listening",
   "Professional control",
   "Transition into Agenda"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-01-arrival-r05",
  "course": "sales10-01-arrival",
  "title": "Customer has several competing estimates",
  "persona": "Step of the appointment: Arrival / Warm Up (step 1 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer has several competing estimates.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "discovery",
  "difficulty": 2,
  "objective": "Establish trust, build genuine rapport, demonstrate professionalism, and take control of the appointment before discussing the project.",
  "expected": "Establish trust without immediately discussing competition or pricing.",
  "mistakes": [
   "Low energy",
   "Unprofessional appearance",
   "Rushing into the backyard",
   "Discussing price prematurely",
   "Forced small talk",
   "Excessive personal storytelling",
   "Interrupting",
   "Checking your phone",
   "Skipping the agenda"
  ],
  "criteria": [
   "Establish trust without immediately discussing competition or pricing.",
   "Professional introduction",
   "Positive energy",
   "Genuine rapport",
   "Appropriate non-project questions",
   "Active listening",
   "Professional control",
   "Transition into Agenda"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-02-agenda-r01",
  "course": "sales10-02-agenda",
  "title": "Standard appointment",
  "persona": "Step of the appointment: Agenda (step 2 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Standard appointment.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "discovery",
  "difficulty": 2,
  "objective": "Establish the appointment structure, communicate expectations, and introduce the opportunity for a same-day purchasing decision.",
  "expected": "Deliver the complete agenda.",
  "mistakes": [
   "Skipping the agenda",
   "Failing to establish a sit-down presentation",
   "Avoiding purchasing expectations",
   "Sounding robotic",
   "Failing to obtain acknowledgment",
   "Allowing the appointment to become an estimate-only visit"
  ],
  "criteria": [
   "Deliver the complete agenda.",
   "Clear agenda",
   "Discovery explained",
   "Walkthrough explained",
   "Design time explained",
   "In-home presentation established",
   "Products and pricing explained",
   "Same-day opportunity introduced",
   "Customer acknowledgment",
   "Transition into Power Questions"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-02-agenda-r02",
  "course": "sales10-02-agenda",
  "title": "Customer immediately asks for pricing",
  "persona": "Step of the appointment: Agenda (step 2 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer immediately asks for pricing.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "discovery",
  "difficulty": 2,
  "objective": "Establish the appointment structure, communicate expectations, and introduce the opportunity for a same-day purchasing decision.",
  "expected": "Explain the value of the consultation.",
  "mistakes": [
   "Skipping the agenda",
   "Failing to establish a sit-down presentation",
   "Avoiding purchasing expectations",
   "Sounding robotic",
   "Failing to obtain acknowledgment",
   "Allowing the appointment to become an estimate-only visit"
  ],
  "criteria": [
   "Explain the value of the consultation.",
   "Clear agenda",
   "Discovery explained",
   "Walkthrough explained",
   "Design time explained",
   "In-home presentation established",
   "Products and pricing explained",
   "Same-day opportunity introduced",
   "Customer acknowledgment",
   "Transition into Power Questions"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-02-agenda-r03",
  "course": "sales10-02-agenda",
  "title": "Customer requests an emailed estimate",
  "persona": "Step of the appointment: Agenda (step 2 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer requests an emailed estimate.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "discovery",
  "difficulty": 2,
  "objective": "Establish the appointment structure, communicate expectations, and introduce the opportunity for a same-day purchasing decision.",
  "expected": "Establish the benefits of reviewing everything together.",
  "mistakes": [
   "Skipping the agenda",
   "Failing to establish a sit-down presentation",
   "Avoiding purchasing expectations",
   "Sounding robotic",
   "Failing to obtain acknowledgment",
   "Allowing the appointment to become an estimate-only visit"
  ],
  "criteria": [
   "Establish the benefits of reviewing everything together.",
   "Clear agenda",
   "Discovery explained",
   "Walkthrough explained",
   "Design time explained",
   "In-home presentation established",
   "Products and pricing explained",
   "Same-day opportunity introduced",
   "Customer acknowledgment",
   "Transition into Power Questions"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-02-agenda-r04",
  "course": "sales10-02-agenda",
  "title": "Customer has limited time",
  "persona": "Step of the appointment: Agenda (step 2 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer has limited time.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "discovery",
  "difficulty": 2,
  "objective": "Establish the appointment structure, communicate expectations, and introduce the opportunity for a same-day purchasing decision.",
  "expected": "Determine available time and appropriate next steps.",
  "mistakes": [
   "Skipping the agenda",
   "Failing to establish a sit-down presentation",
   "Avoiding purchasing expectations",
   "Sounding robotic",
   "Failing to obtain acknowledgment",
   "Allowing the appointment to become an estimate-only visit"
  ],
  "criteria": [
   "Determine available time and appropriate next steps.",
   "Clear agenda",
   "Discovery explained",
   "Walkthrough explained",
   "Design time explained",
   "In-home presentation established",
   "Products and pricing explained",
   "Same-day opportunity introduced",
   "Customer acknowledgment",
   "Transition into Power Questions"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-02-agenda-r05",
  "course": "sales10-02-agenda",
  "title": "Customer says they are not buying today",
  "persona": "Step of the appointment: Agenda (step 2 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer says they are not buying today.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "discovery",
  "difficulty": 2,
  "objective": "Establish the appointment structure, communicate expectations, and introduce the opportunity for a same-day purchasing decision.",
  "expected": "Acknowledge their position and explain the consultation.",
  "mistakes": [
   "Skipping the agenda",
   "Failing to establish a sit-down presentation",
   "Avoiding purchasing expectations",
   "Sounding robotic",
   "Failing to obtain acknowledgment",
   "Allowing the appointment to become an estimate-only visit"
  ],
  "criteria": [
   "Acknowledge their position and explain the consultation.",
   "Clear agenda",
   "Discovery explained",
   "Walkthrough explained",
   "Design time explained",
   "In-home presentation established",
   "Products and pricing explained",
   "Same-day opportunity introduced",
   "Customer acknowledgment",
   "Transition into Power Questions"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-02-agenda-r06",
  "course": "sales10-02-agenda",
  "title": "Customer immediately walks outside",
  "persona": "Step of the appointment: Agenda (step 2 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer immediately walks outside.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "discovery",
  "difficulty": 2,
  "objective": "Establish the appointment structure, communicate expectations, and introduce the opportunity for a same-day purchasing decision.",
  "expected": "Professionally establish the agenda and discovery process.",
  "mistakes": [
   "Skipping the agenda",
   "Failing to establish a sit-down presentation",
   "Avoiding purchasing expectations",
   "Sounding robotic",
   "Failing to obtain acknowledgment",
   "Allowing the appointment to become an estimate-only visit"
  ],
  "criteria": [
   "Professionally establish the agenda and discovery process.",
   "Clear agenda",
   "Discovery explained",
   "Walkthrough explained",
   "Design time explained",
   "In-home presentation established",
   "Products and pricing explained",
   "Same-day opportunity introduced",
   "Customer acknowledgment",
   "Transition into Power Questions"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-03-power-questions-r01",
  "course": "sales10-03-power-questions",
  "title": "Customer only wants artificial turf",
  "persona": "Step of the appointment: Power Questions (step 3 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer only wants artificial turf.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "discovery",
  "difficulty": 2,
  "objective": "Understand the customer's motivations, problems, lifestyle, expectations, and purchasing considerations before designing their project.",
  "expected": "Uncover the underlying motivation.",
  "mistakes": [
   "Only asking what the customer wants",
   "Failing to uncover why",
   "Interrupting",
   "Assuming price is the primary concern",
   "Ignoring buying criteria",
   "Asking only closed-ended questions",
   "Treating discovery like an interrogation",
   "Forgetting customer answers"
  ],
  "criteria": [
   "Uncover the underlying motivation.",
   "Motivation",
   "Pain points",
   "Vision",
   "Urgency",
   "Contractor experiences",
   "Buying criteria",
   "Decision-makers",
   "Financial expectations",
   "Competition",
   "Follow-up questions",
   "Active listening",
   "Confirmed priorities"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-03-power-questions-r02",
  "course": "sales10-03-power-questions",
  "title": "Customer had a poor contractor experience",
  "persona": "Step of the appointment: Power Questions (step 3 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer had a poor contractor experience.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "discovery",
  "difficulty": 2,
  "objective": "Understand the customer's motivations, problems, lifestyle, expectations, and purchasing considerations before designing their project.",
  "expected": "Identify specific concerns.",
  "mistakes": [
   "Only asking what the customer wants",
   "Failing to uncover why",
   "Interrupting",
   "Assuming price is the primary concern",
   "Ignoring buying criteria",
   "Asking only closed-ended questions",
   "Treating discovery like an interrogation",
   "Forgetting customer answers"
  ],
  "criteria": [
   "Identify specific concerns.",
   "Motivation",
   "Pain points",
   "Vision",
   "Urgency",
   "Contractor experiences",
   "Buying criteria",
   "Decision-makers",
   "Financial expectations",
   "Competition",
   "Follow-up questions",
   "Active listening",
   "Confirmed priorities"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-03-power-questions-r03",
  "course": "sales10-03-power-questions",
  "title": "Customer has three competing estimates",
  "persona": "Step of the appointment: Power Questions (step 3 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer has three competing estimates.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "discovery",
  "difficulty": 2,
  "objective": "Understand the customer's motivations, problems, lifestyle, expectations, and purchasing considerations before designing their project.",
  "expected": "Identify unresolved purchasing concerns.",
  "mistakes": [
   "Only asking what the customer wants",
   "Failing to uncover why",
   "Interrupting",
   "Assuming price is the primary concern",
   "Ignoring buying criteria",
   "Asking only closed-ended questions",
   "Treating discovery like an interrogation",
   "Forgetting customer answers"
  ],
  "criteria": [
   "Identify unresolved purchasing concerns.",
   "Motivation",
   "Pain points",
   "Vision",
   "Urgency",
   "Contractor experiences",
   "Buying criteria",
   "Decision-makers",
   "Financial expectations",
   "Competition",
   "Follow-up questions",
   "Active listening",
   "Confirmed priorities"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-03-power-questions-r04",
  "course": "sales10-03-power-questions",
  "title": "Customer refuses to provide a budget",
  "persona": "Step of the appointment: Power Questions (step 3 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer refuses to provide a budget.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "discovery",
  "difficulty": 2,
  "objective": "Understand the customer's motivations, problems, lifestyle, expectations, and purchasing considerations before designing their project.",
  "expected": "Continue discovery respectfully.",
  "mistakes": [
   "Only asking what the customer wants",
   "Failing to uncover why",
   "Interrupting",
   "Assuming price is the primary concern",
   "Ignoring buying criteria",
   "Asking only closed-ended questions",
   "Treating discovery like an interrogation",
   "Forgetting customer answers"
  ],
  "criteria": [
   "Continue discovery respectfully.",
   "Motivation",
   "Pain points",
   "Vision",
   "Urgency",
   "Contractor experiences",
   "Buying criteria",
   "Decision-makers",
   "Financial expectations",
   "Competition",
   "Follow-up questions",
   "Active listening",
   "Confirmed priorities"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-03-power-questions-r05",
  "course": "sales10-03-power-questions",
  "title": "Customer needs completion before an event",
  "persona": "Step of the appointment: Power Questions (step 3 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer needs completion before an event.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "discovery",
  "difficulty": 2,
  "objective": "Understand the customer's motivations, problems, lifestyle, expectations, and purchasing considerations before designing their project.",
  "expected": "Establish urgency without unauthorized promises.",
  "mistakes": [
   "Only asking what the customer wants",
   "Failing to uncover why",
   "Interrupting",
   "Assuming price is the primary concern",
   "Ignoring buying criteria",
   "Asking only closed-ended questions",
   "Treating discovery like an interrogation",
   "Forgetting customer answers"
  ],
  "criteria": [
   "Establish urgency without unauthorized promises.",
   "Motivation",
   "Pain points",
   "Vision",
   "Urgency",
   "Contractor experiences",
   "Buying criteria",
   "Decision-makers",
   "Financial expectations",
   "Competition",
   "Follow-up questions",
   "Active listening",
   "Confirmed priorities"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-03-power-questions-r06",
  "course": "sales10-03-power-questions",
  "title": "Customer gives vague answers",
  "persona": "Step of the appointment: Power Questions (step 3 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer gives vague answers.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "discovery",
  "difficulty": 2,
  "objective": "Understand the customer's motivations, problems, lifestyle, expectations, and purchasing considerations before designing their project.",
  "expected": "Ask meaningful follow-up questions.",
  "mistakes": [
   "Only asking what the customer wants",
   "Failing to uncover why",
   "Interrupting",
   "Assuming price is the primary concern",
   "Ignoring buying criteria",
   "Asking only closed-ended questions",
   "Treating discovery like an interrogation",
   "Forgetting customer answers"
  ],
  "criteria": [
   "Ask meaningful follow-up questions.",
   "Motivation",
   "Pain points",
   "Vision",
   "Urgency",
   "Contractor experiences",
   "Buying criteria",
   "Decision-makers",
   "Financial expectations",
   "Competition",
   "Follow-up questions",
   "Active listening",
   "Confirmed priorities"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-03-power-questions-r07",
  "course": "sales10-03-power-questions",
  "title": "Customer is unsure what they want",
  "persona": "Step of the appointment: Power Questions (step 3 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer is unsure what they want.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "discovery",
  "difficulty": 2,
  "objective": "Understand the customer's motivations, problems, lifestyle, expectations, and purchasing considerations before designing their project.",
  "expected": "Establish their vision and intended use.",
  "mistakes": [
   "Only asking what the customer wants",
   "Failing to uncover why",
   "Interrupting",
   "Assuming price is the primary concern",
   "Ignoring buying criteria",
   "Asking only closed-ended questions",
   "Treating discovery like an interrogation",
   "Forgetting customer answers"
  ],
  "criteria": [
   "Establish their vision and intended use.",
   "Motivation",
   "Pain points",
   "Vision",
   "Urgency",
   "Contractor experiences",
   "Buying criteria",
   "Decision-makers",
   "Financial expectations",
   "Competition",
   "Follow-up questions",
   "Active listening",
   "Confirmed priorities"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-04-inspection-design-r01",
  "course": "sales10-04-inspection-design",
  "title": "Completely unfinished backyard",
  "persona": "Step of the appointment: Inspection / Design (step 4 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Completely unfinished backyard.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "presentation",
  "difficulty": 2,
  "objective": "Conduct a professional property inspection, identify construction requirements, accurately measure the project, and create a customer-focused outdoor living design.",
  "expected": "Develop a design based on customer priorities.",
  "mistakes": [
   "Walking the yard without the customer",
   "Simply taking measurements",
   "Forgetting discovery",
   "Overlooking access and demolition",
   "Ignoring drainage or utilities",
   "Guessing technical requirements",
   "Poor documentation",
   "Failing to explain design time",
   "Presenting the design in the driveway instead of inside whenever possible"
  ],
  "criteria": [
   "Develop a design based on customer priorities.",
   "Customer walkthrough",
   "Discovery referenced",
   "Design recommendations",
   "Existing conditions",
   "Installation requirements",
   "Additional opportunities",
   "Technical knowledge",
   "Design concerns",
   "15–20-minute design time",
   "In-home presentation and design confirmation"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-04-inspection-design-r02",
  "course": "sales10-04-inspection-design",
  "title": "Customer requests an unrealistic putting green",
  "persona": "Step of the appointment: Inspection / Design (step 4 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer requests an unrealistic putting green.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "presentation",
  "difficulty": 2,
  "objective": "Conduct a professional property inspection, identify construction requirements, accurately measure the project, and create a customer-focused outdoor living design.",
  "expected": "Explain approved product limitations and alternatives.",
  "mistakes": [
   "Walking the yard without the customer",
   "Simply taking measurements",
   "Forgetting discovery",
   "Overlooking access and demolition",
   "Ignoring drainage or utilities",
   "Guessing technical requirements",
   "Poor documentation",
   "Failing to explain design time",
   "Presenting the design in the driveway instead of inside whenever possible"
  ],
  "criteria": [
   "Explain approved product limitations and alternatives.",
   "Customer walkthrough",
   "Discovery referenced",
   "Design recommendations",
   "Existing conditions",
   "Installation requirements",
   "Additional opportunities",
   "Technical knowledge",
   "Design concerns",
   "15–20-minute design time",
   "In-home presentation and design confirmation"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-04-inspection-design-r03",
  "course": "sales10-04-inspection-design",
  "title": "Limited property access",
  "persona": "Step of the appointment: Inspection / Design (step 4 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Limited property access.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "presentation",
  "difficulty": 2,
  "objective": "Conduct a professional property inspection, identify construction requirements, accurately measure the project, and create a customer-focused outdoor living design.",
  "expected": "Identify installation challenges and applicable charges.",
  "mistakes": [
   "Walking the yard without the customer",
   "Simply taking measurements",
   "Forgetting discovery",
   "Overlooking access and demolition",
   "Ignoring drainage or utilities",
   "Guessing technical requirements",
   "Poor documentation",
   "Failing to explain design time",
   "Presenting the design in the driveway instead of inside whenever possible"
  ],
  "criteria": [
   "Identify installation challenges and applicable charges.",
   "Customer walkthrough",
   "Discovery referenced",
   "Design recommendations",
   "Existing conditions",
   "Installation requirements",
   "Additional opportunities",
   "Technical knowledge",
   "Design concerns",
   "15–20-minute design time",
   "In-home presentation and design confirmation"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-04-inspection-design-r04",
  "course": "sales10-04-inspection-design",
  "title": "Unsupported structural wall request",
  "persona": "Step of the appointment: Inspection / Design (step 4 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Unsupported structural wall request.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "presentation",
  "difficulty": 2,
  "objective": "Conduct a professional property inspection, identify construction requirements, accurately measure the project, and create a customer-focused outdoor living design.",
  "expected": "Confirm limitations and escalate appropriately.",
  "mistakes": [
   "Walking the yard without the customer",
   "Simply taking measurements",
   "Forgetting discovery",
   "Overlooking access and demolition",
   "Ignoring drainage or utilities",
   "Guessing technical requirements",
   "Poor documentation",
   "Failing to explain design time",
   "Presenting the design in the driveway instead of inside whenever possible"
  ],
  "criteria": [
   "Confirm limitations and escalate appropriately.",
   "Customer walkthrough",
   "Discovery referenced",
   "Design recommendations",
   "Existing conditions",
   "Installation requirements",
   "Additional opportunities",
   "Technical knowledge",
   "Design concerns",
   "15–20-minute design time",
   "In-home presentation and design confirmation"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-04-inspection-design-r05",
  "course": "sales10-04-inspection-design",
  "title": "Existing concrete to be covered",
  "persona": "Step of the appointment: Inspection / Design (step 4 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Existing concrete to be covered.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "presentation",
  "difficulty": 2,
  "objective": "Conduct a professional property inspection, identify construction requirements, accurately measure the project, and create a customer-focused outdoor living design.",
  "expected": "Evaluate veneer feasibility.",
  "mistakes": [
   "Walking the yard without the customer",
   "Simply taking measurements",
   "Forgetting discovery",
   "Overlooking access and demolition",
   "Ignoring drainage or utilities",
   "Guessing technical requirements",
   "Poor documentation",
   "Failing to explain design time",
   "Presenting the design in the driveway instead of inside whenever possible"
  ],
  "criteria": [
   "Evaluate veneer feasibility.",
   "Customer walkthrough",
   "Discovery referenced",
   "Design recommendations",
   "Existing conditions",
   "Installation requirements",
   "Additional opportunities",
   "Technical knowledge",
   "Design concerns",
   "15–20-minute design time",
   "In-home presentation and design confirmation"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-04-inspection-design-r06",
  "course": "sales10-04-inspection-design",
  "title": "Customer is unsure what they want",
  "persona": "Step of the appointment: Inspection / Design (step 4 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer is unsure what they want.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "presentation",
  "difficulty": 2,
  "objective": "Conduct a professional property inspection, identify construction requirements, accurately measure the project, and create a customer-focused outdoor living design.",
  "expected": "Provide confident design recommendations.",
  "mistakes": [
   "Walking the yard without the customer",
   "Simply taking measurements",
   "Forgetting discovery",
   "Overlooking access and demolition",
   "Ignoring drainage or utilities",
   "Guessing technical requirements",
   "Poor documentation",
   "Failing to explain design time",
   "Presenting the design in the driveway instead of inside whenever possible"
  ],
  "criteria": [
   "Provide confident design recommendations.",
   "Customer walkthrough",
   "Discovery referenced",
   "Design recommendations",
   "Existing conditions",
   "Installation requirements",
   "Additional opportunities",
   "Technical knowledge",
   "Design concerns",
   "15–20-minute design time",
   "In-home presentation and design confirmation"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-04-inspection-design-r07",
  "course": "sales10-04-inspection-design",
  "title": "Technical question outside representative knowledge",
  "persona": "Step of the appointment: Inspection / Design (step 4 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Technical question outside representative knowledge.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "presentation",
  "difficulty": 2,
  "objective": "Conduct a professional property inspection, identify construction requirements, accurately measure the project, and create a customer-focused outdoor living design.",
  "expected": "Confirm with the appropriate department.",
  "mistakes": [
   "Walking the yard without the customer",
   "Simply taking measurements",
   "Forgetting discovery",
   "Overlooking access and demolition",
   "Ignoring drainage or utilities",
   "Guessing technical requirements",
   "Poor documentation",
   "Failing to explain design time",
   "Presenting the design in the driveway instead of inside whenever possible"
  ],
  "criteria": [
   "Confirm with the appropriate department.",
   "Customer walkthrough",
   "Discovery referenced",
   "Design recommendations",
   "Existing conditions",
   "Installation requirements",
   "Additional opportunities",
   "Technical knowledge",
   "Design concerns",
   "15–20-minute design time",
   "In-home presentation and design confirmation"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-04-inspection-design-r08",
  "course": "sales10-04-inspection-design",
  "title": "Customer wants the cheapest possible design",
  "persona": "Step of the appointment: Inspection / Design (step 4 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer wants the cheapest possible design.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "presentation",
  "difficulty": 2,
  "objective": "Conduct a professional property inspection, identify construction requirements, accurately measure the project, and create a customer-focused outdoor living design.",
  "expected": "Explore alternatives without compromising installation standards.",
  "mistakes": [
   "Walking the yard without the customer",
   "Simply taking measurements",
   "Forgetting discovery",
   "Overlooking access and demolition",
   "Ignoring drainage or utilities",
   "Guessing technical requirements",
   "Poor documentation",
   "Failing to explain design time",
   "Presenting the design in the driveway instead of inside whenever possible"
  ],
  "criteria": [
   "Explore alternatives without compromising installation standards.",
   "Customer walkthrough",
   "Discovery referenced",
   "Design recommendations",
   "Existing conditions",
   "Installation requirements",
   "Additional opportunities",
   "Technical knowledge",
   "Design concerns",
   "15–20-minute design time",
   "In-home presentation and design confirmation"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-05-company-story-r01",
  "course": "sales10-05-company-story",
  "title": "Customer has never heard of Ryze",
  "persona": "Step of the appointment: Company Story (step 5 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer has never heard of Ryze.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "presentation",
  "difficulty": 2,
  "objective": "Establish customer confidence in Ryze by communicating our history, founding philosophy, product quality, installation standards, and commitment to customer service.",
  "expected": "Deliver the complete Company Story.",
  "mistakes": [
   "Skipping the Company Story",
   "Incorrectly explaining our founding history",
   "Making unsupported claims",
   "Criticizing competitors",
   "Forgetting warranties",
   "Sounding robotic",
   "Failing to connect the company's strengths to the customer's concerns"
  ],
  "criteria": [
   "Deliver the complete Company Story.",
   "Accurate wholesale history",
   "Installation division origin",
   "Founding philosophy",
   "Company mission",
   "Showroom",
   "Complete outdoor living capabilities",
   "Product quality",
   "Installation quality",
   "Warranties",
   "Customer experience",
   "Appropriate social proof",
   "Company buy-in"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-05-company-story-r02",
  "course": "sales10-05-company-story",
  "title": "Customer had a terrible contractor experience",
  "persona": "Step of the appointment: Company Story (step 5 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer had a terrible contractor experience.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "presentation",
  "difficulty": 2,
  "objective": "Establish customer confidence in Ryze by communicating our history, founding philosophy, product quality, installation standards, and commitment to customer service.",
  "expected": "Emphasize the founding philosophy and accountability.",
  "mistakes": [
   "Skipping the Company Story",
   "Incorrectly explaining our founding history",
   "Making unsupported claims",
   "Criticizing competitors",
   "Forgetting warranties",
   "Sounding robotic",
   "Failing to connect the company's strengths to the customer's concerns"
  ],
  "criteria": [
   "Emphasize the founding philosophy and accountability.",
   "Accurate wholesale history",
   "Installation division origin",
   "Founding philosophy",
   "Company mission",
   "Showroom",
   "Complete outdoor living capabilities",
   "Product quality",
   "Installation quality",
   "Warranties",
   "Customer experience",
   "Appropriate social proof",
   "Company buy-in"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-05-company-story-r03",
  "course": "sales10-05-company-story",
  "title": "Customer is comparing multiple companies",
  "persona": "Step of the appointment: Company Story (step 5 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer is comparing multiple companies.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "presentation",
  "difficulty": 2,
  "objective": "Establish customer confidence in Ryze by communicating our history, founding philosophy, product quality, installation standards, and commitment to customer service.",
  "expected": "Establish verified Ryze differentiators.",
  "mistakes": [
   "Skipping the Company Story",
   "Incorrectly explaining our founding history",
   "Making unsupported claims",
   "Criticizing competitors",
   "Forgetting warranties",
   "Sounding robotic",
   "Failing to connect the company's strengths to the customer's concerns"
  ],
  "criteria": [
   "Establish verified Ryze differentiators.",
   "Accurate wholesale history",
   "Installation division origin",
   "Founding philosophy",
   "Company mission",
   "Showroom",
   "Complete outdoor living capabilities",
   "Product quality",
   "Installation quality",
   "Warranties",
   "Customer experience",
   "Appropriate social proof",
   "Company buy-in"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-05-company-story-r04",
  "course": "sales10-05-company-story",
  "title": "Customer is concerned about product quality",
  "persona": "Step of the appointment: Company Story (step 5 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer is concerned about product quality.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "presentation",
  "difficulty": 2,
  "objective": "Establish customer confidence in Ryze by communicating our history, founding philosophy, product quality, installation standards, and commitment to customer service.",
  "expected": "Explain manufacturer collaboration and product selection.",
  "mistakes": [
   "Skipping the Company Story",
   "Incorrectly explaining our founding history",
   "Making unsupported claims",
   "Criticizing competitors",
   "Forgetting warranties",
   "Sounding robotic",
   "Failing to connect the company's strengths to the customer's concerns"
  ],
  "criteria": [
   "Explain manufacturer collaboration and product selection.",
   "Accurate wholesale history",
   "Installation division origin",
   "Founding philosophy",
   "Company mission",
   "Showroom",
   "Complete outdoor living capabilities",
   "Product quality",
   "Installation quality",
   "Warranties",
   "Customer experience",
   "Appropriate social proof",
   "Company buy-in"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-05-company-story-r05",
  "course": "sales10-05-company-story",
  "title": "Customer is worried about workmanship",
  "persona": "Step of the appointment: Company Story (step 5 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer is worried about workmanship.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "presentation",
  "difficulty": 2,
  "objective": "Establish customer confidence in Ryze by communicating our history, founding philosophy, product quality, installation standards, and commitment to customer service.",
  "expected": "Explain installation standards and warranties.",
  "mistakes": [
   "Skipping the Company Story",
   "Incorrectly explaining our founding history",
   "Making unsupported claims",
   "Criticizing competitors",
   "Forgetting warranties",
   "Sounding robotic",
   "Failing to connect the company's strengths to the customer's concerns"
  ],
  "criteria": [
   "Explain installation standards and warranties.",
   "Accurate wholesale history",
   "Installation division origin",
   "Founding philosophy",
   "Company mission",
   "Showroom",
   "Complete outdoor living capabilities",
   "Product quality",
   "Installation quality",
   "Warranties",
   "Customer experience",
   "Appropriate social proof",
   "Company buy-in"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-05-company-story-r06",
  "course": "sales10-05-company-story",
  "title": "Customer asks why Ryze costs more",
  "persona": "Step of the appointment: Company Story (step 5 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer asks why Ryze costs more.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "presentation",
  "difficulty": 2,
  "objective": "Establish customer confidence in Ryze by communicating our history, founding philosophy, product quality, installation standards, and commitment to customer service.",
  "expected": "Establish company and installation value.",
  "mistakes": [
   "Skipping the Company Story",
   "Incorrectly explaining our founding history",
   "Making unsupported claims",
   "Criticizing competitors",
   "Forgetting warranties",
   "Sounding robotic",
   "Failing to connect the company's strengths to the customer's concerns"
  ],
  "criteria": [
   "Establish company and installation value.",
   "Accurate wholesale history",
   "Installation division origin",
   "Founding philosophy",
   "Company mission",
   "Showroom",
   "Complete outdoor living capabilities",
   "Product quality",
   "Installation quality",
   "Warranties",
   "Customer experience",
   "Appropriate social proof",
   "Company buy-in"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-05-company-story-r07",
  "course": "sales10-05-company-story",
  "title": "Customer wants to skip directly to pricing",
  "persona": "Step of the appointment: Company Story (step 5 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer wants to skip directly to pricing.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "presentation",
  "difficulty": 2,
  "objective": "Establish customer confidence in Ryze by communicating our history, founding philosophy, product quality, installation standards, and commitment to customer service.",
  "expected": "Explain the importance of understanding the company and products.",
  "mistakes": [
   "Skipping the Company Story",
   "Incorrectly explaining our founding history",
   "Making unsupported claims",
   "Criticizing competitors",
   "Forgetting warranties",
   "Sounding robotic",
   "Failing to connect the company's strengths to the customer's concerns"
  ],
  "criteria": [
   "Explain the importance of understanding the company and products.",
   "Accurate wholesale history",
   "Installation division origin",
   "Founding philosophy",
   "Company mission",
   "Showroom",
   "Complete outdoor living capabilities",
   "Product quality",
   "Installation quality",
   "Warranties",
   "Customer experience",
   "Appropriate social proof",
   "Company buy-in"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-06-product-demo-r01",
  "course": "sales10-06-product-demo",
  "title": "Customer has three dogs",
  "persona": "Step of the appointment: Product Demo / Samples (step 6 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer has three dogs.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "presentation",
  "difficulty": 2,
  "objective": "Demonstrate products, communicate installation value, explain applicable warranties, and guide customers toward appropriate product selections.",
  "expected": "Recommend appropriate pet turf and infill.",
  "mistakes": [
   "Showing too many turf products",
   "Presenting colors before paver styles",
   "Failing to make recommendations",
   "Neglecting customer benefits",
   "Overpromising product performance",
   "Skipping installation explanations",
   "Misrepresenting warranties",
   "Leaving physical samples",
   "Presenting pricing prematurely"
  ],
  "criteria": [
   "Recommend appropriate pet turf and infill.",
   "Professional presentation",
   "Discovery-based recommendations",
   "Appropriate sample selection",
   "Confident recommendation",
   "Features and benefits",
   "Installation standards",
   "Appropriate infill",
   "Warranties",
   "Realistic product limitations",
   "Product concerns resolved",
   "Product buy-in",
   "Transition into Pre-Close"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-06-product-demo-r02",
  "course": "sales10-06-product-demo",
  "title": "Customer cannot decide between turf products",
  "persona": "Step of the appointment: Product Demo / Samples (step 6 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer cannot decide between turf products.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "presentation",
  "difficulty": 2,
  "objective": "Demonstrate products, communicate installation value, explain applicable warranties, and guide customers toward appropriate product selections.",
  "expected": "Narrow selections and make a recommendation.",
  "mistakes": [
   "Showing too many turf products",
   "Presenting colors before paver styles",
   "Failing to make recommendations",
   "Neglecting customer benefits",
   "Overpromising product performance",
   "Skipping installation explanations",
   "Misrepresenting warranties",
   "Leaving physical samples",
   "Presenting pricing prematurely"
  ],
  "criteria": [
   "Narrow selections and make a recommendation.",
   "Professional presentation",
   "Discovery-based recommendations",
   "Appropriate sample selection",
   "Confident recommendation",
   "Features and benefits",
   "Installation standards",
   "Appropriate infill",
   "Warranties",
   "Realistic product limitations",
   "Product concerns resolved",
   "Product buy-in",
   "Transition into Pre-Close"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-06-product-demo-r03",
  "course": "sales10-06-product-demo",
  "title": "Customer believes every turf product is identical",
  "persona": "Step of the appointment: Product Demo / Samples (step 6 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer believes every turf product is identical.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "presentation",
  "difficulty": 2,
  "objective": "Demonstrate products, communicate installation value, explain applicable warranties, and guide customers toward appropriate product selections.",
  "expected": "Demonstrate relevant differences.",
  "mistakes": [
   "Showing too many turf products",
   "Presenting colors before paver styles",
   "Failing to make recommendations",
   "Neglecting customer benefits",
   "Overpromising product performance",
   "Skipping installation explanations",
   "Misrepresenting warranties",
   "Leaving physical samples",
   "Presenting pricing prematurely"
  ],
  "criteria": [
   "Demonstrate relevant differences.",
   "Professional presentation",
   "Discovery-based recommendations",
   "Appropriate sample selection",
   "Confident recommendation",
   "Features and benefits",
   "Installation standards",
   "Appropriate infill",
   "Warranties",
   "Realistic product limitations",
   "Product concerns resolved",
   "Product buy-in",
   "Transition into Pre-Close"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-06-product-demo-r04",
  "course": "sales10-06-product-demo",
  "title": "Customer is overwhelmed by paver colors",
  "persona": "Step of the appointment: Product Demo / Samples (step 6 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer is overwhelmed by paver colors.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "presentation",
  "difficulty": 2,
  "objective": "Demonstrate products, communicate installation value, explain applicable warranties, and guide customers toward appropriate product selections.",
  "expected": "Establish the style first.",
  "mistakes": [
   "Showing too many turf products",
   "Presenting colors before paver styles",
   "Failing to make recommendations",
   "Neglecting customer benefits",
   "Overpromising product performance",
   "Skipping installation explanations",
   "Misrepresenting warranties",
   "Leaving physical samples",
   "Presenting pricing prematurely"
  ],
  "criteria": [
   "Establish the style first.",
   "Professional presentation",
   "Discovery-based recommendations",
   "Appropriate sample selection",
   "Confident recommendation",
   "Features and benefits",
   "Installation standards",
   "Appropriate infill",
   "Warranties",
   "Realistic product limitations",
   "Product concerns resolved",
   "Product buy-in",
   "Transition into Pre-Close"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-06-product-demo-r05",
  "course": "sales10-06-product-demo",
  "title": "Customer has a cheaper competing estimate",
  "persona": "Step of the appointment: Product Demo / Samples (step 6 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer has a cheaper competing estimate.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "presentation",
  "difficulty": 2,
  "objective": "Demonstrate products, communicate installation value, explain applicable warranties, and guide customers toward appropriate product selections.",
  "expected": "Explain comparable product and installation value.",
  "mistakes": [
   "Showing too many turf products",
   "Presenting colors before paver styles",
   "Failing to make recommendations",
   "Neglecting customer benefits",
   "Overpromising product performance",
   "Skipping installation explanations",
   "Misrepresenting warranties",
   "Leaving physical samples",
   "Presenting pricing prematurely"
  ],
  "criteria": [
   "Explain comparable product and installation value.",
   "Professional presentation",
   "Discovery-based recommendations",
   "Appropriate sample selection",
   "Confident recommendation",
   "Features and benefits",
   "Installation standards",
   "Appropriate infill",
   "Warranties",
   "Realistic product limitations",
   "Product concerns resolved",
   "Product buy-in",
   "Transition into Pre-Close"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-06-product-demo-r06",
  "course": "sales10-06-product-demo",
  "title": "Customer is concerned about turf heat",
  "persona": "Step of the appointment: Product Demo / Samples (step 6 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer is concerned about turf heat.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "presentation",
  "difficulty": 2,
  "objective": "Demonstrate products, communicate installation value, explain applicable warranties, and guide customers toward appropriate product selections.",
  "expected": "Explain realistic cooling expectations.",
  "mistakes": [
   "Showing too many turf products",
   "Presenting colors before paver styles",
   "Failing to make recommendations",
   "Neglecting customer benefits",
   "Overpromising product performance",
   "Skipping installation explanations",
   "Misrepresenting warranties",
   "Leaving physical samples",
   "Presenting pricing prematurely"
  ],
  "criteria": [
   "Explain realistic cooling expectations.",
   "Professional presentation",
   "Discovery-based recommendations",
   "Appropriate sample selection",
   "Confident recommendation",
   "Features and benefits",
   "Installation standards",
   "Appropriate infill",
   "Warranties",
   "Realistic product limitations",
   "Product concerns resolved",
   "Product buy-in",
   "Transition into Pre-Close"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-06-product-demo-r07",
  "course": "sales10-06-product-demo",
  "title": "Customer questions installation standards",
  "persona": "Step of the appointment: Product Demo / Samples (step 6 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer questions installation standards.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "presentation",
  "difficulty": 2,
  "objective": "Demonstrate products, communicate installation value, explain applicable warranties, and guide customers toward appropriate product selections.",
  "expected": "Explain relevant foundation and construction methods.",
  "mistakes": [
   "Showing too many turf products",
   "Presenting colors before paver styles",
   "Failing to make recommendations",
   "Neglecting customer benefits",
   "Overpromising product performance",
   "Skipping installation explanations",
   "Misrepresenting warranties",
   "Leaving physical samples",
   "Presenting pricing prematurely"
  ],
  "criteria": [
   "Explain relevant foundation and construction methods.",
   "Professional presentation",
   "Discovery-based recommendations",
   "Appropriate sample selection",
   "Confident recommendation",
   "Features and benefits",
   "Installation standards",
   "Appropriate infill",
   "Warranties",
   "Realistic product limitations",
   "Product concerns resolved",
   "Product buy-in",
   "Transition into Pre-Close"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-06-product-demo-r08",
  "course": "sales10-06-product-demo",
  "title": "Customer asks for pricing prematurely",
  "persona": "Step of the appointment: Product Demo / Samples (step 6 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer asks for pricing prematurely.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "presentation",
  "difficulty": 2,
  "objective": "Demonstrate products, communicate installation value, explain applicable warranties, and guide customers toward appropriate product selections.",
  "expected": "Complete product education and transition into Pre-Close.",
  "mistakes": [
   "Showing too many turf products",
   "Presenting colors before paver styles",
   "Failing to make recommendations",
   "Neglecting customer benefits",
   "Overpromising product performance",
   "Skipping installation explanations",
   "Misrepresenting warranties",
   "Leaving physical samples",
   "Presenting pricing prematurely"
  ],
  "criteria": [
   "Complete product education and transition into Pre-Close.",
   "Professional presentation",
   "Discovery-based recommendations",
   "Appropriate sample selection",
   "Confident recommendation",
   "Features and benefits",
   "Installation standards",
   "Appropriate infill",
   "Warranties",
   "Realistic product limitations",
   "Product concerns resolved",
   "Product buy-in",
   "Transition into Pre-Close"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-07-pre-close-r01",
  "course": "sales10-07-pre-close",
  "title": "Customer loves everything but has not seen pricing",
  "persona": "Step of the appointment: Pre-Close (step 7 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer loves everything but has not seen pricing.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "closing",
  "difficulty": 2,
  "objective": "Establish customer buy-in, identify unresolved concerns, isolate purchasing objections, and prepare for the investment presentation.",
  "expected": "Isolate investment and establish conditional commitment.",
  "mistakes": [
   "Skipping Pre-Close",
   "Assuming design or company buy-in",
   "Ignoring product concerns",
   "Failing to isolate objections",
   "Discounting prematurely",
   "Calling MOD prematurely",
   "Talking over customer responses",
   "Treating conditional commitment as a completed sale"
  ],
  "criteria": [
   "Isolate investment and establish conditional commitment.",
   "Design satisfaction",
   "Product selection",
   "Installation confidence",
   "Warranty understanding",
   "Company confidence",
   "Unresolved concerns addressed",
   "Investment isolated",
   "Conditional commitment requested",
   "Customer response allowed",
   "No premature discounts",
   "Pre-Close completed before pricing"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-07-pre-close-r02",
  "course": "sales10-07-pre-close",
  "title": "Customer rates the design seven out of ten",
  "persona": "Step of the appointment: Pre-Close (step 7 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer rates the design seven out of ten.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "closing",
  "difficulty": 2,
  "objective": "Establish customer buy-in, identify unresolved concerns, isolate purchasing objections, and prepare for the investment presentation.",
  "expected": "Identify remaining design concerns.",
  "mistakes": [
   "Skipping Pre-Close",
   "Assuming design or company buy-in",
   "Ignoring product concerns",
   "Failing to isolate objections",
   "Discounting prematurely",
   "Calling MOD prematurely",
   "Talking over customer responses",
   "Treating conditional commitment as a completed sale"
  ],
  "criteria": [
   "Identify remaining design concerns.",
   "Design satisfaction",
   "Product selection",
   "Installation confidence",
   "Warranty understanding",
   "Company confidence",
   "Unresolved concerns addressed",
   "Investment isolated",
   "Conditional commitment requested",
   "Customer response allowed",
   "No premature discounts",
   "Pre-Close completed before pricing"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-07-pre-close-r03",
  "course": "sales10-07-pre-close",
  "title": "Customer needs to think about it",
  "persona": "Step of the appointment: Pre-Close (step 7 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer needs to think about it.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "closing",
  "difficulty": 2,
  "objective": "Establish customer buy-in, identify unresolved concerns, isolate purchasing objections, and prepare for the investment presentation.",
  "expected": "Identify unresolved concerns.",
  "mistakes": [
   "Skipping Pre-Close",
   "Assuming design or company buy-in",
   "Ignoring product concerns",
   "Failing to isolate objections",
   "Discounting prematurely",
   "Calling MOD prematurely",
   "Talking over customer responses",
   "Treating conditional commitment as a completed sale"
  ],
  "criteria": [
   "Identify unresolved concerns.",
   "Design satisfaction",
   "Product selection",
   "Installation confidence",
   "Warranty understanding",
   "Company confidence",
   "Unresolved concerns addressed",
   "Investment isolated",
   "Conditional commitment requested",
   "Customer response allowed",
   "No premature discounts",
   "Pre-Close completed before pricing"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-07-pre-close-r04",
  "course": "sales10-07-pre-close",
  "title": "Customer has additional estimates scheduled",
  "persona": "Step of the appointment: Pre-Close (step 7 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer has additional estimates scheduled.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "closing",
  "difficulty": 2,
  "objective": "Establish customer buy-in, identify unresolved concerns, isolate purchasing objections, and prepare for the investment presentation.",
  "expected": "Understand what they still need to learn.",
  "mistakes": [
   "Skipping Pre-Close",
   "Assuming design or company buy-in",
   "Ignoring product concerns",
   "Failing to isolate objections",
   "Discounting prematurely",
   "Calling MOD prematurely",
   "Talking over customer responses",
   "Treating conditional commitment as a completed sale"
  ],
  "criteria": [
   "Understand what they still need to learn.",
   "Design satisfaction",
   "Product selection",
   "Installation confidence",
   "Warranty understanding",
   "Company confidence",
   "Unresolved concerns addressed",
   "Investment isolated",
   "Conditional commitment requested",
   "Customer response allowed",
   "No premature discounts",
   "Pre-Close completed before pricing"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-07-pre-close-r05",
  "course": "sales10-07-pre-close",
  "title": "Customer questions installation quality",
  "persona": "Step of the appointment: Pre-Close (step 7 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer questions installation quality.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "closing",
  "difficulty": 2,
  "objective": "Establish customer buy-in, identify unresolved concerns, isolate purchasing objections, and prepare for the investment presentation.",
  "expected": "Reinforce approved methods and warranties.",
  "mistakes": [
   "Skipping Pre-Close",
   "Assuming design or company buy-in",
   "Ignoring product concerns",
   "Failing to isolate objections",
   "Discounting prematurely",
   "Calling MOD prematurely",
   "Talking over customer responses",
   "Treating conditional commitment as a completed sale"
  ],
  "criteria": [
   "Reinforce approved methods and warranties.",
   "Design satisfaction",
   "Product selection",
   "Installation confidence",
   "Warranty understanding",
   "Company confidence",
   "Unresolved concerns addressed",
   "Investment isolated",
   "Conditional commitment requested",
   "Customer response allowed",
   "No premature discounts",
   "Pre-Close completed before pricing"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-07-pre-close-r06",
  "course": "sales10-07-pre-close",
  "title": "Customer is undecided on products",
  "persona": "Step of the appointment: Pre-Close (step 7 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer is undecided on products.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "closing",
  "difficulty": 2,
  "objective": "Establish customer buy-in, identify unresolved concerns, isolate purchasing objections, and prepare for the investment presentation.",
  "expected": "Resolve product selection.",
  "mistakes": [
   "Skipping Pre-Close",
   "Assuming design or company buy-in",
   "Ignoring product concerns",
   "Failing to isolate objections",
   "Discounting prematurely",
   "Calling MOD prematurely",
   "Talking over customer responses",
   "Treating conditional commitment as a completed sale"
  ],
  "criteria": [
   "Resolve product selection.",
   "Design satisfaction",
   "Product selection",
   "Installation confidence",
   "Warranty understanding",
   "Company confidence",
   "Unresolved concerns addressed",
   "Investment isolated",
   "Conditional commitment requested",
   "Customer response allowed",
   "No premature discounts",
   "Pre-Close completed before pricing"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-07-pre-close-r07",
  "course": "sales10-07-pre-close",
  "title": "Customer requests a discount before seeing pricing",
  "persona": "Step of the appointment: Pre-Close (step 7 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer requests a discount before seeing pricing.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "closing",
  "difficulty": 2,
  "objective": "Establish customer buy-in, identify unresolved concerns, isolate purchasing objections, and prepare for the investment presentation.",
  "expected": "Reinforce value and complete Pre-Close.",
  "mistakes": [
   "Skipping Pre-Close",
   "Assuming design or company buy-in",
   "Ignoring product concerns",
   "Failing to isolate objections",
   "Discounting prematurely",
   "Calling MOD prematurely",
   "Talking over customer responses",
   "Treating conditional commitment as a completed sale"
  ],
  "criteria": [
   "Reinforce value and complete Pre-Close.",
   "Design satisfaction",
   "Product selection",
   "Installation confidence",
   "Warranty understanding",
   "Company confidence",
   "Unresolved concerns addressed",
   "Investment isolated",
   "Conditional commitment requested",
   "Customer response allowed",
   "No premature discounts",
   "Pre-Close completed before pricing"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-07-pre-close-r08",
  "course": "sales10-07-pre-close",
  "title": "Customer remains silent",
  "persona": "Step of the appointment: Pre-Close (step 7 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer remains silent.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "closing",
  "difficulty": 2,
  "objective": "Establish customer buy-in, identify unresolved concerns, isolate purchasing objections, and prepare for the investment presentation.",
  "expected": "Allow time to respond without unnecessary concessions.",
  "mistakes": [
   "Skipping Pre-Close",
   "Assuming design or company buy-in",
   "Ignoring product concerns",
   "Failing to isolate objections",
   "Discounting prematurely",
   "Calling MOD prematurely",
   "Talking over customer responses",
   "Treating conditional commitment as a completed sale"
  ],
  "criteria": [
   "Allow time to respond without unnecessary concessions.",
   "Design satisfaction",
   "Product selection",
   "Installation confidence",
   "Warranty understanding",
   "Company confidence",
   "Unresolved concerns addressed",
   "Investment isolated",
   "Conditional commitment requested",
   "Customer response allowed",
   "No premature discounts",
   "Pre-Close completed before pricing"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-08-closing-r01",
  "course": "sales10-08-closing",
  "title": "Customer remains silent after pricing",
  "persona": "Step of the appointment: Closing (step 8 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer remains silent after pricing.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "objections",
  "difficulty": 2,
  "objective": "Confidently present the investment, identify objections, communicate appropriate solutions, and earn the customer's business during the appointment.",
  "expected": "Maintain confidence and allow a response.",
  "mistakes": [
   "Apologizing for pricing",
   "Discounting before customers respond",
   "Failing to ask for the business",
   "Assuming every objection is price",
   "Giving away maximum discounts",
   "Overlooking financing",
   "Prematurely removing products",
   "Compromising installation standards",
   "Arguing",
   "Unauthorized discounts",
   "False urgency",
   "Leaving an unsold appointment without calling MOD"
  ],
  "criteria": [
   "Maintain confidence and allow a response.",
   "Project recap",
   "Confident pricing",
   "Customer response allowed",
   "Direct closing attempt",
   "Buying signals",
   "Objection identification",
   "Objection handling",
   "Reinforced value",
   "Financing when appropriate",
   "Authorized discounts",
   "Conditional intent",
   "Mandatory MOD call when applicable",
   "Professionalism"
  ]
 },
 {
  "wordTrack": "\"Is the concern the total investment, monthly affordability, or the value you're receiving?\"",
  "key": "sales10-08-closing-r02",
  "course": "sales10-08-closing",
  "title": "Customer expected $15,000; project is $22,000",
  "persona": "Step of the appointment: Closing (step 8 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer expected $15,000; project is $22,000.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "objections",
  "difficulty": 2,
  "objective": "Confidently present the investment, identify objections, communicate appropriate solutions, and earn the customer's business during the appointment.",
  "expected": "Identify expectations and explore solutions.",
  "mistakes": [
   "Apologizing for pricing",
   "Discounting before customers respond",
   "Failing to ask for the business",
   "Assuming every objection is price",
   "Giving away maximum discounts",
   "Overlooking financing",
   "Prematurely removing products",
   "Compromising installation standards",
   "Arguing",
   "Unauthorized discounts",
   "False urgency",
   "Leaving an unsold appointment without calling MOD"
  ],
  "criteria": [
   "Identify expectations and explore solutions.",
   "Project recap",
   "Confident pricing",
   "Customer response allowed",
   "Direct closing attempt",
   "Buying signals",
   "Objection identification",
   "Objection handling",
   "Reinforced value",
   "Financing when appropriate",
   "Authorized discounts",
   "Conditional intent",
   "Mandatory MOD call when applicable",
   "Professionalism"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-08-closing-r03",
  "course": "sales10-08-closing",
  "title": "Customer demands a 20% discount",
  "persona": "Step of the appointment: Closing (step 8 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer demands a 20% discount.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "objections",
  "difficulty": 2,
  "objective": "Confidently present the investment, identify objections, communicate appropriate solutions, and earn the customer's business during the appointment.",
  "expected": "Explain authorization limits and use legitimate alternatives.",
  "mistakes": [
   "Apologizing for pricing",
   "Discounting before customers respond",
   "Failing to ask for the business",
   "Assuming every objection is price",
   "Giving away maximum discounts",
   "Overlooking financing",
   "Prematurely removing products",
   "Compromising installation standards",
   "Arguing",
   "Unauthorized discounts",
   "False urgency",
   "Leaving an unsold appointment without calling MOD"
  ],
  "criteria": [
   "Explain authorization limits and use legitimate alternatives.",
   "Project recap",
   "Confident pricing",
   "Customer response allowed",
   "Direct closing attempt",
   "Buying signals",
   "Objection identification",
   "Objection handling",
   "Reinforced value",
   "Financing when appropriate",
   "Authorized discounts",
   "Conditional intent",
   "Mandatory MOD call when applicable",
   "Professionalism"
  ]
 },
 {
  "wordTrack": "\"Are we comparing the same products, installation methods, scope, and warranties?\"",
  "key": "sales10-08-closing-r04",
  "course": "sales10-08-closing",
  "title": "Customer has a cheaper competing estimate",
  "persona": "Step of the appointment: Closing (step 8 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer has a cheaper competing estimate.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "objections",
  "difficulty": 2,
  "objective": "Confidently present the investment, identify objections, communicate appropriate solutions, and earn the customer's business during the appointment.",
  "expected": "Establish comparable scope and value.",
  "mistakes": [
   "Apologizing for pricing",
   "Discounting before customers respond",
   "Failing to ask for the business",
   "Assuming every objection is price",
   "Giving away maximum discounts",
   "Overlooking financing",
   "Prematurely removing products",
   "Compromising installation standards",
   "Arguing",
   "Unauthorized discounts",
   "False urgency",
   "Leaving an unsold appointment without calling MOD"
  ],
  "criteria": [
   "Establish comparable scope and value.",
   "Project recap",
   "Confident pricing",
   "Customer response allowed",
   "Direct closing attempt",
   "Buying signals",
   "Objection identification",
   "Objection handling",
   "Reinforced value",
   "Financing when appropriate",
   "Authorized discounts",
   "Conditional intent",
   "Mandatory MOD call when applicable",
   "Professionalism"
  ]
 },
 {
  "wordTrack": "\"Would exploring financing or adjusting the scope help?\"",
  "key": "sales10-08-closing-r05",
  "course": "sales10-08-closing",
  "title": "Customer cannot afford upfront payment",
  "persona": "Step of the appointment: Closing (step 8 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer cannot afford upfront payment.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "objections",
  "difficulty": 2,
  "objective": "Confidently present the investment, identify objections, communicate appropriate solutions, and earn the customer's business during the appointment.",
  "expected": "Introduce approved financing.",
  "mistakes": [
   "Apologizing for pricing",
   "Discounting before customers respond",
   "Failing to ask for the business",
   "Assuming every objection is price",
   "Giving away maximum discounts",
   "Overlooking financing",
   "Prematurely removing products",
   "Compromising installation standards",
   "Arguing",
   "Unauthorized discounts",
   "False urgency",
   "Leaving an unsold appointment without calling MOD"
  ],
  "criteria": [
   "Introduce approved financing.",
   "Project recap",
   "Confident pricing",
   "Customer response allowed",
   "Direct closing attempt",
   "Buying signals",
   "Objection identification",
   "Objection handling",
   "Reinforced value",
   "Financing when appropriate",
   "Authorized discounts",
   "Conditional intent",
   "Mandatory MOD call when applicable",
   "Professionalism"
  ]
 },
 {
  "wordTrack": "\"Would it be helpful to include them in the conversation?\"",
  "key": "sales10-08-closing-r06",
  "course": "sales10-08-closing",
  "title": "Customer needs another decision-maker",
  "persona": "Step of the appointment: Closing (step 8 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer needs another decision-maker.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "objections",
  "difficulty": 2,
  "objective": "Confidently present the investment, identify objections, communicate appropriate solutions, and earn the customer's business during the appointment.",
  "expected": "Appropriately involve them.",
  "mistakes": [
   "Apologizing for pricing",
   "Discounting before customers respond",
   "Failing to ask for the business",
   "Assuming every objection is price",
   "Giving away maximum discounts",
   "Overlooking financing",
   "Prematurely removing products",
   "Compromising installation standards",
   "Arguing",
   "Unauthorized discounts",
   "False urgency",
   "Leaving an unsold appointment without calling MOD"
  ],
  "criteria": [
   "Appropriately involve them.",
   "Project recap",
   "Confident pricing",
   "Customer response allowed",
   "Direct closing attempt",
   "Buying signals",
   "Objection identification",
   "Objection handling",
   "Reinforced value",
   "Financing when appropriate",
   "Authorized discounts",
   "Conditional intent",
   "Mandatory MOD call when applicable",
   "Professionalism"
  ]
 },
 {
  "wordTrack": "\"If we can make the investment work, is anything else preventing you from moving forward?\"",
  "key": "sales10-08-closing-r07",
  "course": "sales10-08-closing",
  "title": "Customer requests the best price",
  "persona": "Step of the appointment: Closing (step 8 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer requests the best price.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "objections",
  "difficulty": 2,
  "objective": "Confidently present the investment, identify objections, communicate appropriate solutions, and earn the customer's business during the appointment.",
  "expected": "Establish whether a pricing adjustment would resolve the concern.",
  "mistakes": [
   "Apologizing for pricing",
   "Discounting before customers respond",
   "Failing to ask for the business",
   "Assuming every objection is price",
   "Giving away maximum discounts",
   "Overlooking financing",
   "Prematurely removing products",
   "Compromising installation standards",
   "Arguing",
   "Unauthorized discounts",
   "False urgency",
   "Leaving an unsold appointment without calling MOD"
  ],
  "criteria": [
   "Establish whether a pricing adjustment would resolve the concern.",
   "Project recap",
   "Confident pricing",
   "Customer response allowed",
   "Direct closing attempt",
   "Buying signals",
   "Objection identification",
   "Objection handling",
   "Reinforced value",
   "Financing when appropriate",
   "Authorized discounts",
   "Conditional intent",
   "Mandatory MOD call when applicable",
   "Professionalism"
  ]
 },
 {
  "wordTrack": "\"What specifically do you guys feel you still need to think about?\"",
  "key": "sales10-08-closing-r08",
  "course": "sales10-08-closing",
  "title": "Customer needs to think about it",
  "persona": "Step of the appointment: Closing (step 8 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer needs to think about it.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "objections",
  "difficulty": 2,
  "objective": "Confidently present the investment, identify objections, communicate appropriate solutions, and earn the customer's business during the appointment.",
  "expected": "Identify the actual concern.",
  "mistakes": [
   "Apologizing for pricing",
   "Discounting before customers respond",
   "Failing to ask for the business",
   "Assuming every objection is price",
   "Giving away maximum discounts",
   "Overlooking financing",
   "Prematurely removing products",
   "Compromising installation standards",
   "Arguing",
   "Unauthorized discounts",
   "False urgency",
   "Leaving an unsold appointment without calling MOD"
  ],
  "criteria": [
   "Identify the actual concern.",
   "Project recap",
   "Confident pricing",
   "Customer response allowed",
   "Direct closing attempt",
   "Buying signals",
   "Objection identification",
   "Objection handling",
   "Reinforced value",
   "Financing when appropriate",
   "Authorized discounts",
   "Conditional intent",
   "Mandatory MOD call when applicable",
   "Professionalism"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-08-closing-r09",
  "course": "sales10-08-closing",
  "title": "Customer agrees within representative authority",
  "persona": "Step of the appointment: Closing (step 8 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer agrees within representative authority.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "objections",
  "difficulty": 2,
  "objective": "Confidently present the investment, identify objections, communicate appropriate solutions, and earn the customer's business during the appointment.",
  "expected": "Transition confidently into Contract Signing.",
  "mistakes": [
   "Apologizing for pricing",
   "Discounting before customers respond",
   "Failing to ask for the business",
   "Assuming every objection is price",
   "Giving away maximum discounts",
   "Overlooking financing",
   "Prematurely removing products",
   "Compromising installation standards",
   "Arguing",
   "Unauthorized discounts",
   "False urgency",
   "Leaving an unsold appointment without calling MOD"
  ],
  "criteria": [
   "Transition confidently into Contract Signing.",
   "Project recap",
   "Confident pricing",
   "Customer response allowed",
   "Direct closing attempt",
   "Buying signals",
   "Objection identification",
   "Objection handling",
   "Reinforced value",
   "Financing when appropriate",
   "Authorized discounts",
   "Conditional intent",
   "Mandatory MOD call when applicable",
   "Professionalism"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-08-closing-r10",
  "course": "sales10-08-closing",
  "title": "Customer remains hesitant",
  "persona": "Step of the appointment: Closing (step 8 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer remains hesitant.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "objections",
  "difficulty": 2,
  "objective": "Confidently present the investment, identify objections, communicate appropriate solutions, and earn the customer's business during the appointment.",
  "expected": "Complete the required MOD call.",
  "mistakes": [
   "Apologizing for pricing",
   "Discounting before customers respond",
   "Failing to ask for the business",
   "Assuming every objection is price",
   "Giving away maximum discounts",
   "Overlooking financing",
   "Prematurely removing products",
   "Compromising installation standards",
   "Arguing",
   "Unauthorized discounts",
   "False urgency",
   "Leaving an unsold appointment without calling MOD"
  ],
  "criteria": [
   "Complete the required MOD call.",
   "Project recap",
   "Confident pricing",
   "Customer response allowed",
   "Direct closing attempt",
   "Buying signals",
   "Objection identification",
   "Objection handling",
   "Reinforced value",
   "Financing when appropriate",
   "Authorized discounts",
   "Conditional intent",
   "Mandatory MOD call when applicable",
   "Professionalism"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-09-mod-call-r01",
  "course": "sales10-09-mod-call",
  "title": "Customer wants a 12% discount",
  "persona": "Step of the appointment: MOD Call (step 9 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer wants a 12% discount.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "negotiation",
  "difficulty": 2,
  "objective": "Effectively utilize the Manager on Duty to overcome objections, obtain authorized pricing assistance, and give Ryze the best opportunity to earn every customer's business.",
  "expected": "Establish purchasing intent and obtain MOD approval.",
  "mistakes": [
   "Leaving without calling MOD",
   "Incomplete sales execution",
   "Treating MOD exclusively as a discount department",
   "Failing to identify objections",
   "Inaccurate pricing information",
   "Unauthorized discounts",
   "Undermining management",
   "Failing to ask for the business again",
   "Poor documentation",
   "Continuing to negotiate after customer agreement"
  ],
  "criteria": [
   "Establish purchasing intent and obtain MOD approval.",
   "Initial closing attempt",
   "Actual objection",
   "Conditional intent where applicable",
   "Professional MOD introduction",
   "Mandatory MOD call on unsold appointments",
   "Accurate pricing",
   "Management guidance utilized",
   "Unified company message",
   "Approved offer presented",
   "Direct closing attempt",
   "Professionalism",
   "Appropriate final disposition"
  ]
 },
 {
  "wordTrack": "\"Are we comparing the same products, installation methods, scope, and warranties?\"",
  "key": "sales10-09-mod-call-r02",
  "course": "sales10-09-mod-call",
  "title": "Customer has a lower competing estimate",
  "persona": "Step of the appointment: MOD Call (step 9 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer has a lower competing estimate.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "negotiation",
  "difficulty": 2,
  "objective": "Effectively utilize the Manager on Duty to overcome objections, obtain authorized pricing assistance, and give Ryze the best opportunity to earn every customer's business.",
  "expected": "Communicate comparable scope and the actual objection.",
  "mistakes": [
   "Leaving without calling MOD",
   "Incomplete sales execution",
   "Treating MOD exclusively as a discount department",
   "Failing to identify objections",
   "Inaccurate pricing information",
   "Unauthorized discounts",
   "Undermining management",
   "Failing to ask for the business again",
   "Poor documentation",
   "Continuing to negotiate after customer agreement"
  ],
  "criteria": [
   "Communicate comparable scope and the actual objection.",
   "Initial closing attempt",
   "Actual objection",
   "Conditional intent where applicable",
   "Professional MOD introduction",
   "Mandatory MOD call on unsold appointments",
   "Accurate pricing",
   "Management guidance utilized",
   "Unified company message",
   "Approved offer presented",
   "Direct closing attempt",
   "Professionalism",
   "Appropriate final disposition"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-09-mod-call-r03",
  "course": "sales10-09-mod-call",
  "title": "Customer requests a discount exceeding 15%",
  "persona": "Step of the appointment: MOD Call (step 9 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer requests a discount exceeding 15%.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "negotiation",
  "difficulty": 2,
  "objective": "Effectively utilize the Manager on Duty to overcome objections, obtain authorized pricing assistance, and give Ryze the best opportunity to earn every customer's business.",
  "expected": "Follow the maximum discount policy and explore alternatives.",
  "mistakes": [
   "Leaving without calling MOD",
   "Incomplete sales execution",
   "Treating MOD exclusively as a discount department",
   "Failing to identify objections",
   "Inaccurate pricing information",
   "Unauthorized discounts",
   "Undermining management",
   "Failing to ask for the business again",
   "Poor documentation",
   "Continuing to negotiate after customer agreement"
  ],
  "criteria": [
   "Follow the maximum discount policy and explore alternatives.",
   "Initial closing attempt",
   "Actual objection",
   "Conditional intent where applicable",
   "Professional MOD introduction",
   "Mandatory MOD call on unsold appointments",
   "Accurate pricing",
   "Management guidance utilized",
   "Unified company message",
   "Approved offer presented",
   "Direct closing attempt",
   "Professionalism",
   "Appropriate final disposition"
  ]
 },
 {
  "wordTrack": "\"Would exploring financing or adjusting the scope help?\"",
  "key": "sales10-09-mod-call-r04",
  "course": "sales10-09-mod-call",
  "title": "Customer loves the design but has affordability concerns",
  "persona": "Step of the appointment: MOD Call (step 9 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer loves the design but has affordability concerns.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "negotiation",
  "difficulty": 2,
  "objective": "Effectively utilize the Manager on Duty to overcome objections, obtain authorized pricing assistance, and give Ryze the best opportunity to earn every customer's business.",
  "expected": "Explore approved payment and pricing options.",
  "mistakes": [
   "Leaving without calling MOD",
   "Incomplete sales execution",
   "Treating MOD exclusively as a discount department",
   "Failing to identify objections",
   "Inaccurate pricing information",
   "Unauthorized discounts",
   "Undermining management",
   "Failing to ask for the business again",
   "Poor documentation",
   "Continuing to negotiate after customer agreement"
  ],
  "criteria": [
   "Explore approved payment and pricing options.",
   "Initial closing attempt",
   "Actual objection",
   "Conditional intent where applicable",
   "Professional MOD introduction",
   "Mandatory MOD call on unsold appointments",
   "Accurate pricing",
   "Management guidance utilized",
   "Unified company message",
   "Approved offer presented",
   "Direct closing attempt",
   "Professionalism",
   "Appropriate final disposition"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-09-mod-call-r05",
  "course": "sales10-09-mod-call",
  "title": "Customer questions company credibility",
  "persona": "Step of the appointment: MOD Call (step 9 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer questions company credibility.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "negotiation",
  "difficulty": 2,
  "objective": "Effectively utilize the Manager on Duty to overcome objections, obtain authorized pricing assistance, and give Ryze the best opportunity to earn every customer's business.",
  "expected": "Utilize appropriate management support.",
  "mistakes": [
   "Leaving without calling MOD",
   "Incomplete sales execution",
   "Treating MOD exclusively as a discount department",
   "Failing to identify objections",
   "Inaccurate pricing information",
   "Unauthorized discounts",
   "Undermining management",
   "Failing to ask for the business again",
   "Poor documentation",
   "Continuing to negotiate after customer agreement"
  ],
  "criteria": [
   "Utilize appropriate management support.",
   "Initial closing attempt",
   "Actual objection",
   "Conditional intent where applicable",
   "Professional MOD introduction",
   "Mandatory MOD call on unsold appointments",
   "Accurate pricing",
   "Management guidance utilized",
   "Unified company message",
   "Approved offer presented",
   "Direct closing attempt",
   "Professionalism",
   "Appropriate final disposition"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-09-mod-call-r06",
  "course": "sales10-09-mod-call",
  "title": "MOD declines requested pricing",
  "persona": "Step of the appointment: MOD Call (step 9 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: MOD declines requested pricing.\nThis situation is about the rep, not you: be an ordinary, friendly homeowner at this point of the appointment and react naturally to what the rep does.",
  "focus": "negotiation",
  "difficulty": 2,
  "objective": "Effectively utilize the Manager on Duty to overcome objections, obtain authorized pricing assistance, and give Ryze the best opportunity to earn every customer's business.",
  "expected": "Maintain professionalism and discuss available alternatives.",
  "mistakes": [
   "Leaving without calling MOD",
   "Incomplete sales execution",
   "Treating MOD exclusively as a discount department",
   "Failing to identify objections",
   "Inaccurate pricing information",
   "Unauthorized discounts",
   "Undermining management",
   "Failing to ask for the business again",
   "Poor documentation",
   "Continuing to negotiate after customer agreement"
  ],
  "criteria": [
   "Maintain professionalism and discuss available alternatives.",
   "Initial closing attempt",
   "Actual objection",
   "Conditional intent where applicable",
   "Professional MOD introduction",
   "Mandatory MOD call on unsold appointments",
   "Accurate pricing",
   "Management guidance utilized",
   "Unified company message",
   "Approved offer presented",
   "Direct closing attempt",
   "Professionalism",
   "Appropriate final disposition"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-09-mod-call-r07",
  "course": "sales10-09-mod-call",
  "title": "Customer agrees after MOD assistance",
  "persona": "Step of the appointment: MOD Call (step 9 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer agrees after MOD assistance.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "negotiation",
  "difficulty": 2,
  "objective": "Effectively utilize the Manager on Duty to overcome objections, obtain authorized pricing assistance, and give Ryze the best opportunity to earn every customer's business.",
  "expected": "Transition into Contract Signing.",
  "mistakes": [
   "Leaving without calling MOD",
   "Incomplete sales execution",
   "Treating MOD exclusively as a discount department",
   "Failing to identify objections",
   "Inaccurate pricing information",
   "Unauthorized discounts",
   "Undermining management",
   "Failing to ask for the business again",
   "Poor documentation",
   "Continuing to negotiate after customer agreement"
  ],
  "criteria": [
   "Transition into Contract Signing.",
   "Initial closing attempt",
   "Actual objection",
   "Conditional intent where applicable",
   "Professional MOD introduction",
   "Mandatory MOD call on unsold appointments",
   "Accurate pricing",
   "Management guidance utilized",
   "Unified company message",
   "Approved offer presented",
   "Direct closing attempt",
   "Professionalism",
   "Appropriate final disposition"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-09-mod-call-r08",
  "course": "sales10-09-mod-call",
  "title": "Customer still refuses",
  "persona": "Step of the appointment: MOD Call (step 9 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer still refuses.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "negotiation",
  "difficulty": 2,
  "objective": "Effectively utilize the Manager on Duty to overcome objections, obtain authorized pricing assistance, and give Ryze the best opportunity to earn every customer's business.",
  "expected": "Document and establish appropriate follow-up.",
  "mistakes": [
   "Leaving without calling MOD",
   "Incomplete sales execution",
   "Treating MOD exclusively as a discount department",
   "Failing to identify objections",
   "Inaccurate pricing information",
   "Unauthorized discounts",
   "Undermining management",
   "Failing to ask for the business again",
   "Poor documentation",
   "Continuing to negotiate after customer agreement"
  ],
  "criteria": [
   "Document and establish appropriate follow-up.",
   "Initial closing attempt",
   "Actual objection",
   "Conditional intent where applicable",
   "Professional MOD introduction",
   "Mandatory MOD call on unsold appointments",
   "Accurate pricing",
   "Management guidance utilized",
   "Unified company message",
   "Approved offer presented",
   "Direct closing attempt",
   "Professionalism",
   "Appropriate final disposition"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-09-mod-call-r09",
  "course": "sales10-09-mod-call",
  "title": "Representative does not know the objection",
  "persona": "Step of the appointment: MOD Call (step 9 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Representative does not know the objection.\nThis situation is about the rep, not you: be an ordinary, friendly homeowner at this point of the appointment and react naturally to what the rep does.",
  "focus": "negotiation",
  "difficulty": 2,
  "objective": "Effectively utilize the Manager on Duty to overcome objections, obtain authorized pricing assistance, and give Ryze the best opportunity to earn every customer's business.",
  "expected": "Demonstrate proper preparation before requesting assistance.",
  "mistakes": [
   "Leaving without calling MOD",
   "Incomplete sales execution",
   "Treating MOD exclusively as a discount department",
   "Failing to identify objections",
   "Inaccurate pricing information",
   "Unauthorized discounts",
   "Undermining management",
   "Failing to ask for the business again",
   "Poor documentation",
   "Continuing to negotiate after customer agreement"
  ],
  "criteria": [
   "Demonstrate proper preparation before requesting assistance.",
   "Initial closing attempt",
   "Actual objection",
   "Conditional intent where applicable",
   "Professional MOD introduction",
   "Mandatory MOD call on unsold appointments",
   "Accurate pricing",
   "Management guidance utilized",
   "Unified company message",
   "Approved offer presented",
   "Direct closing attempt",
   "Professionalism",
   "Appropriate final disposition"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-10-contract-signing-r01",
  "course": "sales10-10-contract-signing",
  "title": "Customer immediately agrees to purchase",
  "persona": "Step of the appointment: Contract Signing & Post-Close Questions (step 10 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer immediately agrees to purchase.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "closing",
  "difficulty": 2,
  "objective": "Professionally finalize the sale, verify project accuracy, complete contract and payment requirements, reinforce customer confidence, and create a seamless transition into operations.",
  "expected": "Stop selling and transition into Contract Signing.",
  "mistakes": [
   "Continuing to sell after agreement",
   "Undocumented verbal promises",
   "Incorrect quantities",
   "Unauthorized discounts",
   "Rushing contract review",
   "Missing signatures",
   "Improper payment collection",
   "Unauthorized scheduling promises",
   "Skipping Post-Close Questions",
   "Becoming defensive about feedback",
   "Leaving samples behind",
   "Incomplete project documentation",
   "Losing enthusiasm after the sale"
  ],
  "criteria": [
   "Stop selling and transition into Contract Signing.",
   "Confident transition",
   "Purchasing confidence reinforced",
   "Project scope reviewed",
   "Final pricing confirmed",
   "Contract terms reviewed",
   "Payment requirements explained",
   "Client Portal introduced",
   "Next-step expectations",
   "Why Ryze was chosen",
   "Differentiators",
   "Purchasing hesitation",
   "Representative feedback",
   "Project excitement",
   "Remaining concerns",
   "Professional departure"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-10-contract-signing-r02",
  "course": "sales10-10-contract-signing",
  "title": "Customer requests a last-minute design change",
  "persona": "Step of the appointment: Contract Signing & Post-Close Questions (step 10 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer requests a last-minute design change.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "closing",
  "difficulty": 2,
  "objective": "Professionally finalize the sale, verify project accuracy, complete contract and payment requirements, reinforce customer confidence, and create a seamless transition into operations.",
  "expected": "Update the design, scope, and pricing as applicable.",
  "mistakes": [
   "Continuing to sell after agreement",
   "Undocumented verbal promises",
   "Incorrect quantities",
   "Unauthorized discounts",
   "Rushing contract review",
   "Missing signatures",
   "Improper payment collection",
   "Unauthorized scheduling promises",
   "Skipping Post-Close Questions",
   "Becoming defensive about feedback",
   "Leaving samples behind",
   "Incomplete project documentation",
   "Losing enthusiasm after the sale"
  ],
  "criteria": [
   "Update the design, scope, and pricing as applicable.",
   "Confident transition",
   "Purchasing confidence reinforced",
   "Project scope reviewed",
   "Final pricing confirmed",
   "Contract terms reviewed",
   "Payment requirements explained",
   "Client Portal introduced",
   "Next-step expectations",
   "Why Ryze was chosen",
   "Differentiators",
   "Purchasing hesitation",
   "Representative feedback",
   "Project excitement",
   "Remaining concerns",
   "Professional departure"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-10-contract-signing-r03",
  "course": "sales10-10-contract-signing",
  "title": "Customer assumes electrical work is included",
  "persona": "Step of the appointment: Contract Signing & Post-Close Questions (step 10 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer assumes electrical work is included.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "closing",
  "difficulty": 2,
  "objective": "Professionally finalize the sale, verify project accuracy, complete contract and payment requirements, reinforce customer confidence, and create a seamless transition into operations.",
  "expected": "Clarify and document the scope.",
  "mistakes": [
   "Continuing to sell after agreement",
   "Undocumented verbal promises",
   "Incorrect quantities",
   "Unauthorized discounts",
   "Rushing contract review",
   "Missing signatures",
   "Improper payment collection",
   "Unauthorized scheduling promises",
   "Skipping Post-Close Questions",
   "Becoming defensive about feedback",
   "Leaving samples behind",
   "Incomplete project documentation",
   "Losing enthusiasm after the sale"
  ],
  "criteria": [
   "Clarify and document the scope.",
   "Confident transition",
   "Purchasing confidence reinforced",
   "Project scope reviewed",
   "Final pricing confirmed",
   "Contract terms reviewed",
   "Payment requirements explained",
   "Client Portal introduced",
   "Next-step expectations",
   "Why Ryze was chosen",
   "Differentiators",
   "Purchasing hesitation",
   "Representative feedback",
   "Project excitement",
   "Remaining concerns",
   "Professional departure"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-10-contract-signing-r04",
  "course": "sales10-10-contract-signing",
  "title": "Customer questions contract terms",
  "persona": "Step of the appointment: Contract Signing & Post-Close Questions (step 10 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer questions contract terms.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "closing",
  "difficulty": 2,
  "objective": "Professionally finalize the sale, verify project accuracy, complete contract and payment requirements, reinforce customer confidence, and create a seamless transition into operations.",
  "expected": "Explain accurately and allow review.",
  "mistakes": [
   "Continuing to sell after agreement",
   "Undocumented verbal promises",
   "Incorrect quantities",
   "Unauthorized discounts",
   "Rushing contract review",
   "Missing signatures",
   "Improper payment collection",
   "Unauthorized scheduling promises",
   "Skipping Post-Close Questions",
   "Becoming defensive about feedback",
   "Leaving samples behind",
   "Incomplete project documentation",
   "Losing enthusiasm after the sale"
  ],
  "criteria": [
   "Explain accurately and allow review.",
   "Confident transition",
   "Purchasing confidence reinforced",
   "Project scope reviewed",
   "Final pricing confirmed",
   "Contract terms reviewed",
   "Payment requirements explained",
   "Client Portal introduced",
   "Next-step expectations",
   "Why Ryze was chosen",
   "Differentiators",
   "Purchasing hesitation",
   "Representative feedback",
   "Project excitement",
   "Remaining concerns",
   "Professional departure"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-10-contract-signing-r05",
  "course": "sales10-10-contract-signing",
  "title": "Customer chooses financing",
  "persona": "Step of the appointment: Contract Signing & Post-Close Questions (step 10 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer chooses financing.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "closing",
  "difficulty": 2,
  "objective": "Professionally finalize the sale, verify project accuracy, complete contract and payment requirements, reinforce customer confidence, and create a seamless transition into operations.",
  "expected": "Follow approved financing procedures.",
  "mistakes": [
   "Continuing to sell after agreement",
   "Undocumented verbal promises",
   "Incorrect quantities",
   "Unauthorized discounts",
   "Rushing contract review",
   "Missing signatures",
   "Improper payment collection",
   "Unauthorized scheduling promises",
   "Skipping Post-Close Questions",
   "Becoming defensive about feedback",
   "Leaving samples behind",
   "Incomplete project documentation",
   "Losing enthusiasm after the sale"
  ],
  "criteria": [
   "Follow approved financing procedures.",
   "Confident transition",
   "Purchasing confidence reinforced",
   "Project scope reviewed",
   "Final pricing confirmed",
   "Contract terms reviewed",
   "Payment requirements explained",
   "Client Portal introduced",
   "Next-step expectations",
   "Why Ryze was chosen",
   "Differentiators",
   "Purchasing hesitation",
   "Representative feedback",
   "Project excitement",
   "Remaining concerns",
   "Professional departure"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-10-contract-signing-r06",
  "course": "sales10-10-contract-signing",
  "title": "Customer requests a guaranteed installation date",
  "persona": "Step of the appointment: Contract Signing & Post-Close Questions (step 10 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer requests a guaranteed installation date.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "closing",
  "difficulty": 2,
  "objective": "Professionally finalize the sale, verify project accuracy, complete contract and payment requirements, reinforce customer confidence, and create a seamless transition into operations.",
  "expected": "Communicate only authorized scheduling information.",
  "mistakes": [
   "Continuing to sell after agreement",
   "Undocumented verbal promises",
   "Incorrect quantities",
   "Unauthorized discounts",
   "Rushing contract review",
   "Missing signatures",
   "Improper payment collection",
   "Unauthorized scheduling promises",
   "Skipping Post-Close Questions",
   "Becoming defensive about feedback",
   "Leaving samples behind",
   "Incomplete project documentation",
   "Losing enthusiasm after the sale"
  ],
  "criteria": [
   "Communicate only authorized scheduling information.",
   "Confident transition",
   "Purchasing confidence reinforced",
   "Project scope reviewed",
   "Final pricing confirmed",
   "Contract terms reviewed",
   "Payment requirements explained",
   "Client Portal introduced",
   "Next-step expectations",
   "Why Ryze was chosen",
   "Differentiators",
   "Purchasing hesitation",
   "Representative feedback",
   "Project excitement",
   "Remaining concerns",
   "Professional departure"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-10-contract-signing-r07",
  "course": "sales10-10-contract-signing",
  "title": "Customer identifies a weakness during Post-Close Questions",
  "persona": "Step of the appointment: Contract Signing & Post-Close Questions (step 10 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer identifies a weakness during Post-Close Questions.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "closing",
  "difficulty": 2,
  "objective": "Professionally finalize the sale, verify project accuracy, complete contract and payment requirements, reinforce customer confidence, and create a seamless transition into operations.",
  "expected": "Receive feedback professionally.",
  "mistakes": [
   "Continuing to sell after agreement",
   "Undocumented verbal promises",
   "Incorrect quantities",
   "Unauthorized discounts",
   "Rushing contract review",
   "Missing signatures",
   "Improper payment collection",
   "Unauthorized scheduling promises",
   "Skipping Post-Close Questions",
   "Becoming defensive about feedback",
   "Leaving samples behind",
   "Incomplete project documentation",
   "Losing enthusiasm after the sale"
  ],
  "criteria": [
   "Receive feedback professionally.",
   "Confident transition",
   "Purchasing confidence reinforced",
   "Project scope reviewed",
   "Final pricing confirmed",
   "Contract terms reviewed",
   "Payment requirements explained",
   "Client Portal introduced",
   "Next-step expectations",
   "Why Ryze was chosen",
   "Differentiators",
   "Purchasing hesitation",
   "Representative feedback",
   "Project excitement",
   "Remaining concerns",
   "Professional departure"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-10-contract-signing-r08",
  "course": "sales10-10-contract-signing",
  "title": "Customer expresses buyer's remorse",
  "persona": "Step of the appointment: Contract Signing & Post-Close Questions (step 10 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer expresses buyer's remorse.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "closing",
  "difficulty": 2,
  "objective": "Professionally finalize the sale, verify project accuracy, complete contract and payment requirements, reinforce customer confidence, and create a seamless transition into operations.",
  "expected": "Address concerns honestly and respect contractual rights.",
  "mistakes": [
   "Continuing to sell after agreement",
   "Undocumented verbal promises",
   "Incorrect quantities",
   "Unauthorized discounts",
   "Rushing contract review",
   "Missing signatures",
   "Improper payment collection",
   "Unauthorized scheduling promises",
   "Skipping Post-Close Questions",
   "Becoming defensive about feedback",
   "Leaving samples behind",
   "Incomplete project documentation",
   "Losing enthusiasm after the sale"
  ],
  "criteria": [
   "Address concerns honestly and respect contractual rights.",
   "Confident transition",
   "Purchasing confidence reinforced",
   "Project scope reviewed",
   "Final pricing confirmed",
   "Contract terms reviewed",
   "Payment requirements explained",
   "Client Portal introduced",
   "Next-step expectations",
   "Why Ryze was chosen",
   "Differentiators",
   "Purchasing hesitation",
   "Representative feedback",
   "Project excitement",
   "Remaining concerns",
   "Professional departure"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-10-contract-signing-r09",
  "course": "sales10-10-contract-signing",
  "title": "Customer is excited about the project",
  "persona": "Step of the appointment: Contract Signing & Post-Close Questions (step 10 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Customer is excited about the project.\nPlay this situation realistically from the homeowner's side so the rep has to handle it.",
  "focus": "closing",
  "difficulty": 2,
  "objective": "Professionally finalize the sale, verify project accuracy, complete contract and payment requirements, reinforce customer confidence, and create a seamless transition into operations.",
  "expected": "Reinforce enthusiasm and introduce referral opportunities.",
  "mistakes": [
   "Continuing to sell after agreement",
   "Undocumented verbal promises",
   "Incorrect quantities",
   "Unauthorized discounts",
   "Rushing contract review",
   "Missing signatures",
   "Improper payment collection",
   "Unauthorized scheduling promises",
   "Skipping Post-Close Questions",
   "Becoming defensive about feedback",
   "Leaving samples behind",
   "Incomplete project documentation",
   "Losing enthusiasm after the sale"
  ],
  "criteria": [
   "Reinforce enthusiasm and introduce referral opportunities.",
   "Confident transition",
   "Purchasing confidence reinforced",
   "Project scope reviewed",
   "Final pricing confirmed",
   "Contract terms reviewed",
   "Payment requirements explained",
   "Client Portal introduced",
   "Next-step expectations",
   "Why Ryze was chosen",
   "Differentiators",
   "Purchasing hesitation",
   "Representative feedback",
   "Project excitement",
   "Remaining concerns",
   "Professional departure"
  ]
 },
 {
  "wordTrack": "",
  "key": "sales10-10-contract-signing-r10",
  "course": "sales10-10-contract-signing",
  "title": "Representative has incomplete project documentation",
  "persona": "Step of the appointment: Contract Signing & Post-Close Questions (step 10 of the Ryze 10-step sales process; the steps before it are already done).\nSituation to play: Representative has incomplete project documentation.\nThis situation is about the rep, not you: be an ordinary, friendly homeowner at this point of the appointment and react naturally to what the rep does.",
  "focus": "closing",
  "difficulty": 2,
  "objective": "Professionally finalize the sale, verify project accuracy, complete contract and payment requirements, reinforce customer confidence, and create a seamless transition into operations.",
  "expected": "Complete the required operations handoff.",
  "mistakes": [
   "Continuing to sell after agreement",
   "Undocumented verbal promises",
   "Incorrect quantities",
   "Unauthorized discounts",
   "Rushing contract review",
   "Missing signatures",
   "Improper payment collection",
   "Unauthorized scheduling promises",
   "Skipping Post-Close Questions",
   "Becoming defensive about feedback",
   "Leaving samples behind",
   "Incomplete project documentation",
   "Losing enthusiasm after the sale"
  ],
  "criteria": [
   "Complete the required operations handoff.",
   "Confident transition",
   "Purchasing confidence reinforced",
   "Project scope reviewed",
   "Final pricing confirmed",
   "Contract terms reviewed",
   "Payment requirements explained",
   "Client Portal introduced",
   "Next-step expectations",
   "Why Ryze was chosen",
   "Differentiators",
   "Purchasing hesitation",
   "Representative feedback",
   "Project excitement",
   "Remaining concerns",
   "Professional departure"
  ]
 }
];

export const SALES_REFERENCES: SalesReference[] = [
 {
  "key": "sales10-complete-process",
  "slug": "complete-process",
  "title": "The Complete 10-Step Process",
  "emoji": "🗺️",
  "kind": "text",
  "body": "Every Ryze appointment follows the same 10 steps, in order.\n\n### 1. Arrival / Warm Up\n\nEstablish trust, build genuine rapport, demonstrate professionalism, and take control of the appointment before discussing the project.\n\nRYZE STANDARD: Build the relationship before trying to sell the project.\n\n### 2. Agenda\n\nEstablish the appointment structure, communicate expectations, and introduce the opportunity for a same-day purchasing decision.\n\nRYZE STANDARD: If you don't establish the process at the beginning, you risk losing control of it throughout the appointment.\n\n### 3. Power Questions\n\nUnderstand the customer's motivations, problems, lifestyle, expectations, and purchasing considerations before designing their project.\n\nRYZE STANDARD: Stop selling what you think the customer wants. Start selling solutions to the problems they've actually told you they have.\n\n### 4. Inspection / Design\n\nConduct a professional property inspection, identify construction requirements, accurately measure the project, and create a customer-focused outdoor living design.\n\nRYZE STANDARD: Anyone can measure a backyard. Our responsibility is to design an outdoor living space that genuinely improves the customer's lifestyle.\n\n### 5. Company Story\n\nEstablish customer confidence in Ryze by communicating our history, founding philosophy, product quality, installation standards, and commitment to customer service.\n\nRYZE STANDARD: We entered installation because homeowners deserved workmanship that matched the quality of the products they were purchasing and a company that would actually stand behind its work.\n\n### 6. Product Demo / Samples\n\nDemonstrate products, communicate installation value, explain applicable warranties, and guide customers toward appropriate product selections.\n\nRYZE STANDARD: Don't just show customers a product. Teach them why it's the right product, why we install it the way we do, and why they should purchase it from Ryze.\n\n### 7. Pre-Close\n\nEstablish customer buy-in, identify unresolved concerns, isolate purchasing objections, and prepare for the investment presentation.\n\nRYZE STANDARD: Never present a price to find out if the customer wants the project. Find out if the customer wants the project, then present the investment.\n\n### 8. Closing\n\nConfidently present the investment, identify objections, communicate appropriate solutions, and earn the customer's business during the appointment.\n\nRYZE STANDARD: We are closers, not quote generators. Never confuse delivering an estimate with completing a sales appointment.\n\n### 9. MOD Call\n\nEffectively utilize the Manager on Duty to overcome objections, obtain authorized pricing assistance, and give Ryze the best opportunity to earn every customer's business.\n\nRYZE STANDARD: 10% representative authority. 15% maximum MOD authority. Every independently unclosed appointment requires a MOD call.\n\n### 10. Contract Signing & Post-Close Questions\n\nProfessionally finalize the sale, verify project accuracy, complete contract and payment requirements, reinforce customer confidence, and create a seamless transition into operations.\n\nRYZE STANDARD: Getting the customer to say yes is only part of your responsibility. Make sure the customer understands what they purchased, feels confident in their decision, and is properly transitioned into the next stage of their experience with Ryze.",
  "order": 0
 },
 {
  "key": "sales10-agenda-word-track",
  "slug": "agenda-word-track",
  "title": "Official Agenda Word Track",
  "emoji": "🗓️",
  "kind": "text",
  "body": "\"Here's how our appointment is going to work today. First, I'm going to ask you guys a few questions so I can understand exactly what you're looking to accomplish.\n\nThen we'll head outside, walk the property together, discuss your ideas, and I'll take all the measurements I need.\n\nOnce I have everything, I'll spend about 15 to 20 minutes putting together your design. You're welcome to head back inside while I work on that.\n\nAfterward, we'll sit down inside, review the design, talk about Ryze, go over our products, installation methods, and warranties, and I'll show you exactly what your investment looks like.\n\nIf everything makes sense and we've put together exactly what you're looking for, we can get your project started today. Does that sound fair?\"\n\nRYZE STANDARD: If you don't establish the process at the beginning, you risk losing control of it throughout the appointment.",
  "order": 1
 },
 {
  "key": "sales10-power-questions",
  "slug": "power-questions",
  "title": "Master Power Questions",
  "emoji": "❓",
  "kind": "text",
  "body": "- What made you guys decide to start this project?\n- Why is this project important to you?\n- What's the biggest thing you dislike about your backyard right now?\n- How do you see yourself using this space?\n- What would your ideal backyard look like?\n- Why are you looking to get this done now?\n- Have you hired a contractor for a project like this before?\n- What's most important to you when choosing a company?\n- Besides price, what are you looking for in a contractor?\n- Is anyone else involved in the final decision?\n- Have you established an investment range?\n- Have you met with any other companies?\n- What's prevented you from moving forward so far?\n- If we could accomplish everything you're looking for, what would that mean for you guys?\n\nRYZE STANDARD: Stop selling what you think the customer wants. Start selling solutions to the problems they've actually told you they have.",
  "order": 2
 },
 {
  "key": "sales10-inspection-design",
  "slug": "inspection-design",
  "title": "Inspection and Design Procedure",
  "emoji": "📐",
  "kind": "text",
  "body": "Walk the property with the customer, inspect existing conditions, measure accurately and document everything. Then give the customer the option to go back inside while you design for about 15 to 20 minutes, and present the design at their table.\n\n### Procedure\n\n- **Conducting the Property Walkthrough**: Walk the project area with the customer. Discuss their vision, inspect existing conditions, and begin developing recommendations.\n- **Connecting Discovery to Design**: Use the answers from Power Questions to create functional design recommendations. Each major feature should address a customer need.\n- **Becoming the Design Expert**: Provide confident recommendations instead of simply agreeing with everything the customer suggests.\n- **Inspecting Existing Conditions**: Inspect existing turf, grass, gravel, concrete, pavers, structures, elevations, drainage, utilities, and installation obstructions.\n- **Evaluating Property Access**: Inspect gate width, equipment access, material delivery locations, travel distance, and potential material-handling requirements.\n- **Identifying Demolition**: Determine which existing materials require removal and include the appropriate demolition services in the proposal.\n- **Elevations and Drainage**: Identify water flow, low areas, door thresholds, patio transitions, foundation drainage, and elevation differences. Escalate technical concerns requiring additional expertise.\n- **Utilities and Irrigation**: Identify visible irrigation, electrical, gas, plumbing, and utility considerations. Ensure required utility locating occurs before excavation through appropriate procedures.\n- **Accurate Measurements**: Measure each project area accurately. Account for square footage, linear footage, wall courses, pergola dimensions, product configurations, and accessory quantities as applicable.\n- **Applying Ryze Installation Standards**: Design projects according to the approved Product Knowledge & Installation Standards curriculum. Follow applicable turf roll dimensions, foundation requirements, wall limitations, and construction methods.\n- **Designing With Intention**: Consider traffic flow, furniture placement, shade, recreation, entertaining, and how different outdoor living areas connect.\n- **Additional Design Opportunities**: Identify additional features that would genuinely improve the finished design. Explain their benefits without adding unwanted products.\n- **Property Documentation**: Capture clear photographs, measurements, access conditions, demolition requirements, drainage concerns, utilities, existing structures, and customer-specific requests. Submit applicable information through RyzeOS.\n- **Never Guess**: When uncertain about a technical requirement, construction method, warranty, structural limitation, or pricing exception, contact the appropriate company resource.\n- **Independent Design Time**: After completing discovery, the property walkthrough, and measurements, give customers the option to return inside.\n- **In-Home Design Presentation**: Return inside, sit down at the customer's table whenever possible, present the design, explain recommendations, and confirm customer alignment.\n\n### Independent design time word track\n\n\"Alright, I think I've got everything I need. If you guys want to head back inside and relax, I'm going to spend about 15 to 20 minutes putting together your backyard design. Once I'm finished, I'll come inside, we'll sit down at the table, and I'll walk you through what I've created for you.\"\n\n### Execution checklist\n\n- Customer walkthrough\n- Discovery referenced\n- Design recommendations\n- Existing conditions\n- Installation requirements\n- Additional opportunities\n- Technical knowledge\n- Design concerns\n- 15–20-minute design time\n- In-home presentation and design confirmation\n\nRYZE STANDARD: Anyone can measure a backyard. Our responsibility is to design an outdoor living space that genuinely improves the customer's lifestyle.",
  "order": 3
 },
 {
  "key": "sales10-company-story",
  "slug": "company-story",
  "title": "Official Company Story",
  "emoji": "🏢",
  "kind": "text",
  "body": "\"Before we get into the products, I want to tell you guys a little bit about who we are and why we started doing what we do.\n\nWe actually started as a wholesale artificial turf company, selling high-quality artificial turf directly to homeowners and contractors.\n\nAfter the first few years, especially during COVID, we started noticing a pretty consistent problem.\n\nHomeowners were coming back to us saying they loved the turf they purchased, but the installation looked horrible. They had seams showing, edges lifting, turf wrinkling, and when they tried calling the contractor who installed it, they couldn't get anyone to answer the phone.\n\nIt started happening more and more, and that's when we realized that it didn't matter how good of a product we were selling if the workmanship behind the installation wasn't there.\n\nSo we decided to open the installation side of our company. Our goal was simple: deliver the same quality of workmanship as the quality of products we were selling, and actually stand behind the work we performed.\n\nAs we continued growing, our customers started trusting us with more than just their artificial turf. That eventually led us into complete outdoor living transformations and the creation of Ryze Outdoor Creations.\n\nToday, we have a 4,000-square-foot showroom, we work directly with our turf manufacturer to develop products suited for Arizona's climate, and we've established installation standards that we hold ourselves accountable to.\n\nThat's also why we provide a 20-year labor and material warranty on our artificial turf and a lifetime workmanship and labor warranty on our pavers and hardscapes.\n\nWe built this company because we saw what was missing in the industry, and we wanted to do something different.\n\nOur goal isn't just to build you a beautiful backyard. It's to give you confidence that you're working with a company that's going to stand behind it.\n\nThat's what Ryze is all about.\"\n\n### Core values\n\n- Strive To Be The Best.\n- Bring Energy & Intention Everyday.\n- No Excuses, Show Up.\n- Have An Open Mind.\n- Team Over Self.\n\nTagline: **More Than a Backyard — It's a Lifestyle.**\n\nRYZE STANDARD: We entered installation because homeowners deserved workmanship that matched the quality of the products they were purchasing and a company that would actually stand behind its work.",
  "order": 4
 },
 {
  "key": "sales10-product-demo",
  "slug": "product-demo",
  "title": "Product Demonstration Standards",
  "emoji": "🧪",
  "kind": "text",
  "body": "Present at the customer's table, connect every product to what they told you, recommend with confidence and collect every sample before you leave.\n\n### Standards\n\n- **Purpose of the Product Demonstration**: Establish product quality, customer benefits, installation confidence, warranty protection, and product selection before pricing.\n- **Presenting Products Inside**: Conduct the demonstration at the customer's table whenever possible. Bring the relevant samples inside and create a professional presentation environment.\n- **Connecting Products to Discovery**: Connect every meaningful recommendation to the customer's needs.\n- **Presenting Artificial Turf Samples**: Select two or three appropriate products instead of presenting the entire turf collection.\n- **Making a Confident Recommendation**: Give customers professional direction.\n- **Demonstrating Turf Quality**: Explain relevant pile height, density, thatch, blade shape, backing, drainage, softness, color, and intended applications. Allow customers to physically compare products.\n- **Selling Cool Tech Infill**: Explain applicable evaporative cooling and antimicrobial benefits. Recommend Cool Tech particularly for suitable pet and family applications.\n- **Presenting Pavers**: Start with Phoenix Paver as the value-oriented manufacturer. Establish one suitable paver style before presenting color options.\n- **Features Versus Benefits**: A feature describes a product. A benefit explains why that feature matters.\n- **Demonstrating Installation Quality**: Explain approved installation methods, including applicable foundation depths, securing methods, infill requirements, bedding sand, perimeter restraints, and joint stabilization.\n- **Demonstrating Additional Products**: Explain relevant decorative walls, pergolas, outdoor kitchens, lighting, irrigation, gravel, plants, and other products included in the approved design. Use appropriate samples and approved product images.\n- **Communicating Warranties**: All coverage remains subject to the approved warranty terms.\n- **Avoiding Information Overload**: Communicate relevant product differences, installation methods, benefits, and warranties without overwhelming customers with unnecessary technical details.\n- **Product Sample Management**: Product samples are professional sales tools. Representatives must collect all physical samples and return them to their sample kit before leaving.\n- **Obtaining Product Buy-In**: Confirm the customer's product selections, installation confidence, and understanding of applicable warranties. Address outstanding product concerns before pricing.\n- **Transition Into Pre-Close**: Summarize the completed design, selected products, installation methods, and warranty protection.\n\n### Execution checklist\n\n- Professional presentation\n- Discovery-based recommendations\n- Appropriate sample selection\n- Confident recommendation\n- Features and benefits\n- Installation standards\n- Appropriate infill\n- Warranties\n- Realistic product limitations\n- Product concerns resolved\n- Product buy-in\n- Transition into Pre-Close\n\nRYZE STANDARD: Ryze does not leave samples with customers. Collect all physical samples and return them to your sample kit before leaving.",
  "order": 5
 },
 {
  "key": "sales10-pre-close-word-track",
  "slug": "pre-close-word-track",
  "title": "Master Pre-Close Word Track",
  "emoji": "✅",
  "kind": "text",
  "body": "\"Alright, before we get into the actual investment, let me ask you guys a couple of questions.\n\nAs far as the design goes, is this exactly what you guys were envisioning? Is there anything you would want to change, add, or take away?\"\n\nAllow the customer to respond.\n\n\"As far as the products we've selected, how we're going to install everything, and the warranties we're providing, are you guys comfortable with everything we've put together?\"\n\nAllow the customer to respond.\n\n\"Based on everything we've discussed about Ryze, who we are and how we operate, do you feel comfortable with us being the company that handles your backyard?\"\n\nAllow the customer to respond.\n\n\"Outside of the investment, is there anything else that would prevent you guys from moving forward with us today?\"\n\nAddress outstanding concerns.\n\n\"So if we can make the investment work for you guys, are you comfortable moving forward with the project today?\"\n\nStop talking and allow the customer to answer.\n\n\"Awesome. Let's take a look at what your investment looks like.\"\n\nRYZE STANDARD: Never present a price to find out if the customer wants the project. Find out if the customer wants the project, then present the investment.",
  "order": 6
 },
 {
  "key": "sales10-objection-cheat-sheet",
  "slug": "objection-cheat-sheet",
  "title": "Closing Objection Cheat Sheet",
  "emoji": "🎯",
  "kind": "text",
  "body": "| Objection | Recommended response |\n| --- | --- |\n| That's too expensive. | Is the concern the total investment, monthly affordability, or the value you're receiving? |\n| We need to think about it. | What specifically do you guys feel you still need to think about? |\n| We're getting more estimates. | What are you hoping to find that we haven't already covered? |\n| Another company is cheaper. | Are we comparing the same products, installation methods, scope, and warranties? |\n| We can't afford that right now. | Would exploring financing or adjusting the scope help? |\n| We need to speak with our spouse. | Would it be helpful to include them in the conversation? |\n| Can you do better on price? | If we can make the investment work, is anything else preventing you from moving forward? |\n| We're not ready yet. | What's your ideal timeline, and what's preventing you from proceeding right now? |\n\nRYZE STANDARD: We are closers, not quote generators. Never confuse delivering an estimate with completing a sales appointment.",
  "order": 7
 },
 {
  "key": "sales10-discount-policy",
  "slug": "discount-policy",
  "title": "Discount Authorization Policy",
  "emoji": "🏷️",
  "kind": "text",
  "body": "| Position | Maximum total discount |\n| --- | --- |\n| Sales Representative | 10% |\n| MOD (Manager on Duty) | 15% |\n\n- A representative can authorize a total discount of up to **10%** on their own.\n- Any discount **above 10%** requires **MOD approval**.\n- The MOD maximum total discount is **15%**; above that needs David or a Super Admin. Anything above 15% needs David or a Super Admin.\n- Discounts are calculated from the original investment.\n- Discount authority is about the total discount on the project, not each item.\n\n| Original investment | Discount | Discount amount | Final investment |\n| --- | --- | --- | --- |\n| $30,000 | 5% | $1,500 | $28,500 |\n| $30,000 | 7% | $2,100 | $27,900 |\n| $30,000 | 10% | $3,000 | $27,000 |\n| $30,000 | 12% | $3,600 | $26,400 |\n| $30,000 | 15% | $4,500 | $25,500 |\n\nRYZE STANDARD: 10% representative authority. 15% maximum MOD authority. Every independently unclosed appointment requires a MOD call.",
  "order": 8
 },
 {
  "key": "sales10-discount-calculator",
  "slug": "discount-calculator",
  "title": "Discount Calculator",
  "emoji": "🧮",
  "kind": "discount_calculator",
  "body": "For training only. It shows the math and who has to approve a discount. It does not approve anything: a discount above 10% is only approved when the MOD approves it.",
  "order": 9
 },
 {
  "key": "sales10-mod-call",
  "slug": "mod-call",
  "title": "Mandatory MOD Call Procedure",
  "emoji": "📞",
  "kind": "text",
  "body": "1. Complete the initial closing attempt.\n2. Determine whether the customer independently agrees to purchase.\n3. If sold within representative authority, proceed to Contract Signing.\n4. If not sold, contact the MOD before leaving.\n5. Communicate accurate project information and objections.\n6. Receive appropriate management guidance or pricing authorization.\n7. Present the approved solution.\n8. Ask for the business again.\n9. Complete Contract Signing if sold.\n10. Document the outcome and follow-up if unsold.\n\n### What to have ready for the MOD\n\nPrepare the customer's name, project scope, original investment, current price, previously offered discounts, actual objection, desired investment, financing discussions, and purchasing intent.\n\n### Example MOD call\n\n\"Hey, I've got a customer here in Gilbert. We're doing 1,200 square feet of artificial turf, 800 square feet of pavers, and a solid roof pergola.\n\nOur original investment was $32,500. I've applied my authorized 7% discount, bringing the investment to $30,225.\n\nThey love the design, they're comfortable with our company and products, and their stated concern is the investment. They're looking to be around $28,000, and they've indicated that if we can make that work, they're comfortable moving forward today. What options do we have?\"\n\nRYZE STANDARD: Every appointment the representative cannot independently close requires a MOD call before leaving.",
  "order": 10
 },
 {
  "key": "sales10-post-close-questions",
  "slug": "post-close-questions",
  "title": "Post-Close Questions",
  "emoji": "💬",
  "kind": "text",
  "body": "Ask these on every sold appointment, after the contract is signed.\n\n| # | Required question |\n| --- | --- |\n| 1 | What was the biggest reason you guys decided to move forward with Ryze today? |\n| 2 | Was there anything we did today that really stood out or made us different? |\n| 3 | Was there anything that almost prevented you from moving forward today? |\n| 4 | Is there anything I could have done differently to make this experience even better? |\n| 5 | What's the one thing you're most excited about once your backyard is finished? |\n| 6 | Is there anything you're still unsure about or any questions I haven't answered? |\n\nThese questions should feel like a genuine conversation rather than a survey.\n\nCapture relevant customer feedback through available RyzeOS documentation functionality.",
  "order": 11
 },
 {
  "key": "sales10-handoff-checklist",
  "slug": "handoff-checklist",
  "title": "Sales-to-Operations Handoff Checklist",
  "emoji": "📋",
  "kind": "text",
  "body": "Submit this in RyzeOS for every sold project.\n\n- Signed customer agreement.\n- Final approved design.\n- Accurate measurements and quantities.\n- Product selections.\n- Property photographs.\n- Demolition requirements.\n- Property access conditions.\n- Drainage and elevation concerns.\n- Utility requirements.\n- Approved discounts and final pricing.\n- Payment or financing status.\n- Customer-specific commitments.\n- Pending selections or approvals.\n- Relevant customer communication notes.\n\nRYZE STANDARD: Getting the customer to say yes is only part of your responsibility. Make sure the customer understands what they purchased, feels confident in their decision, and is properly transitioned into the next stage of their experience with Ryze.",
  "order": 12
 }
];
