-- The session note's wording, sections, choices and signing rules become settings.

-- AlterTable
ALTER TABLE "AppSettings" ADD COLUMN     "noteForm" JSONB;

-- AlterTable
ALTER TABLE "Session" ADD COLUMN     "noteForm" JSONB;

-- AlterTable: an organization can have its own goal areas. Every goal keeps its area.
ALTER TABLE "ChildGoal" ALTER COLUMN "area" SET DATA TYPE TEXT USING "area"::text;

-- DropEnum
DROP TYPE "GoalArea";

-- The line under the signature used to be fixed in the code, with a reminder about a New York City form.
-- An installation that already has settings keeps it, now as its own setting.
UPDATE "AppSettings" SET "noteForm" = jsonb_build_object('footer', 'Keep the original note in the child''s file. Each note should name one IEP goal, the activity, the support you gave, and how the child did. The weekly DOE SEIT Service Form is separate and still needs its required signatures.');
