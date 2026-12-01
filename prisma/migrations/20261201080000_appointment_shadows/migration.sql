-- CreateTable
CREATE TABLE "_AppointmentShadows" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_AppointmentShadows_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "_AppointmentShadows_B_index" ON "_AppointmentShadows"("B");

-- AddForeignKey
ALTER TABLE "_AppointmentShadows" ADD CONSTRAINT "_AppointmentShadows_A_fkey" FOREIGN KEY ("A") REFERENCES "Appointment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_AppointmentShadows" ADD CONSTRAINT "_AppointmentShadows_B_fkey" FOREIGN KEY ("B") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

