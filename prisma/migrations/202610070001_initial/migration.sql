CREATE SEQUENCE patient_number_seq;
CREATE SEQUENCE examination_number_seq;
-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "Organization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "demo" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Practitioner" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "profession" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,

    CONSTRAINT "Practitioner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "categories" TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "csrf" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoginAttempt" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "blockedUntil" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LoginAttempt_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "Patient" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL DEFAULT ('RM-'::text || lpad((nextval('patient_number_seq'::regclass))::text, 8, '0'::text)),
    "name" TEXT NOT NULL,
    "identity" TEXT,
    "birthDate" DATE NOT NULL,
    "sex" TEXT NOT NULL,
    "address" TEXT,
    "contact" TEXT,
    "guardian" TEXT,
    "organizationId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "demo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Patient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExaminationRecord" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL DEFAULT ('EX-'::text || lpad((nextval('examination_number_seq'::regclass))::text, 8, '0'::text)),
    "patientId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "assignedToId" TEXT NOT NULL,
    "examinedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finalizedAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'draft',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "amendmentReason" TEXT,
    "amendmentAuthor" TEXT,
    "referral" JSONB NOT NULL,
    "clinicalInfo" TEXT,

    CONSTRAINT "ExaminationRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Category" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "group" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "demo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResultTemplate" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "fields" JSONB NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "demo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "ResultTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TestDefinition" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "templateId" TEXT,
    "parameters" JSONB NOT NULL,
    "allowedSpecimens" TEXT[],
    "method" TEXT,
    "externalCode" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "demo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "TestDefinition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CatalogVersion" (
    "id" TEXT NOT NULL,
    "testId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CatalogVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PanelDefinition" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "demo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "PanelDefinition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PanelTest" (
    "panelId" TEXT NOT NULL,
    "testId" TEXT NOT NULL,

    CONSTRAINT "PanelTest_pkey" PRIMARY KEY ("panelId","testId")
);

-- CreateTable
CREATE TABLE "TestResult" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "testId" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "values" JSONB NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'internal',
    "performerId" TEXT NOT NULL,
    "externalReportNumber" TEXT,
    "externalReportedAt" TIMESTAMP(3),
    "responsible" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TestResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Specimen" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "site" TEXT,
    "collectedAt" TIMESTAMP(3) NOT NULL,
    "receivedAt" TIMESTAMP(3),
    "collector" TEXT NOT NULL,
    "condition" TEXT NOT NULL,
    "rejected" BOOLEAN NOT NULL DEFAULT false,
    "rejectionReason" TEXT,

    CONSTRAINT "Specimen_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResultSpecimen" (
    "resultId" TEXT NOT NULL,
    "specimenId" TEXT NOT NULL,

    CONSTRAINT "ResultSpecimen_pkey" PRIMARY KEY ("resultId","specimenId")
);

-- CreateTable
CREATE TABLE "ClinicalNote" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "profession" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "writtenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClinicalNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportVersion" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "reason" TEXT,
    "authorId" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "finalizedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReportVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Attachment" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "resultId" TEXT,
    "storageKey" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "uploaderId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Attachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CriticalRule" (
    "id" TEXT NOT NULL,
    "testId" TEXT NOT NULL,
    "parameterKey" TEXT NOT NULL,
    "low" DOUBLE PRECISION,
    "high" DOUBLE PRECISION,
    "unit" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "context" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CriticalRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CriticalResultNotification" (
    "id" TEXT NOT NULL,
    "resultId" TEXT NOT NULL,
    "ruleId" TEXT NOT NULL,
    "parameterKey" TEXT NOT NULL,
    "recipient" TEXT,
    "communicationMethod" TEXT,
    "notifiedAt" TIMESTAMP(3),
    "staffId" TEXT,
    "acknowledgedAt" TIMESTAMP(3),
    "confirmation" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CriticalResultNotification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "organizationId" TEXT,
    "action" TEXT NOT NULL,
    "resourceId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Practitioner_organizationId_idx" ON "Practitioner"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE INDEX "User_organizationId_idx" ON "User"("organizationId");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Patient_number_key" ON "Patient"("number");

-- CreateIndex
CREATE INDEX "Patient_organizationId_name_idx" ON "Patient"("organizationId", "name");

-- CreateIndex
CREATE INDEX "Patient_identity_idx" ON "Patient"("identity");

-- CreateIndex
CREATE UNIQUE INDEX "ExaminationRecord_number_key" ON "ExaminationRecord"("number");

-- CreateIndex
CREATE INDEX "ExaminationRecord_patientId_examinedAt_idx" ON "ExaminationRecord"("patientId", "examinedAt");

-- CreateIndex
CREATE INDEX "ExaminationRecord_organizationId_status_examinedAt_idx" ON "ExaminationRecord"("organizationId", "status", "examinedAt");

-- CreateIndex
CREATE INDEX "ExaminationRecord_assignedToId_idx" ON "ExaminationRecord"("assignedToId");

-- CreateIndex
CREATE UNIQUE INDEX "Category_code_key" ON "Category"("code");

-- CreateIndex
CREATE UNIQUE INDEX "ResultTemplate_code_key" ON "ResultTemplate"("code");

-- CreateIndex
CREATE UNIQUE INDEX "TestDefinition_code_key" ON "TestDefinition"("code");

-- CreateIndex
CREATE INDEX "TestDefinition_categoryId_idx" ON "TestDefinition"("categoryId");

-- CreateIndex
CREATE UNIQUE INDEX "CatalogVersion_testId_version_key" ON "CatalogVersion"("testId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "PanelDefinition_code_key" ON "PanelDefinition"("code");

-- CreateIndex
CREATE INDEX "PanelTest_testId_idx" ON "PanelTest"("testId");

-- CreateIndex
CREATE INDEX "TestResult_performerId_idx" ON "TestResult"("performerId");

-- CreateIndex
CREATE UNIQUE INDEX "TestResult_recordId_testId_key" ON "TestResult"("recordId", "testId");

-- CreateIndex
CREATE UNIQUE INDEX "Specimen_label_key" ON "Specimen"("label");

-- CreateIndex
CREATE INDEX "Specimen_recordId_idx" ON "Specimen"("recordId");

-- CreateIndex
CREATE INDEX "ResultSpecimen_specimenId_idx" ON "ResultSpecimen"("specimenId");

-- CreateIndex
CREATE INDEX "ClinicalNote_recordId_idx" ON "ClinicalNote"("recordId");

-- CreateIndex
CREATE UNIQUE INDEX "ReportVersion_recordId_version_key" ON "ReportVersion"("recordId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "Attachment_storageKey_key" ON "Attachment"("storageKey");

-- CreateIndex
CREATE INDEX "Attachment_recordId_idx" ON "Attachment"("recordId");

-- CreateIndex
CREATE INDEX "CriticalRule_organizationId_testId_idx" ON "CriticalRule"("organizationId", "testId");

-- CreateIndex
CREATE UNIQUE INDEX "CriticalResultNotification_resultId_ruleId_key" ON "CriticalResultNotification"("resultId", "ruleId");

-- CreateIndex
CREATE INDEX "AuditEvent_organizationId_createdAt_idx" ON "AuditEvent"("organizationId", "createdAt");

-- AddForeignKey
ALTER TABLE "Practitioner" ADD CONSTRAINT "Practitioner_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExaminationRecord" ADD CONSTRAINT "ExaminationRecord_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExaminationRecord" ADD CONSTRAINT "ExaminationRecord_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExaminationRecord" ADD CONSTRAINT "ExaminationRecord_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestDefinition" ADD CONSTRAINT "TestDefinition_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CatalogVersion" ADD CONSTRAINT "CatalogVersion_testId_fkey" FOREIGN KEY ("testId") REFERENCES "TestDefinition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PanelTest" ADD CONSTRAINT "PanelTest_panelId_fkey" FOREIGN KEY ("panelId") REFERENCES "PanelDefinition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PanelTest" ADD CONSTRAINT "PanelTest_testId_fkey" FOREIGN KEY ("testId") REFERENCES "TestDefinition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestResult" ADD CONSTRAINT "TestResult_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "ExaminationRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestResult" ADD CONSTRAINT "TestResult_testId_fkey" FOREIGN KEY ("testId") REFERENCES "TestDefinition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestResult" ADD CONSTRAINT "TestResult_performerId_fkey" FOREIGN KEY ("performerId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Specimen" ADD CONSTRAINT "Specimen_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "ExaminationRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResultSpecimen" ADD CONSTRAINT "ResultSpecimen_resultId_fkey" FOREIGN KEY ("resultId") REFERENCES "TestResult"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResultSpecimen" ADD CONSTRAINT "ResultSpecimen_specimenId_fkey" FOREIGN KEY ("specimenId") REFERENCES "Specimen"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClinicalNote" ADD CONSTRAINT "ClinicalNote_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "ExaminationRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportVersion" ADD CONSTRAINT "ReportVersion_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "ExaminationRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "ExaminationRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CriticalResultNotification" ADD CONSTRAINT "CriticalResultNotification_resultId_fkey" FOREIGN KEY ("resultId") REFERENCES "TestResult"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
