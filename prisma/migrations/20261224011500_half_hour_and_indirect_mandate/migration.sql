-- AlterTable: existing whole numbers are kept as they are (8 stays 8)
ALTER TABLE "Child" ALTER COLUMN "mandateFrequency" SET DATA TYPE DOUBLE PRECISION,
ADD COLUMN     "indirectFrequency" DOUBLE PRECISION,
ADD COLUMN     "indirectMinutes" INTEGER;
