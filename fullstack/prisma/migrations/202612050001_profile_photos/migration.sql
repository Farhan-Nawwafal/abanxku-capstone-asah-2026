ALTER TABLE "User"
  ADD COLUMN "photoData" BYTEA,
  ADD COLUMN "photoVersion" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "user_photo_size" CHECK (octet_length("photoData") <= 49152);

ALTER TABLE "WorkshopSettings"
  ADD COLUMN "photoData" BYTEA,
  ADD COLUMN "photoVersion" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "workshop_photo_size" CHECK (octet_length("photoData") <= 49152);
