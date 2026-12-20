/**
 * Ryze Academy (David, 2026-12-05): the company learning system inside RyzeOS.
 * Category → Course → Module → Lesson → Assessment (lesson quiz / course final exam) → Certificate.
 *
 * Everything is data (AcademyCategory/Course/Module/Lesson rows) that Owner/Admin edit in the app at /academy/manage.
 * The starting content is loaded once by src/lib/academy-seed.ts; after that the database is the source of truth.
 *
 * Lesson text: plain words, **bold**, lines starting "- " are bullets, blank line = new paragraph.
 * A paragraph starting "TO CONFIRM:" shows as an amber "Pending approval" box: places where we did not know Ryze's own
 * method, spec or policy. A lesson stays "pending" (pending administrative approval) until an Owner/Admin approves it.
 * David (2026-12-05): never fabricate product specs, warranties, pricing, install standards or policies.
 *
 * This file is safe to import from client components.
 */

export type Audience = "everyone" | "team" | "managers";
export type CourseStatus = "draft" | "published" | "archived";

export type AcademyMedia =
  | { type: "photo" | "video"; id: string; caption?: string }
  /** A picture that ships with the app (public/…) */
  | { type: "image"; src: string; caption?: string; wide?: boolean }
  /** YouTube, Vimeo, Loom, Google Drive, any web page, or a RyzeOS screen ("/schedule") */
  | { type: "link"; url: string; caption?: string };

export type AcademyStep = { title: string; body: string; media?: AcademyMedia[] };
export type AcademyResource = { name: string; mediaId?: string; url?: string };
export type QuizQuestion = { q: string; choices: string[]; answer: number; explain?: string };
export type Quiz = { questions: QuizQuestion[] };

export const STATUSES: { key: CourseStatus; label: string; tone: string }[] = [
  { key: "draft", label: "Draft", tone: "bg-slate-100 text-slate-700" },
  { key: "published", label: "Published", tone: "bg-emerald-100 text-emerald-800" },
  { key: "archived", label: "Archived", tone: "bg-amber-100 text-amber-800" },
];
export const isStatus = (k: string): k is CourseStatus => STATUSES.some((s) => s.key === k);

export const AUDIENCES: { key: Audience; label: string; help: string }[] = [
  { key: "everyone", label: "Everyone", help: "Every login, field crew and installers too. Leave customer prices out." },
  { key: "team", label: "Sales & office", help: "People who see customer prices (anyone who can open quotes)." },
  { key: "managers", label: "Managers only", help: "People who see Ryze's costs." },
];
export const isAudience = (k: string): k is Audience => AUDIENCES.some((a) => a.key === k);

/** Roleplay skills (scenario focus). */
export const SKILLS = {
  full: "Full appointment",
  discovery: "Discovery",
  presentation: "Product presentation",
  objections: "Objection handling",
  negotiation: "Negotiation",
  closing: "Closing",
} as const;
export type Skill = keyof typeof SKILLS;
export const isSkill = (k: string): k is Skill => k in SKILLS;

export const CONFIRM = "TO CONFIRM:";
/** A paragraph starting "RYZE STANDARD:" shows as the branded "The Ryze Standard" box (approved company procedure). */
export const RYZE_STANDARD = "RYZE STANDARD:";

/** Answer choices in random order, keeping each one's original number (graded by that number on the server). */
export function shuffled(choices: string[]): { text: string; i: number }[] {
  const out = choices.map((text, i) => ({ text, i }));
  for (let k = out.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [out[k], out[j]] = [out[j], out[k]]; }
  return out;
}

/** Not Started / In Progress / Completed, from lesson progress and the certificate. */
export type LearnState = "not_started" | "in_progress" | "completed";
export const LEARN_STATES: Record<LearnState, { label: string; tone: string }> = {
  not_started: { label: "Not Started", tone: "bg-slate-100 text-slate-700" },
  in_progress: { label: "In Progress", tone: "bg-sky-100 text-sky-800" },
  completed: { label: "Completed", tone: "bg-emerald-100 text-emerald-800" },
};
export const learnState = (p: { done: number; lessons: number; pct: number; certified: Date | null; examPassed?: boolean }): LearnState =>
  p.certified || p.pct >= 100 ? "completed" : p.done > 0 || p.examPassed ? "in_progress" : "not_started";
/** How many "TO CONFIRM" notes are still in a lesson. */
export const toConfirm = (steps: AcademyStep[]) =>
  steps.reduce((n, s) => n + s.body.split(/\n\s*\n/).filter((p) => p.trim().startsWith(CONFIRM)).length, 0);

/** Plain text of a lesson, for Onyx and search. */
export const lessonText = (l: { title: string; summary: string; steps: AcademyStep[] }, opts: { skipPending?: boolean } = {}) =>
  [l.title, l.summary, ...l.steps.map((s, i) => `${i + 1}. ${s.title}: ${s.body.split(/\n\s*\n/).filter((p) => !(opts.skipPending && p.trim().startsWith(CONFIRM))).join("\n")}`)].join("\n").replace(/\*\*/g, "");

export const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "lesson";

/** YouTube / Vimeo / Loom links as an embeddable player address, else null (shown as a plain link). */
export function embedUrl(url: string): string | null {
  try {
    const u = new URL(url);
    const h = u.hostname.replace(/^www\.|^m\./, "");
    if (h === "youtu.be") return `https://www.youtube.com/embed/${u.pathname.slice(1)}`;
    if (h === "youtube.com") {
      const v = u.searchParams.get("v") ?? (u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)/)?.[1] ?? null);
      return v ? `https://www.youtube.com/embed/${v}` : null;
    }
    if (h === "vimeo.com") { const id = u.pathname.match(/^\/(\d+)/)?.[1]; return id ? `https://player.vimeo.com/video/${id}` : null; }
    if (h === "loom.com") { const id = u.pathname.match(/^\/share\/([\w]+)/)?.[1]; return id ? `https://www.loom.com/embed/${id}` : null; }
    return null;
  } catch { return null; }
}

/** Cleans what comes back from the editor. */
export function cleanSteps(raw: unknown): AcademyStep[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 40).map((s) => {
    const o = (s ?? {}) as Record<string, unknown>;
    const media = (Array.isArray(o.media) ? o.media : []).slice(0, 12).flatMap((m): AcademyMedia[] => {
      const x = (m ?? {}) as Record<string, unknown>;
      const caption = typeof x.caption === "string" && x.caption.trim() ? x.caption.trim().slice(0, 200) : undefined;
      if ((x.type === "photo" || x.type === "video") && typeof x.id === "string" && /^[\w-]{5,40}$/.test(x.id)) return [{ type: x.type, id: x.id, caption }];
      if (x.type === "image" && typeof x.src === "string" && /^\/[\w./-]+$/.test(x.src)) return [{ type: "image", src: x.src, caption, wide: !!x.wide }];
      if (x.type === "link" && typeof x.url === "string" && /^(https:\/\/\S+|\/[\w/?=&.-]*)$/.test(x.url.trim())) return [{ type: "link", url: x.url.trim().slice(0, 500), caption }];
      return [];
    });
    return { title: String(o.title ?? "").trim().slice(0, 140), body: String(o.body ?? "").replace(/\r/g, "").slice(0, 8000), ...(media.length ? { media } : {}) };
  }).filter((s) => s.title || s.body || s.media?.length);
}

export function cleanQuiz(raw: unknown): Quiz | null {
  const qs = (raw && typeof raw === "object" && Array.isArray((raw as Quiz).questions) ? (raw as Quiz).questions : []).slice(0, 50).flatMap((x): QuizQuestion[] => {
    const q = String(x?.q ?? "").trim().slice(0, 400);
    const choices = (Array.isArray(x?.choices) ? x.choices : []).map((c: unknown) => String(c ?? "").trim().slice(0, 200)).filter(Boolean).slice(0, 6);
    const answer = Number(x?.answer);
    if (!q || choices.length < 2 || !Number.isInteger(answer) || answer < 0 || answer >= choices.length) return [];
    const explain = String(x?.explain ?? "").trim().slice(0, 600);
    return [{ q, choices, answer, ...(explain ? { explain } : {}) }];
  });
  return qs.length ? { questions: qs } : null;
}

export function cleanResources(raw: unknown): AcademyResource[] {
  return (Array.isArray(raw) ? raw : []).slice(0, 20).flatMap((r): AcademyResource[] => {
    const name = String(r?.name ?? "").trim().slice(0, 140);
    if (typeof r?.mediaId === "string" && /^[\w-]{5,40}$/.test(r.mediaId)) return [{ name: name || "Download", mediaId: r.mediaId }];
    if (typeof r?.url === "string" && /^https:\/\/\S+$/.test(r.url.trim())) return [{ name: name || r.url.trim(), url: r.url.trim().slice(0, 500) }];
    return [];
  });
}

/** Score a quiz: percent right (0-100). */
export function gradeQuiz(quiz: Quiz, answers: number[]) {
  const right = quiz.questions.filter((q, i) => answers[i] === q.answer).length;
  return { right, total: quiz.questions.length, score: quiz.questions.length ? Math.round((right / quiz.questions.length) * 100) : 100 };
}

/** Discount authority (David 2026-12-06): reps up to 10% total, MOD approval above 10%, above 15% only with David or a Super Admin. Training only. */
export const DISCOUNT = { rep: 7, max: 15 } as const;
