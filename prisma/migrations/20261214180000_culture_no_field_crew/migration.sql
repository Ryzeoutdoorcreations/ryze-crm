-- David 2026-12-14: Field Crew (role key "installer") is off the Company Culture & Onboarding program.
-- Removes the role assignment and any one-person assignments for current Field Crew users on those courses.
-- Progress, attempts and certificates are kept.
DELETE FROM "AcademyAssignment" a
USING "AcademyCourse" c
WHERE a."courseId" = c."id" AND c."key" LIKE 'culture-%'
  AND (a."roleKey" = 'installer'
       OR a."userId" IN (SELECT u."id" FROM "User" u JOIN "Role" r ON r."id" = u."roleId" WHERE r."key" = 'installer'));
