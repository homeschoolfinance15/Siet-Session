-- AlterEnum
ALTER TYPE "DocumentCategory" ADD VALUE 'PULL_OUT_CONSENT';

-- CreateTable
CREATE TABLE "ResponsibilityForm" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResponsibilityForm_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ResponsibilityForm_storageKey_key" ON "ResponsibilityForm"("storageKey");

-- CreateIndex
CREATE INDEX "ResponsibilityForm_userId_idx" ON "ResponsibilityForm"("userId");

-- AddForeignKey
ALTER TABLE "ResponsibilityForm" ADD CONSTRAINT "ResponsibilityForm_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResponsibilityForm" ADD CONSTRAINT "ResponsibilityForm_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

