-- Keep the privileged implementation outside the exposed public API schema.
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO authenticated;

ALTER FUNCTION public.save_investment_suitability_assessment(jsonb, jsonb)
  SET SCHEMA private;

REVOKE ALL ON FUNCTION private.save_investment_suitability_assessment(jsonb, jsonb)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.save_investment_suitability_assessment(jsonb, jsonb)
  TO authenticated;

-- Public RPC remains callable by signed-in clients, but is SECURITY INVOKER.
-- The private SECURITY DEFINER implementation enforces auth.uid() ownership
-- and performs the profile/history write atomically.
CREATE OR REPLACE FUNCTION public.save_investment_suitability_assessment(
  p_profile jsonb,
  p_assessment jsonb
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
  SELECT private.save_investment_suitability_assessment(p_profile, p_assessment);
$function$;

REVOKE ALL ON FUNCTION public.save_investment_suitability_assessment(jsonb, jsonb)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_investment_suitability_assessment(jsonb, jsonb)
  TO authenticated;
