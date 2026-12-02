-- CreateIndex
CREATE INDEX "Customer_assignedToId_idx" ON "Customer"("assignedToId");

-- CreateIndex
CREATE INDEX "Job_projectManagerId_idx" ON "Job"("projectManagerId");

-- CreateIndex
CREATE INDEX "Opportunity_ownerId_idx" ON "Opportunity"("ownerId");

-- CreateIndex
CREATE INDEX "Opportunity_setterId_idx" ON "Opportunity"("setterId");

-- CreateIndex
CREATE INDEX "VisitAssignment_crewMemberId_idx" ON "VisitAssignment"("crewMemberId");

