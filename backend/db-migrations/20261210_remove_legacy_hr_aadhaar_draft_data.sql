-- Remove legacy Aadhaar values from employee onboarding drafts.
-- Run on each operational tenant database. This does not delete existing
-- employee master records; it removes only draft-only Aadhaar identifiers.
BEGIN;

UPDATE public.employee_onboarding_draft
SET aadhaar_hash = NULL
WHERE aadhaar_hash IS NOT NULL;

DO $cleanup$
DECLARE
  draft_row RECORD;
  parsed_step JSONB;
BEGIN
  FOR draft_row IN
    SELECT id, step1_data
    FROM public.employee_onboarding_draft
    WHERE step1_data IS NOT NULL
  LOOP
    BEGIN
      parsed_step := draft_row.step1_data::jsonb;
      IF jsonb_typeof(parsed_step) = 'object' AND parsed_step ? 'aadhaarRaw' THEN
        UPDATE public.employee_onboarding_draft
        SET step1_data = (parsed_step - 'aadhaarRaw')::text
        WHERE id = draft_row.id;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      -- If a legacy step payload is malformed, clear that step rather than
      -- risk retaining an unparseable raw Aadhaar value.
      UPDATE public.employee_onboarding_draft
      SET step1_data = NULL
      WHERE id = draft_row.id;
    END;
  END LOOP;
END $cleanup$;

COMMIT;
