CREATE SEQUENCE specimen_barcode_seq START WITH 10000001;
ALTER TABLE "Specimen" ADD COLUMN "barcode" TEXT NOT NULL DEFAULT ('SP-'::text || nextval('specimen_barcode_seq'::regclass)::text);
CREATE UNIQUE INDEX "Specimen_barcode_key" ON "Specimen"("barcode");
CREATE FUNCTION preserve_specimen_barcode() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."barcode" IS DISTINCT FROM OLD."barcode" THEN
    RAISE EXCEPTION 'Specimen barcode cannot be changed' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER specimen_barcode_immutable BEFORE UPDATE OF "barcode" ON "Specimen" FOR EACH ROW EXECUTE FUNCTION preserve_specimen_barcode();
