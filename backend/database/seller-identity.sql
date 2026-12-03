-- Allow an ID-only seller verification on existing databases.
BEGIN;
DO $$
DECLARE
  old_check text;
BEGIN
  SELECT conname INTO old_check
  FROM pg_constraint
  WHERE conrelid = 'owl.users'::regclass AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%bank_document_reference IS NOT NULL%'
    AND pg_get_constraintdef(oid) LIKE '%verification_status%';
  IF old_check IS NOT NULL THEN
    EXECUTE format('ALTER TABLE owl.users DROP CONSTRAINT %I', old_check);
    ALTER TABLE owl.users ADD CONSTRAINT users_identity_verification_check CHECK (
      verification_status IS NULL OR (
        id_document_reference IS NOT NULL AND verification_submitted_at IS NOT NULL AND (
          (verification_status = 'pending' AND verification_reviewer_id IS NULL AND verification_reviewed_at IS NULL)
          OR
          (verification_status <> 'pending' AND verification_reviewer_id IS NOT NULL AND verification_reviewed_at IS NOT NULL)
        )
      )
    );
  END IF;
END;
$$;
COMMIT;
