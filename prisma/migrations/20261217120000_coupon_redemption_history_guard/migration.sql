BEGIN;

ALTER TABLE public.platform_coupon_redemptions
  ADD CONSTRAINT platform_coupon_redemption_timestamp_check
  CHECK (("status" = 'REDEEMED') = ("redeemedAt" IS NOT NULL));

CREATE OR REPLACE FUNCTION private.reject_coupon_redemption_terms_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $guard$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."status" <> 'RESERVED' OR NEW."redeemedAt" IS NOT NULL THEN
      RAISE EXCEPTION 'Coupon redemption must begin reserved'
        USING ERRCODE = '55000';
    END IF;
    RETURN NEW;
  END IF;

  IF (to_jsonb(OLD) - 'status' - 'redeemedAt')
      IS DISTINCT FROM (to_jsonb(NEW) - 'status' - 'redeemedAt') THEN
    RAISE EXCEPTION 'Coupon redemption terms are immutable'
      USING ERRCODE = '55000';
  END IF;

  IF OLD."status" <> 'RESERVED'
    OR NEW."status" NOT IN ('REDEEMED', 'RELEASED') THEN
    RAISE EXCEPTION 'Invalid coupon redemption transition'
      USING ERRCODE = '55000';
  END IF;

  RETURN NEW;
END;
$guard$;

REVOKE ALL ON FUNCTION private.reject_coupon_redemption_terms_mutation()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER platform_coupon_redemption_terms_immutable
  ON public.platform_coupon_redemptions;

CREATE TRIGGER platform_coupon_redemption_terms_immutable
BEFORE INSERT OR UPDATE ON public.platform_coupon_redemptions
FOR EACH ROW
EXECUTE FUNCTION private.reject_coupon_redemption_terms_mutation();

CREATE TRIGGER platform_coupon_redemption_no_removal
BEFORE DELETE OR TRUNCATE ON public.platform_coupon_redemptions
FOR EACH STATEMENT
EXECUTE FUNCTION private.reject_platform_control_history_mutation();

COMMIT;
