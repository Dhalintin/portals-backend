ALTER TABLE "OrganizationSite"
 ADD COLUMN "heroImageUrl" TEXT,
 ADD COLUMN "admissionsText" TEXT,
 ADD COLUMN "appearance" JSONB,
 ADD COLUMN "gallery" JSONB,
 ADD COLUMN "showAdmissions" BOOLEAN NOT NULL DEFAULT true,
 ADD COLUMN "showWhy" BOOLEAN NOT NULL DEFAULT true,
 ADD COLUMN "showGallery" BOOLEAN NOT NULL DEFAULT true;
