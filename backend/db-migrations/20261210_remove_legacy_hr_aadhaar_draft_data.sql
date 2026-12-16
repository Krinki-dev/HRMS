-- Remove legacy Aadhaar identifiers from onboarding drafts only.
-- Existing employee master records are not changed.
-- Fail closed on malformed step1_data rather than silently deleting the whole step.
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
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Cannot safely sanitize employee onboarding draft %: step1_data is not valid JSON; manual review is required.', draft_row.id;
    END;

    IF jsonb_typeof(parsed_step) = 'object' AND parsed_step ? 'aadhaarRaw' THEN
      UPDATE public.employee_onboarding_draft
      SET step1_data = (parsed_step - 'aadhaarRaw')::text
      WHERE id = draft_row.id;
    END IF;
  END LOOP;
END $cleanup$;

COMMIT;
