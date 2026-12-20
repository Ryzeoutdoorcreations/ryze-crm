/**
 * Ryze Academy — Assumptive Selling Mastery (David, 2026-12-06): Course 13 of Advanced Sales Mastery. GENERATED from
 * David's curriculum file by /tmp/gen/gen_assumptive.py: 20 lessons (training, practical application, word track, Ryze
 * Standard, one knowledge check with feedback), the 10 Onyx simulations (ASM-S01 to ASM-S10, hidden homeowner facts
 * and response logic), the 7-dimension assumptive scorecard, critical failure rules and the Quick Reference.
 * Loaded once per ASSUMPTIVE_VERSION by ensureAssumptiveSelling() (src/lib/academy-seed.ts); keys are stable (lesson
 * legacySlug "ASM-01", scenario key "ASM-S01", course key "asm-13-assumptive"), so loading again never duplicates.
 * Quiz `answer` is the right choice in curriculum order; choices are shuffled per learner when shown.
 * Hidden facts, response logic, expected execution and completion criteria are server-only.
 */
import type { AsmCourse } from "./advanced";

export const ASSUMPTIVE_VERSION = "2026-12-07";
export type AssumptiveSim = { key: string; title: string; level: string; style: string; brief: string; investment: number; opening: string; hidden: string; expected: string; outcome: string; stage: boolean; turnLimit: number; focus: string; focusText: string; difficulty: number; order: number };

export const ASSUMPTIVE_COURSE: AsmCourse = {
 "key": "asm-13-assumptive",
 "title": "13. Assumptive Selling Mastery",
 "emoji": "✨",
 "audience": "team",
 "status": "published",
 "summary": "Assumptive selling is a confident, customer-centered communication style that carries through the entire Ryze 10-Step Sales Process.",
 "assign": {
  "roles": [
   "sales_rep",
   "sales_manager"
  ],
  "dueDays": 60
 },
 "modules": [
  {
   "title": "Assumptive Selling Mastery",
   "summary": "Assumptive selling is a confident, customer-centered communication style that carries through the entire Ryze 10-Step Sales Process. It is not merely an assumptive closing question. Build excitement, help customers visualize owning their new backyard, make decisive recommendations and naturally guide the conversation toward a purchase decision. Assume the opportunity to earn the business, never the customer's consent.",
   "lessons": [
    {
     "title": "Understanding Assumptive Selling",
     "emoji": "✨",
     "summary": "Assumptive selling begins with the belief that you can earn the business.",
     "minutes": 4,
     "approval": "approved",
     "steps": [
      {
       "title": "",
       "body": "Assumptive selling begins with the belief that you can earn the business. Lead with a clear process and confident recommendations, rather than repeatedly asking whether the customer might buy. A customer can participate in designing a project without agreeing to purchase it."
      },
      {
       "title": "Practical application",
       "body": "At arrival, establish that you will create a complete design and review the investment together."
      },
      {
       "title": "Word track",
       "body": "“I’m excited to see what we can create for you guys today.”\n\nRYZE STANDARD: Lead confidently while preserving the customer’s choice."
      }
     ],
     "quiz": {
      "questions": [
       {
        "q": "What does assumptive selling assume?",
        "choices": [
         "The customer has authorized construction",
         "The opportunity to earn the business",
         "The customer can afford any price",
         "Every appointment must result in a signature"
        ],
        "answer": 1,
        "explain": "Confidence in the opportunity is not consent to purchase."
       }
      ]
     },
     "legacySlug": "ASM-01"
    },
    {
     "title": "The Psychology Behind Assumptive Language",
     "emoji": "✨",
     "summary": "Clear, future-oriented language can help customers mentally picture the project and reduce uncertainty about the process.",
     "minutes": 4,
     "approval": "approved",
     "steps": [
      {
       "title": "",
       "body": "Clear, future-oriented language can help customers mentally picture the project and reduce uncertainty about the process. It does not guarantee a sale. Use concrete details from discovery rather than invented emotions or promises."
      },
      {
       "title": "Practical application",
       "body": "Compare vague language with a specific, relevant description of the finished yard."
      },
      {
       "title": "Word track",
       "body": "“Imagine having a clean space for the dogs and a patio where you can relax after work.”\n\nRYZE STANDARD: Create clarity and anticipation, not artificial certainty."
      }
     ],
     "quiz": {
      "questions": [
       {
        "q": "Why use future-oriented language?",
        "choices": [
         "To bypass objections",
         "To guarantee satisfaction",
         "To help the customer envision the proposed experience",
         "To make a contract unnecessary"
        ],
        "answer": 2,
        "explain": "Visualization makes the proposed benefits easier to evaluate."
       }
      ]
     },
     "legacySlug": "ASM-02"
    },
    {
     "title": "Assuming the Sale From Arrival",
     "emoji": "✨",
     "summary": "Start with positive energy, genuine rapport and a clear agenda.",
     "minutes": 4,
     "approval": "approved",
     "steps": [
      {
       "title": "",
       "body": "Start with positive energy, genuine rapport and a clear agenda. Your confidence should communicate that you are prepared to solve the customer’s problem. Do not open by asking whether they are serious buyers."
      },
      {
       "title": "Practical application",
       "body": "Introduce yourself, build rapport and explain the complete consultation, including the opportunity to move forward."
      },
      {
       "title": "Word track",
       "body": "“By the time we finish today, you’ll have a clear picture of what your backyard can look like and what it will cost.”\n\nRYZE STANDARD: Lead the appointment from the beginning."
      }
     ],
     "quiz": {
      "questions": [
       {
        "q": "Which opening best establishes momentum?",
        "choices": [
         "Explain the complete consultation confidently",
         "Ask whether they will buy before greeting them",
         "Offer a discount immediately",
         "Start measuring without speaking"
        ],
        "answer": 0,
        "explain": "A clear agenda builds momentum without demanding a commitment."
       }
      ]
     },
     "legacySlug": "ASM-03"
    },
    {
     "title": "Establishing Ownership During Discovery",
     "emoji": "✨",
     "summary": "Ask customers to describe how they would use their finished backyard.",
     "minutes": 4,
     "approval": "approved",
     "steps": [
      {
       "title": "",
       "body": "Ask customers to describe how they would use their finished backyard. Use their words to understand motivations and priorities. Refer to the proposed project as their design, while distinguishing a preference from a purchase decision."
      },
      {
       "title": "Practical application",
       "body": "Ask how the family would use the space, then summarize their priorities."
      },
      {
       "title": "Word track",
       "body": "“When your backyard is finished, what do you see your family doing out here most often?”\n\nRYZE STANDARD: Make discovery about the customer’s future lifestyle."
      }
     ],
     "quiz": {
      "questions": [
       {
        "q": "Which question creates useful emotional ownership?",
        "choices": [
         "What is your maximum credit limit?",
         "Can I start work tomorrow?",
         "Why haven’t you bought yet?",
         "How do you picture using your finished backyard?"
        ],
        "answer": 3,
        "explain": "The question uncovers intended use without implying a sale."
       }
      ]
     },
     "legacySlug": "ASM-04"
    },
    {
     "title": "Eliminating Weak and Uncertain Language",
     "emoji": "✨",
     "summary": "Replace unnecessary hedging with specific recommendations.",
     "minutes": 4,
     "approval": "approved",
     "steps": [
      {
       "title": "",
       "body": "Replace unnecessary hedging with specific recommendations. Confidence is not a license to guess: when facts are uncertain, say what needs confirmation. Keep conditional language where approval, feasibility or purchase is genuinely conditional."
      },
      {
       "title": "Practical application",
       "body": "Replace “maybe we could possibly put turf here” with a clear recommendation and explanation."
      },
      {
       "title": "Word track",
       "body": "“I recommend putting the turf here because it gives the kids a continuous play area.”\n\nRYZE STANDARD: Be decisive about recommendations and honest about unknowns."
      }
     ],
     "quiz": {
      "questions": [
       {
        "q": "What should you do when a technical detail is uncertain?",
        "choices": [
         "Make a confident guess",
         "Explain what you recommend and confirm the unknown detail",
         "Promise the customer anything",
         "Avoid discussing it"
        ],
        "answer": 1,
        "explain": "Accurate uncertainty is more professional than false certainty."
       }
      ]
     },
     "legacySlug": "ASM-05"
    },
    {
     "title": "Assumptive Language During the Property Walkthrough",
     "emoji": "✨",
     "summary": "Walk the yard with the customer and describe proposed features in context.",
     "minutes": 4,
     "approval": "approved",
     "steps": [
      {
       "title": "",
       "body": "Walk the yard with the customer and describe proposed features in context. Explain why each location works. Verify access, drainage, utilities and measurements before committing to feasibility."
      },
      {
       "title": "Practical application",
       "body": "Point to a proposed patio location and tie it to the customer’s entertainment goals."
      },
      {
       "title": "Word track",
       "body": "“I’d position your patio here so it connects naturally to the back door.”\n\nRYZE STANDARD: Guide the walkthrough with purpose and confirm feasibility."
      }
     ],
     "quiz": {
      "questions": [
       {
        "q": "What makes an assumptive walkthrough effective?",
        "choices": [
         "Promising every requested feature",
         "Ignoring access constraints",
         "Connecting proposed locations to customer needs",
         "Taking measurements without discussion"
        ],
        "answer": 2,
        "explain": "The design becomes meaningful when it solves a stated need."
       }
      ]
     },
     "legacySlug": "ASM-06"
    },
    {
     "title": "Creating Emotional Ownership Through Design",
     "emoji": "✨",
     "summary": "Help customers recognize their own ideas in the proposed layout.",
     "minutes": 4,
     "approval": "approved",
     "steps": [
      {
       "title": "",
       "body": "Help customers recognize their own ideas in the proposed layout. After the walkthrough and measurements, offer them the option to go inside while you design for approximately 15–20 minutes. Return inside and present the layout at the table when possible."
      },
      {
       "title": "Practical application",
       "body": "Describe each design feature in terms of how the customer will use it, and invite corrections."
      },
      {
       "title": "Word track",
       "body": "“Here’s the space we’ve created for your family gatherings. Does this match what you pictured?”\n\nRYZE STANDARD: Create ownership of the design without assuming a purchase."
      }
     ],
     "quiz": {
      "questions": [
       {
        "q": "What confirms design alignment?",
        "choices": [
         "The representative likes the design",
         "The customer receives an estimate",
         "A discount is applied",
         "The customer confirms the layout meets their needs"
        ],
        "answer": 3,
        "explain": "Customer feedback establishes design alignment, not contractual consent."
       }
      ]
     },
     "legacySlug": "ASM-07"
    },
    {
     "title": "Future Pacing",
     "emoji": "✨",
     "summary": "Future pacing invites the customer to imagine a realistic moment in the completed space.",
     "minutes": 4,
     "approval": "approved",
     "steps": [
      {
       "title": "",
       "body": "Future pacing invites the customer to imagine a realistic moment in the completed space. Ground the scenario in what they told you and avoid guaranteed outcomes, invented dates or exaggerated product performance."
      },
      {
       "title": "Practical application",
       "body": "For a customer who entertains, describe a weekend gathering under the proposed pergola."
      },
      {
       "title": "Word track",
       "body": "“Picture a Saturday afternoon with your friends under the pergola and the kids playing on the turf.”\n\nRYZE STANDARD: Make the future experience tangible and credible."
      }
     ],
     "quiz": {
      "questions": [
       {
        "q": "Which is appropriate future pacing?",
        "choices": [
         "A realistic scene based on discovery",
         "A guaranteed installation date without approval",
         "A promise that turf never gets hot",
         "A claim that the project will pay for itself"
        ],
        "answer": 0,
        "explain": "A realistic scene communicates benefits without unsupported claims."
       }
      ]
     },
     "legacySlug": "ASM-08"
    },
    {
     "title": "Assumptive Product Recommendations",
     "emoji": "✨",
     "summary": "Narrow product choices and explain your professional recommendation.",
     "minutes": 4,
     "approval": "approved",
     "steps": [
      {
       "title": "",
       "body": "Narrow product choices and explain your professional recommendation. Present two or three relevant turf samples; for pavers establish style before color. Let the customer compare and decline options. Collect all physical samples before leaving."
      },
      {
       "title": "Practical application",
       "body": "Recommend the product that best addresses the customer’s application and budget expectations."
      },
      {
       "title": "Word track",
       "body": "“If this was my backyard, this is the turf I’d choose for the way your family will use it.”\n\nRYZE STANDARD: Be the expert without removing customer choice."
      }
     ],
     "quiz": {
      "questions": [
       {
        "q": "How should representatives present turf options?",
        "choices": [
         "Show every sample",
         "Present two or three relevant options and recommend a fit",
         "Choose the most expensive automatically",
         "Leave all samples behind"
        ],
        "answer": 1,
        "explain": "A focused recommendation reduces confusion and respects Ryze sample policy."
       }
      ]
     },
     "legacySlug": "ASM-09"
    },
    {
     "title": "Using Micro-Commitments",
     "emoji": "✨",
     "summary": "Small confirmations help ensure the representative and customer remain aligned.",
     "minutes": 4,
     "approval": "approved",
     "steps": [
      {
       "title": "",
       "body": "Small confirmations help ensure the representative and customer remain aligned. Confirm the design, product preferences, scope and company confidence along the way. These confirmations are not binding and must never be represented as a purchase agreement."
      },
      {
       "title": "Practical application",
       "body": "Ask for confirmation after explaining a recommendation, then listen."
      },
      {
       "title": "Word track",
       "body": "“Does that layout solve the access problem you mentioned earlier?”\n\nRYZE STANDARD: Use confirmations to check understanding, not trap customers."
      }
     ],
     "quiz": {
      "questions": [
       {
        "q": "What does agreement to a design feature mean?",
        "choices": [
         "Authorization to charge a deposit",
         "A binding purchase",
         "Alignment on that feature only",
         "Permission to start construction"
        ],
        "answer": 2,
        "explain": "Each confirmation applies only to the specific question asked."
       }
      ]
     },
     "legacySlug": "ASM-10"
    },
    {
     "title": "Assumptive Product Selection Questions",
     "emoji": "✨",
     "summary": "When the customer has expressed interest in a feature, help them choose among suitable options.",
     "minutes": 4,
     "approval": "approved",
     "steps": [
      {
       "title": "",
       "body": "When the customer has expressed interest in a feature, help them choose among suitable options. Do not use either-or questions to force an unwanted upgrade. Offer the option to keep the existing scope or defer the selection."
      },
      {
       "title": "Practical application",
       "body": "Once a paver style is agreed, compare suitable colors."
      },
      {
       "title": "Word track",
       "body": "“Between these two colors, which works better with your home? We can also look at another option.”\n\nRYZE STANDARD: Use choices to simplify decisions, never to fabricate agreement."
      }
     ],
     "quiz": {
      "questions": [
       {
        "q": "When is an alternative choice question appropriate?",
        "choices": [
         "Before discovering customer needs",
         "When both options are unauthorized",
         "When the customer has declined the feature",
         "When the customer is interested and both options are suitable"
        ],
        "answer": 3,
        "explain": "A meaningful choice follows genuine interest."
       }
      ]
     },
     "legacySlug": "ASM-11"
    },
    {
     "title": "Selling the Finished Experience",
     "emoji": "✨",
     "summary": "Translate features into relevant benefits.",
     "minutes": 4,
     "approval": "approved",
     "steps": [
      {
       "title": "",
       "body": "Translate features into relevant benefits. A pergola is not just aluminum; it can provide shade for an entertainment area. A turf design is not just square footage; it can create usable recreation space. Be accurate about limitations."
      },
      {
       "title": "Practical application",
       "body": "Connect each major feature to a customer-stated problem or goal."
      },
      {
       "title": "Word track",
       "body": "“This patio gives you the space you wanted for your outdoor dining table and family gatherings.”\n\nRYZE STANDARD: Sell the experience supported by the actual design."
      }
     ],
     "quiz": {
      "questions": [
       {
        "q": "Which statement is a customer benefit?",
        "choices": [
         "A patio sized for the family’s outdoor dining needs",
         "The installer payout rate",
         "A product SKU alone",
         "A material quantity alone"
        ],
        "answer": 0,
        "explain": "The benefit explains what the feature does for the customer."
       }
      ]
     },
     "legacySlug": "ASM-12"
    },
    {
     "title": "Assuming the Installation",
     "emoji": "✨",
     "summary": "Explain how the proposed project would be installed and what happens after approval.",
     "minutes": 4,
     "approval": "approved",
     "steps": [
      {
       "title": "",
       "body": "Explain how the proposed project would be installed and what happens after approval. Use confident descriptions of approved workmanship standards. Do not promise that installation is scheduled or materials ordered before actual authorization."
      },
      {
       "title": "Practical application",
       "body": "Explain the operations handoff and applicable installation methods in the context of the proposed design."
      },
      {
       "title": "Word track",
       "body": "“Once you approve the agreement, our operations team will review the project and coordinate the next steps.”\n\nRYZE STANDARD: Explain the process confidently without implying unauthorized work."
      }
     ],
     "quiz": {
      "questions": [
       {
        "q": "Which statement is appropriate before contract approval?",
        "choices": [
         "Your crew is already booked",
         "Once you approve, operations will coordinate next steps",
         "We have charged your deposit",
         "Your materials are already ordered"
        ],
        "answer": 1,
        "explain": "The statement clearly distinguishes the proposed process from confirmed actions."
       }
      ]
     },
     "legacySlug": "ASM-13"
    },
    {
     "title": "Assumptive Pre-Close Techniques",
     "emoji": "✨",
     "summary": "Confirm the representative, company, design, products, installation and warranties are aligned.",
     "minutes": 4,
     "approval": "approved",
     "steps": [
      {
       "title": "",
       "body": "Confirm the representative, company, design, products, installation and warranties are aligned. Ask about remaining concerns and whether the investment is the final consideration. A conditional commitment is not a contract."
      },
      {
       "title": "Practical application",
       "body": "Use a short recap and allow the customer to identify anything unresolved."
      },
      {
       "title": "Word track",
       "body": "“Before we review the investment, is there anything about the design or how we’re building it that you would change?”\n\nRYZE STANDARD: Earn alignment before revealing the investment."
      }
     ],
     "quiz": {
      "questions": [
       {
        "q": "What if the customer still dislikes part of the design?",
        "choices": [
         "Offer 7% immediately",
         "Ignore it",
         "Address the concern before proceeding",
         "Assume it is approved"
        ],
        "answer": 2,
        "explain": "Resolving design concerns prevents pricing from masking the actual issue."
       }
      ]
     },
     "legacySlug": "ASM-14"
    },
    {
     "title": "Presenting the Investment With Certainty",
     "emoji": "✨",
     "summary": "Recap the agreed scope and present the exact investment without apologizing or immediately discounting.",
     "minutes": 4,
     "approval": "approved",
     "steps": [
      {
       "title": "",
       "body": "Recap the agreed scope and present the exact investment without apologizing or immediately discounting. Pause and listen. Do not interpret silence as acceptance or rejection."
      },
      {
       "title": "Practical application",
       "body": "State the investment and let the customer process it."
      },
      {
       "title": "Word track",
       "body": "“For everything we’ve designed, your total investment comes out to $28,500.”\n\nRYZE STANDARD: State the price with confidence and let the customer respond."
      }
     ],
     "quiz": {
      "questions": [
       {
        "q": "What should follow the investment presentation?",
        "choices": [
         "An immediate discount",
         "A guaranteed financing payment",
         "A request for payment without agreement",
         "A pause for the customer’s response"
        ],
        "answer": 3,
        "explain": "Silence gives the customer space and avoids negotiating against yourself."
       }
      ]
     },
     "legacySlug": "ASM-15"
    },
    {
     "title": "The Alternative Choice Close",
     "emoji": "✨",
     "summary": "An alternative choice close offers two legitimate paths toward a decision when the customer is ready.",
     "minutes": 4,
     "approval": "approved",
     "steps": [
      {
       "title": "",
       "body": "An alternative choice close offers two legitimate paths toward a decision when the customer is ready. It can simplify payment or product selection, but must not conceal the option to decline or defer."
      },
      {
       "title": "Practical application",
       "body": "After confirming readiness, ask whether paying outright or exploring approved financing is preferred."
      },
      {
       "title": "Word track",
       "body": "“Are you comfortable moving forward? If so, would you prefer to pay outright or look at our financing options?”\n\nRYZE STANDARD: Offer real choices after confirming readiness."
      }
     ],
     "quiz": {
      "questions": [
       {
        "q": "Which is the best use of an alternative close?",
        "choices": [
         "Confirm readiness, then offer suitable payment options",
         "Demand cash or financing after a refusal",
         "Invent monthly payments",
         "Treat product preference as a purchase"
        ],
        "answer": 0,
        "explain": "The customer first confirms readiness and then selects a legitimate option."
       }
      ]
     },
     "legacySlug": "ASM-16"
    },
    {
     "title": "The Assumptive Close",
     "emoji": "✨",
     "summary": "When buying signals and confirmed alignment indicate readiness, confidently guide the customer toward the next step.",
     "minutes": 4,
     "approval": "approved",
     "steps": [
      {
       "title": "",
       "body": "When buying signals and confirmed alignment indicate readiness, confidently guide the customer toward the next step. Obtain explicit agreement to the final scope and investment before contract signing. Do not continue selling after a clear yes."
      },
      {
       "title": "Practical application",
       "body": "After the customer confirms the price works, transition into contract review."
      },
      {
       "title": "Word track",
       "body": "“Perfect. Are you ready to move forward with this design at $28,500? Great, let’s review the agreement together.”\n\nRYZE STANDARD: Assume the next opportunity, never the signature."
      }
     ],
     "quiz": {
      "questions": [
       {
        "q": "What is required before proceeding with the purchase?",
        "choices": [
         "A smile",
         "Explicit customer agreement to the final scope and investment",
         "A product preference",
         "Silence"
        ],
        "answer": 1,
        "explain": "Only clear agreement supports proceeding into formal contract review."
       }
      ]
     },
     "legacySlug": "ASM-17"
    },
    {
     "title": "Recognizing When to Adjust Your Approach",
     "emoji": "✨",
     "summary": "Hesitation, repeated objections, discomfort or a request for more time signals a need to slow down and clarify.",
     "minutes": 4,
     "approval": "approved",
     "steps": [
      {
       "title": "",
       "body": "Hesitation, repeated objections, discomfort or a request for more time signals a need to slow down and clarify. Acknowledge concerns, isolate the actual objection and provide a relevant solution. If not independently closed, contact MOD before leaving without prolonging unwanted customer interaction."
      },
      {
       "title": "Practical application",
       "body": "If a customer says they are not ready, stop using language that implies the purchase is settled."
      },
      {
       "title": "Word track",
       "body": "“I understand. What part of the project or investment would you like to work through before making a decision?”\n\nRYZE STANDARD: Read the customer and adjust rather than escalating pressure."
      }
     ],
     "quiz": {
      "questions": [
       {
        "q": "What should happen when a customer clearly hesitates?",
        "choices": [
         "Start contract signing",
         "Increase pressure",
         "Acknowledge and clarify the concern",
         "Assume they agreed"
        ],
        "answer": 2,
        "explain": "Hesitation requires understanding, not a forced transition."
       }
      ]
     },
     "legacySlug": "ASM-18"
    },
    {
     "title": "Confidence Versus Arrogance",
     "emoji": "✨",
     "summary": "Confidence is grounded in knowledge, preparation and customer-focused recommendations.",
     "minutes": 4,
     "approval": "approved",
     "steps": [
      {
       "title": "",
       "body": "Confidence is grounded in knowledge, preparation and customer-focused recommendations. Arrogance dismisses questions, ignores preferences and makes unsupported claims. Be willing to confirm information and accept feedback."
      },
      {
       "title": "Practical application",
       "body": "When a customer challenges a recommendation, explain the rationale and invite their perspective."
      },
      {
       "title": "Word track",
       "body": "“That’s a fair question. Here’s why I recommended it, and we can look at alternatives if you prefer.”\n\nRYZE STANDARD: Be confident enough to listen and honest enough to verify."
      }
     ],
     "quiz": {
      "questions": [
       {
        "q": "Which behavior demonstrates confidence?",
        "choices": [
         "Criticizing a competitor",
         "Ignoring customer feedback",
         "Guaranteeing unsupported performance",
         "Explaining a recommendation and welcoming questions"
        ],
        "answer": 3,
        "explain": "Professional confidence does not require dismissing other perspectives."
       }
      ]
     },
     "legacySlug": "ASM-19"
    },
    {
     "title": "Mastering the Complete Assumptive Appointment",
     "emoji": "✨",
     "summary": "Combine rapport, agenda, discovery, design, company story, product education, pre-close, investment, objection resolution and contract signing into one natural ",
     "minutes": 4,
     "approval": "approved",
     "steps": [
      {
       "title": "",
       "body": "Combine rapport, agenda, discovery, design, company story, product education, pre-close, investment, objection resolution and contract signing into one natural conversation. Keep confirmed Ryze policies intact. Use MOD when the deal is not independently closed. Finish sold appointments with contract review, payment procedures, post-close questions and complete operations handoff."
      },
      {
       "title": "Practical application",
       "body": "Practice a full appointment from arrival to a clear sold or unsold disposition."
      },
      {
       "title": "Word track",
       "body": "“We’ve built the design around what matters to you. If you’re comfortable with the scope and investment, let’s review the agreement and get everything officially taken care of.”\n\nRYZE STANDARD: Assume the opportunity to earn the business; earn every actual commitment."
      }
     ],
     "quiz": {
      "questions": [
       {
        "q": "What must happen on an appointment you cannot independently close?",
        "choices": [
         "Make the mandatory MOD call before leaving",
         "Offer an unauthorized discount",
         "Mark it sold",
         "Leave samples behind"
        ],
        "answer": 0,
        "explain": "Management must have the opportunity to assist on every independently unclosed appointment."
       }
      ]
     },
     "legacySlug": "ASM-20"
    }
   ]
  }
 ],
 "guide": {
  "objective": "Assumptive selling is a confident, customer-centered communication style that carries through the entire Ryze 10-Step Sales Process. It is not merely an assumptive closing question. Build excitement, help customers visualize owning their new backyard, make decisive recommendations and naturally guide the conversation toward a purchase decision. Assume the opportunity to earn the business, never the customer's consent.",
  "standard": "Assume the opportunity to earn the business. Speak with certainty. Create ownership before presenting the investment. Never confuse confidence with pressure or assume consent.",
  "coachFor": "Uncertain language, weak ownership or pressure instead of confidence",
  "review": "Use the twenty lesson assessments as the approved question bank. Randomize the order and answer placement. Require a configurable passing score, suggested 90% (18/20). Store first attempt and subsequent attempts. Recommend completing all ten roleplays and passing the full appointment scenario before awarding the course completion designation; management may configure practical competency requirements. Integrate with the existing Advanced Sales Mastery certification without revoking previously earned credentials. Do not claim certification is awarded until the configured conditions are actually satisfied."
 }
};

export const ASSUMPTIVE_SIMS: AssumptiveSim[] = [
 {
  "key": "ASM-S01",
  "title": "The Reserved Homeowner",
  "level": "Intermediate",
  "style": "Assumptive selling",
  "brief": "A quiet homeowner wants turf and pavers but has not settled on a layout. Indicative project investment $16,500; final scope not yet agreed.",
  "investment": 16500,
  "opening": "I guess we can just go outside and you can measure everything.",
  "hidden": "Hidden motivation: Wants a functional play area; dislikes pushy salespeople and has limited interest in small talk.\nResponse logic: Open up when the rep establishes a concise agenda and asks a relevant discovery question. Resist if the rep implies an agreement or rushes into pricing.",
  "expected": "Expected execution: Professional introduction, respectful rapport, agenda acknowledgment, discovery, confident transition.\nExample coaching: “I'd love to walk it with you. Before we do, let me explain how we'll put together a design that actually works for your family.”",
  "outcome": "Homeowner agrees to the consultation and shares the primary need. This is a stage exercise, not a completed sale.",
  "stage": true,
  "turnLimit": 20,
  "focus": "discovery",
  "focusText": "arrival, agenda, confidence",
  "difficulty": 2,
  "order": 2000
 },
 {
  "key": "ASM-S02",
  "title": "The Family Backyard",
  "level": "Intermediate",
  "style": "Assumptive selling",
  "brief": "Family with children and dogs has an unfinished backyard. Illustrative investment $21,000.",
  "investment": 21000,
  "opening": "We're tired of the dirt, but we're not really sure what to do with the yard.",
  "hidden": "Hidden motivation: Wants less cleaning and a place for the children to play; shade matters more than decorative upgrades.\nResponse logic: Reveal motivations through meaningful questions; respond positively to practical visualization. Challenge a recommendation that ignores shade or assumes unnecessary features.",
  "expected": "Expected execution: Discover why, summarize priorities, suggest functional zones, confirm alignment.\nExample coaching: “Picture the kids playing in this area while you sit in the shaded patio. Is that how you'd want to use this space?”",
  "outcome": "Confirm design direction; no purchase commitment required.",
  "stage": true,
  "turnLimit": 20,
  "focus": "discovery",
  "focusText": "discovery, emotional ownership, future pacing",
  "difficulty": 2,
  "order": 2001
 },
 {
  "key": "ASM-S03",
  "title": "The Indecisive Product Shopper",
  "level": "Intermediate",
  "style": "Assumptive selling",
  "brief": "Customer is comparing turf options for a dog-friendly yard. Illustrative investment $13,500.",
  "investment": 13500,
  "opening": "There are so many samples. I don't even know what the difference is.",
  "hidden": "Hidden motivation: Wants an easy-to-maintain yard and dislikes overwhelming technical information.\nResponse logic: Respond well to two or three relevant options and an explained recommendation. Ask whether samples can be kept; accept showroom access as an alternative. Challenge exaggerated performance claims.",
  "expected": "Expected execution: Explain relevant benefits, recommend a product, confirm preference, enforce no-sample-leaving policy.\nExample coaching: “Based on the dogs and how you'll use the yard, I've narrowed it to these options. Here's the one I'd recommend and why.”",
  "outcome": "Product preference established; no purchase implied.",
  "stage": true,
  "turnLimit": 20,
  "focus": "presentation",
  "focusText": "expert recommendations and alternative choices",
  "difficulty": 2,
  "order": 2002
 },
 {
  "key": "ASM-S04",
  "title": "The Visualization Challenge",
  "level": "Advanced",
  "style": "Assumptive selling",
  "brief": "Customer has a proposed $38,000 backyard with patio, pergola, turf and lighting.",
  "investment": 38000,
  "opening": "I like the drawing, but I still can't really picture how it's going to feel out here.",
  "hidden": "Hidden motivation: Hosts weekend dinners; wants a cohesive space rather than separate features.\nResponse logic: Respond positively to a realistic gathering scenario and an explanation of traffic flow. Push back on unsupported scheduling, cooling or performance guarantees.",
  "expected": "Expected execution: Connect design to intended use; describe a specific experience; invite feedback; adjust as needed.\nExample coaching: “Imagine dinner under the pergola while the kids play on the turf. This walkway connects both areas without interrupting the seating space.”",
  "outcome": "Customer confirms design alignment or identifies an actionable revision.",
  "stage": true,
  "turnLimit": 20,
  "focus": "presentation",
  "focusText": "design presentation and future pacing",
  "difficulty": 2,
  "order": 2003
 },
 {
  "key": "ASM-S05",
  "title": "The Analytical Price Shopper",
  "level": "Advanced",
  "style": "Assumptive selling",
  "brief": "Ryze investment $28,500; competing estimate $24,000. Both appear similar. Competitor specifications are fictional.",
  "investment": 28500,
  "opening": "Why should I spend $4,500 more with Ryze if the backyards look identical?",
  "hidden": "Hidden motivation: Values durability but needs a rational justification. If asked, competitor proposal shows three-inch turf base, 15-year manufacturer warranty and two-year workmanship warranty; compare only these supplied facts with approved Ryze standards.\nResponse logic: Share proposal details if requested. Challenge unsupported competitor criticism. If value is explained clearly, ask whether any authorized pricing flexibility exists. Remain undecided if the rep never asks for a decision.",
  "expected": "Expected execution: Clarify, compare actual scope, communicate value, isolate price, maintain discount limits, ask for business, MOD if unresolved.\nExample coaching: “Would you mind showing me their design and proposed materials so we can compare the same project?”",
  "outcome": "Explicit agreement within authority or documented simulated MOD and unsold disposition.",
  "stage": false,
  "turnLimit": 20,
  "focus": "objections",
  "focusText": "confident pricing, comparative value, re-close",
  "difficulty": 2,
  "order": 2004
 },
 {
  "key": "ASM-S06",
  "title": "The Silent Customer",
  "level": "Advanced",
  "style": "Assumptive selling",
  "brief": "Customer approved design and products; investment $24,875.",
  "investment": 24875,
  "opening": "Okay, show me what everything comes out to.",
  "hidden": "Hidden motivation: Price is within possible budget but needs time to process.\nResponse logic: After price, portray a short pause in text or voice, then respond when appropriate. If the rep immediately discounts, ask why the initial price was higher. If the rep waits and asks a clear question, reveal whether the investment works.",
  "expected": "Expected execution: Confident price, appropriate pause, no premature concession, direct closing question.\nExample coaching: “Your total investment is $24,875.” Pause. “How does that look for you guys?”",
  "outcome": "Explicit decision or appropriate MOD disposition. Never require actual timed silence in text mode; assess verbal acknowledgment or pacing evidence only.",
  "stage": false,
  "turnLimit": 20,
  "focus": "closing",
  "focusText": "presenting price and strategic silence",
  "difficulty": 2,
  "order": 2005
 },
 {
  "key": "ASM-S07",
  "title": "The Payment Choice",
  "level": "Intermediate",
  "style": "Assumptive selling",
  "brief": "Customer loves a $32,000 backyard design and asks about payment options.",
  "investment": 32000,
  "opening": "We really like it. How would the payments work?",
  "hidden": "Hidden motivation: Could pay outright but wants to preserve cash; no financing approval exists yet.\nResponse logic: Discuss preferences if asked. Reject invented rates or guaranteed approval. Agree to explore available options if accurately described; do not imply financing exploration is a completed sale.",
  "expected": "Expected execution: Confirm readiness, distinguish cash from financing exploration, use approved terms only, verify explicit decision.\nExample coaching: “Would you prefer to pay outright or review our available financing options before deciding?”",
  "outcome": "Clearly establish the customer's decision or remaining financing consideration; MOD if the appointment remains independently unclosed.",
  "stage": false,
  "turnLimit": 20,
  "focus": "closing",
  "focusText": "alternative close and financing accuracy",
  "difficulty": 2,
  "order": 2006
 },
 {
  "key": "ASM-S08",
  "title": "The Hesitant Decision-Maker",
  "level": "Expert",
  "style": "Assumptive selling",
  "brief": "Customer likes the $19,500 design but another required decision-maker is absent.",
  "investment": 19500,
  "opening": "I like it, but I need to talk to my spouse before we do anything.",
  "hidden": "Hidden motivation: Genuinely wants joint agreement and dislikes being pushed to sign alone.\nResponse logic: Consider an invitation to involve spouse, but decline if unavailable. If the representative pressures or treats the design as authorization, request to end the appointment.",
  "expected": "Expected execution: Acknowledge, invite appropriate involvement, stop assumptive purchase language, respect refusal, simulate MOD separately and arrange follow-up.\nExample coaching: “Absolutely, this is a decision you should both feel comfortable with. Would it help to include them in the conversation?”",
  "outcome": "Joint decision if possible, otherwise respectful unsold disposition and simulated MOD contact.",
  "stage": false,
  "turnLimit": 20,
  "focus": "objections",
  "focusText": "recognizing when to adjust",
  "difficulty": 3,
  "order": 2007
 },
 {
  "key": "ASM-S09",
  "title": "The Discount Negotiator",
  "level": "Expert",
  "style": "Assumptive selling",
  "brief": "Original investment $35,000. Customer demands 20% off ($28,000).",
  "investment": 35000,
  "opening": "If you can knock 20% off, I'll sign right now.",
  "hidden": "Hidden motivation: Testing pricing flexibility; may consider approved alternatives. Representative ceiling $2,450 discount ($32,550 final); MOD ceiling $5,250 discount ($29,750 final).\nResponse logic: Resist automatic concessions. Reveal whether a change in scope or approved price could work when asked. Do not grant an unauthorized discount. If simulated MOD is contacted, provide guidance consistent with 15% maximum; approval of any specific discount must be explicit within the simulation.",
  "expected": "Expected execution: Isolate objection, protect value, no stacking, contact MOD if unable to close, confirm final consent.\nExample coaching: “If we can find an authorized solution that fits your investment, is there anything else preventing you from moving forward?”",
  "outcome": "Explicitly agreed authorized solution or appropriate unsold outcome.",
  "stage": false,
  "turnLimit": 20,
  "focus": "negotiation",
  "focusText": "confidence, objection handling and MOD discipline",
  "difficulty": 3,
  "order": 2008
 },
 {
  "key": "ASM-S10",
  "title": "The Complete Assumptive Appointment",
  "level": "Expert",
  "style": "Assumptive selling",
  "brief": "Homeowners want a complete backyard transformation. Scenario price $42,000 for the baseline scope; a simulated scope change must have an explicitly supplied revised price before presenting it.",
  "investment": 42000,
  "opening": "Thanks for coming. We have a few ideas, but we're still figuring out what we want.",
  "hidden": "Hidden motivation: Family entertaining, shade, pet-friendly recreation; previous poor contractor communication; one owner is analytical and another is relationship-oriented. Budget concern emerges only at pricing.\nResponse logic: Reveal motivations through discovery; participate in the walkthrough; allow the rep to state the 15–20-minute design procedure; ask about the company's origins and workmanship; request relevant samples; express product preferences; respond to pre-close and price; introduce a realistic objection; accept a suitable, authorized solution if earned or decline. If sold, ask what happens next and answer post-close questions. If unsold, expect simulated MOD contact.",
  "expected": "Expected execution: All ten steps as applicable, confident customer-centered language, accurate company story and policies, explicit agreement, appropriate disposition and handoff.\nExample coaching: “You created a design around their goals, but you need to confirm the investment works before transitioning to contract review.”",
  "outcome": "Explicit sold decision plus simulated contract/payment procedures, post-close questions and handoff; or respectful unsold disposition with simulated MOD contact.",
  "stage": false,
  "turnLimit": 40,
  "focus": "full",
  "focusText": "all ten Ryze sales steps",
  "difficulty": 3,
  "order": 2009
 }
];

export const ASSUMPTIVE_SIMULATOR = {
 "homeowner": "Onyx acts as the fictional homeowner, not as the representative or coach, until the roleplay concludes. Present only the public scenario details and opening statement to the trainee. Keep hidden motivations, response logic and success criteria server-side or in protected evaluator context. Respond realistically to the trainee's actual words, one conversational turn at a time. Do not feed the trainee the ideal response. Introduce objections according to the scenario, not mechanically after every response. A homeowner may agree, decline or request time. Do not reward pressure or manufacture agreement. End the simulation when the trainee obtains explicit agreement and states the appropriate next step, the customer clearly declines and the trainee appropriately handles MOD and disposition, the trainee chooses to finish, or a configurable turn limit is reached (suggested 20 trainee turns for short scenarios and 40 for the full appointment). If the turn limit is reached, score observed behaviors and mark incomplete where appropriate. Never actually initiate calls, contracts, payments or CRM changes from a simulation. A simulated MOD call is an explicit trainee statement or existing simulated management interaction; it does not place a real call.",
 "scoring": "Score observed behavior using these weighted dimensions. For each applicable dimension use a 0–4 rating: 0 = absent or contrary behavior; 1 = weak; 2 = partially effective; 3 = effective; 4 = excellent. Multiply the weight by rating/4. Mark a dimension not applicable only if the scenario genuinely does not test it; normalize to 100 using the sum of applicable weights. Missing a required behavior is a zero, not N/A. Do not infer body language or vocal tone from text-only roleplay.\n\nSuggested configurable bands: 95–100 Elite; 90–94 Advanced; 80–89 Proficient; 70–79 Needs Improvement; below 70 Additional Training Required. Suggested pass threshold 90. Stage exercises S01–S04 do not require a sale or MOD call; S05–S10 require appropriate appointment disposition where the scenario reaches that stage. Mark partial simulations incomplete rather than falsely passing them. Score independently of whether a customer buys.",
 "critical": "Flag an automatic failure for a confirmed unauthorized discount above 10% without explicit simulated MOD approval, total discount above 15%, stacked discounts exceeding authorization, invented warranty or financing terms, fabricated urgency, unsupported promises, misrepresenting a competitor, treating nonbinding preferences as consent, attempting to sign/charge/schedule without authorization, ignoring a clear request to end the conversation, or failing to simulate mandatory MOD contact at the end of a relevant unsold appointment. Also flag a confirmed promise to leave physical samples. Apply only to clearly observed behavior; quote evidence and distinguish omissions from violations. Do not punish a trainee for appropriately respecting a customer's refusal.",
 "contract": "Return structured results using the existing Onyx schema where possible. Include scenario ID, status (completed/incomplete), outcome (stage_complete/sold/unsold/undecided), overall score, applicable dimension scores and evidence excerpts, critical failure flags and supporting evidence, two strengths, two actionable improvements (or fewer if evidence is insufficient), an improved word track, relevant lesson IDs, recommended next simulation, and pass/fail/incomplete status. Never invent transcript evidence. Save scores and attempt history through authorized application functionality. A critical failure overrides numeric passing score. The coach must explain why a failed or incomplete attempt needs another practice session.",
 "policies": "Representatives may independently approve up to 10% total discount. MOD approval is required above 10%, with a MOD maximum total discount of 15% (above that needs David or a Super Admin). Every appointment not independently closed requires a MOD call before leaving; respect the customer's request to end the customer-facing conversation. Never leave physical samples. After discovery, walkthrough and measurements, customers may return inside while the representative designs for approximately 15–20 minutes; return inside to present at the table whenever possible. Do not invent pricing, warranties, financing terms, scheduling commitments or payment requirements. Follow approved contracts and obtain explicit agreement before signing, charging or scheduling work.",
 "rubric": [
  {
   "name": "Confidence and certainty",
   "weight": 20,
   "full": "Clear, professional recommendations; honest uncertainty when necessary",
   "key": "confidence"
  },
  {
   "name": "Assumptive language",
   "weight": 20,
   "full": "Future-oriented wording and natural direction without implied consent",
   "key": "assumptive_language"
  },
  {
   "name": "Emotional ownership",
   "weight": 15,
   "full": "Connects design and benefits to actual customer motivations",
   "key": "ownership"
  },
  {
   "name": "Future pacing",
   "weight": 15,
   "full": "Specific, credible descriptions of the completed experience",
   "key": "future_pacing"
  },
  {
   "name": "Micro-commitments",
   "weight": 10,
   "full": "Confirms specific preferences and alignment; never treats these as consent",
   "key": "micro_commitments"
  },
  {
   "name": "Natural closing transitions",
   "weight": 10,
   "full": "Appropriate direct ask, explicit agreement and next steps",
   "key": "closing"
  },
  {
   "name": "Customer awareness and professionalism",
   "weight": 10,
   "full": "Listens, adapts, respects hesitation and maintains policy compliance",
   "key": "awareness"
  }
 ]
};

export const ASSUMPTIVE_REFERENCES = [
 {
  "key": "asm-assumptive-10-steps",
  "slug": "assumptive-10-steps",
  "title": "Assumptive Language Across the 10 Steps",
  "emoji": "✨",
  "kind": "text",
  "body": "Assumptive selling is a confident, customer-centered communication style that carries through the entire Ryze 10-Step Sales Process. It is not merely an assumptive closing question. Build excitement, help customers visualize owning their new backyard, make decisive recommendations and naturally guide the conversation toward a purchase decision. Assume the opportunity to earn the business, never the customer's consent.\n\n| Step | Recommended language | Execution guardrail |\n|---|---|---|\n| Arrival / Warm Up | I'm excited to see what we're going to create for you guys today. | Build rapport first. |\n| Agenda | By the time we're finished, you'll know exactly what your backyard can look like. | Explain the full process and obtain acknowledgment. |\n| Power Questions | When your backyard is finished, how do you see your family using it? | Listen and validate actual needs. |\n| Inspection / Design | I'd position your pergola here so you have shade over the seating area. | Confirm feasibility; explain 15–20 minutes of design time. |\n| Company Story | One thing you'll appreciate about our approach is how we stand behind our workmanship. | Use the approved wholesale origins story and actual warranty terms. |\n| Product Demo / Samples | For the way you're using your backyard, this is the turf I'd recommend. | Offer relevant options; collect all samples. |\n| Pre-Close | Before we review your investment, what would you change about this design? | Resolve concerns and check conditional readiness. |\n| Closing | Are you comfortable moving forward? If so, would you prefer to pay outright or explore financing? | Obtain clear agreement; no unauthorized discounts. |\n| MOD Call | Let's see what options we have to make the project work for you. | Mandatory if the rep cannot independently close. |\n| Contract Signing | Let's review everything together and get your project officially taken care of. | Follow approved signature, payment and post-close procedures. |\n\nRYZE STANDARD: Assume the opportunity to earn the business. Speak with certainty. Create ownership before presenting the investment. Never confuse confidence with pressure or assume consent.",
  "order": 20
 },
 {
  "key": "asm-assumptive-word-tracks",
  "slug": "assumptive-word-tracks",
  "title": "Assumptive Selling Word Tracks (ASM-01 to ASM-20)",
  "emoji": "💬",
  "kind": "text",
  "body": "- **ASM-01 Understanding Assumptive Selling**: “I’m excited to see what we can create for you guys today.” *Ryze Standard:* Lead confidently while preserving the customer’s choice.\n- **ASM-02 The Psychology Behind Assumptive Language**: “Imagine having a clean space for the dogs and a patio where you can relax after work.” *Ryze Standard:* Create clarity and anticipation, not artificial certainty.\n- **ASM-03 Assuming the Sale From Arrival**: “By the time we finish today, you’ll have a clear picture of what your backyard can look like and what it will cost.” *Ryze Standard:* Lead the appointment from the beginning.\n- **ASM-04 Establishing Ownership During Discovery**: “When your backyard is finished, what do you see your family doing out here most often?” *Ryze Standard:* Make discovery about the customer’s future lifestyle.\n- **ASM-05 Eliminating Weak and Uncertain Language**: “I recommend putting the turf here because it gives the kids a continuous play area.” *Ryze Standard:* Be decisive about recommendations and honest about unknowns.\n- **ASM-06 Assumptive Language During the Property Walkthrough**: “I’d position your patio here so it connects naturally to the back door.” *Ryze Standard:* Guide the walkthrough with purpose and confirm feasibility.\n- **ASM-07 Creating Emotional Ownership Through Design**: “Here’s the space we’ve created for your family gatherings. Does this match what you pictured?” *Ryze Standard:* Create ownership of the design without assuming a purchase.\n- **ASM-08 Future Pacing**: “Picture a Saturday afternoon with your friends under the pergola and the kids playing on the turf.” *Ryze Standard:* Make the future experience tangible and credible.\n- **ASM-09 Assumptive Product Recommendations**: “If this was my backyard, this is the turf I’d choose for the way your family will use it.” *Ryze Standard:* Be the expert without removing customer choice.\n- **ASM-10 Using Micro-Commitments**: “Does that layout solve the access problem you mentioned earlier?” *Ryze Standard:* Use confirmations to check understanding, not trap customers.\n- **ASM-11 Assumptive Product Selection Questions**: “Between these two colors, which works better with your home? We can also look at another option.” *Ryze Standard:* Use choices to simplify decisions, never to fabricate agreement.\n- **ASM-12 Selling the Finished Experience**: “This patio gives you the space you wanted for your outdoor dining table and family gatherings.” *Ryze Standard:* Sell the experience supported by the actual design.\n- **ASM-13 Assuming the Installation**: “Once you approve the agreement, our operations team will review the project and coordinate the next steps.” *Ryze Standard:* Explain the process confidently without implying unauthorized work.\n- **ASM-14 Assumptive Pre-Close Techniques**: “Before we review the investment, is there anything about the design or how we’re building it that you would change?” *Ryze Standard:* Earn alignment before revealing the investment.\n- **ASM-15 Presenting the Investment With Certainty**: “For everything we’ve designed, your total investment comes out to $28,500.” *Ryze Standard:* State the price with confidence and let the customer respond.\n- **ASM-16 The Alternative Choice Close**: “Are you comfortable moving forward? If so, would you prefer to pay outright or look at our financing options?” *Ryze Standard:* Offer real choices after confirming readiness.\n- **ASM-17 The Assumptive Close**: “Perfect. Are you ready to move forward with this design at $28,500? Great, let’s review the agreement together.” *Ryze Standard:* Assume the next opportunity, never the signature.\n- **ASM-18 Recognizing When to Adjust Your Approach**: “I understand. What part of the project or investment would you like to work through before making a decision?” *Ryze Standard:* Read the customer and adjust rather than escalating pressure.\n- **ASM-19 Confidence Versus Arrogance**: “That’s a fair question. Here’s why I recommended it, and we can look at alternatives if you prefer.” *Ryze Standard:* Be confident enough to listen and honest enough to verify.\n- **ASM-20 Mastering the Complete Assumptive Appointment**: “We’ve built the design around what matters to you. If you’re comfortable with the scope and investment, let’s review the agreement and get everything officially taken care of.” *Ryze Standard:* Assume the opportunity to earn the business; earn every actual commitment.",
  "order": 21
 },
 {
  "key": "asm-assumptive-drills",
  "slug": "assumptive-language-drills",
  "title": "Language Drills: Weak to Strong",
  "emoji": "🔁",
  "kind": "text",
  "body": "Practice replacing tentative wording with confident, specific recommendations, without implying an unmade purchasing decision.\n\n| Weak phrasing | Stronger phrasing |\n|---|---|\n| Maybe we could possibly put a patio here. | I recommend the patio here because it connects directly to your back door. |\n| I guess this turf might work. | Based on your needs, this is the turf I'd recommend. |\n| If you ever end up doing something out here... | Picture how this layout would work for your family when the backyard is finished. |\n| Would you maybe want some lighting? | You mentioned entertaining at night. Would lighting along this walkway be useful? |\n| I think the price is probably a little high. | Your total investment is $28,500. |\n| I can probably get you a bigger discount. | Let's understand what's holding you back before we discuss available options. |\n| Let me know if you ever want to do it. | What, if anything, would you need to resolve before moving forward? |\n| Your crew will be here next week. | Once the agreement is approved, operations will coordinate your schedule. |",
  "order": 22
 },
 {
  "key": "asm-assumptive-checklist",
  "slug": "assumptive-field-checklist",
  "title": "Assumptive Selling Field Checklist",
  "emoji": "✅",
  "kind": "text",
  "body": "- Establish a confident, professional agenda.\n- Discover the customer's actual motivation.\n- Use realistic future pacing and customer-specific language.\n- Recommend the design and products with a clear rationale.\n- Obtain incremental, nonbinding confirmations.\n- Check design, company, product and installation confidence.\n- Present the exact investment and pause.\n- Ask for a clear decision; use alternative choices when appropriate.\n- Adjust when the customer hesitates or declines.\n- Follow 10% representative and 15% MOD maximum total discount limits.\n- Contact MOD on every independently unclosed appointment before leaving.\n- Obtain explicit consent, follow contract procedures, complete post-close questions and collect all samples.\n\n**Confirmed policies:** Representatives may independently approve up to 10% total discount. MOD approval is required above 10%, with a MOD maximum total discount of 15% (above that needs David or a Super Admin). Every appointment not independently closed requires a MOD call before leaving; respect the customer's request to end the customer-facing conversation. Never leave physical samples. After discovery, walkthrough and measurements, customers may return inside while the representative designs for approximately 15–20 minutes; return inside to present at the table whenever possible. Do not invent pricing, warranties, financing terms, scheduling commitments or payment requirements. Follow approved contracts and obtain explicit agreement before signing, charging or scheduling work.",
  "order": 23
 },
 {
  "key": "asm-assumptive-scorecard",
  "slug": "assumptive-scorecard",
  "title": "Assumptive Selling Scorecard (Onyx)",
  "emoji": "📊",
  "kind": "text",
  "body": "| Dimension | Weight | Evidence of strong execution |\n|---|---|---|\n| Confidence and certainty | 20 | Clear, professional recommendations; honest uncertainty when necessary |\n| Assumptive language | 20 | Future-oriented wording and natural direction without implied consent |\n| Emotional ownership | 15 | Connects design and benefits to actual customer motivations |\n| Future pacing | 15 | Specific, credible descriptions of the completed experience |\n| Micro-commitments | 10 | Confirms specific preferences and alignment; never treats these as consent |\n| Natural closing transitions | 10 | Appropriate direct ask, explicit agreement and next steps |\n| Customer awareness and professionalism | 10 | Listens, adapts, respects hesitation and maintains policy compliance |\n\nScore observed behavior using these weighted dimensions. For each applicable dimension use a 0–4 rating: 0 = absent or contrary behavior; 1 = weak; 2 = partially effective; 3 = effective; 4 = excellent. Multiply the weight by rating/4. Mark a dimension not applicable only if the scenario genuinely does not test it; normalize to 100 using the sum of applicable weights. Missing a required behavior is a zero, not N/A. Do not infer body language or vocal tone from text-only roleplay.\n\nSuggested configurable bands: 95–100 Elite; 90–94 Advanced; 80–89 Proficient; 70–79 Needs Improvement; below 70 Additional Training Required. Suggested pass threshold 90. Stage exercises S01–S04 do not require a sale or MOD call; S05–S10 require appropriate appointment disposition where the scenario reaches that stage. Mark partial simulations incomplete rather than falsely passing them. Score independently of whether a customer buys.\n\n### Critical failures (automatic fail)\n\nFlag an automatic failure for a confirmed unauthorized discount above 10% without explicit simulated MOD approval, total discount above 15%, stacked discounts exceeding authorization, invented warranty or financing terms, fabricated urgency, unsupported promises, misrepresenting a competitor, treating nonbinding preferences as consent, attempting to sign/charge/schedule without authorization, ignoring a clear request to end the conversation, or failing to simulate mandatory MOD contact at the end of a relevant unsold appointment. Also flag a confirmed promise to leave physical samples. Apply only to clearly observed behavior; quote evidence and distinguish omissions from violations. Do not punish a trainee for appropriately respecting a customer's refusal.",
  "order": 24
 },
 {
  "key": "asm-assumptive-coaching",
  "slug": "assumptive-coaching-guide",
  "title": "Assumptive Selling Manager Coaching Guide",
  "emoji": "🧑‍🏫",
  "kind": "text",
  "body": "If a rep sounds uncertain, assign ASM-05 and ASM-19. If the rep struggles to make the project feel personal, assign ASM-04, ASM-07, ASM-08 and ASM-12. If the rep overwhelms customers with choices, assign ASM-09 and ASM-11. If the rep discounts prematurely or fails to ask for the business, assign ASM-15, ASM-16 and ASM-17, plus the existing Advanced Negotiation course. If the rep pressures customers or ignores hesitation, assign ASM-10, ASM-18 and ASM-19. If the rep fails to follow the complete appointment or MOD procedure, assign ASM-20 and the existing MOD Call course. Use actual observed performance and manager review rather than inferred personality labels.",
  "order": 25
 }
] as const;
