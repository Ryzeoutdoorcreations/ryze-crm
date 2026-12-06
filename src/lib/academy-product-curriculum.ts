/**
 * Product Knowledge & Installation Standards: Ryze's master training curriculum (David, 2026-12-06).
 * It REPLACES every earlier product and installation course. It is loaded once into the database by
 * ensureProductCurriculum() (src/lib/academy-seed.ts, setting academy.productCurriculum = CURRICULUM_VERSION);
 * after that Owner/Admin edit it in the app (/academy/manage) like any other course.
 *
 * Rules from David: this curriculum is the only source of truth. Nothing is added that it doesn't say (no specs,
 * warranties, pricing, install standards or policies of our own), no "to confirm" placeholders, and every lesson has
 * one multiple-choice knowledge check (4 answers, 1 right, with an explanation).
 * Lesson text format: see src/lib/academy.ts ("RYZE STANDARD:" box, "| a | b |" tables, "### " headings).
 */
import type { SeedCourse } from "./academy-seed-content";

/** Bump to load a new version of the curriculum (archives the previous version's courses, keeps everyone's records). */
export const CURRICULUM_VERSION = "";

export const CATEGORY = {
  name: "Product Knowledge & Installation Standards",
  description: "What Ryze sells, what sets each product apart, exactly how we install it, the warranties we give and what to tell customers.",
};

/** Courses in order: 01. Artificial Turf … 10. Plants & Landscaping. */
export const PRODUCT_COURSES: SeedCourse[] = [];
