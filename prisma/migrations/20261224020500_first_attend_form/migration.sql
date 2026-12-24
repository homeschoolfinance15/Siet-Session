-- CreateTable
CREATE TABLE "FirstAttendForm" (
    "childId" TEXT NOT NULL,
    "firstSessionDate" DATE NOT NULL,
    "submittedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FirstAttendForm_pkey" PRIMARY KEY ("childId")
);

-- AddForeignKey
ALTER TABLE "FirstAttendForm" ADD CONSTRAINT "FirstAttendForm_childId_fkey" FOREIGN KEY ("childId") REFERENCES "Child"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FirstAttendForm" ADD CONSTRAINT "FirstAttendForm_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

