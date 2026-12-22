-- Phase 1: security and financial-record integrity hardening.
-- Existing user data is preserved. No rows are deleted or rewritten.

-- 1. Remove broad default API-role access, then grant only required operations.
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.goals TO authenticated;
GRANT SELECT, INSERT ON TABLE public.transactions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.recurring_plans TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.investment_suitability_profiles TO authenticated;
GRANT SELECT, INSERT ON TABLE public.investment_suitability_assessments TO authenticated;
GRANT SELECT, UPDATE ON TABLE public.profiles TO authenticated;

-- 2. Scope every application policy to signed-in users and use scalar auth.uid().
DROP POLICY IF EXISTS "Users can create their own goals" ON public.goals;
DROP POLICY IF EXISTS "Users can delete their own goals" ON public.goals;
DROP POLICY IF EXISTS "Users can update their own goals" ON public.goals;
DROP POLICY IF EXISTS "Users can view their own goals" ON public.goals;
CREATE POLICY "Users can create their own goals" ON public.goals
  FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "Users can delete their own goals" ON public.goals
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "Users can update their own goals" ON public.goals
  FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "Users can view their own goals" ON public.goals
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Users can create transactions for their goals" ON public.transactions;
DROP POLICY IF EXISTS "Users can delete transactions for their goals" ON public.transactions;
DROP POLICY IF EXISTS "Users can view transactions for their goals" ON public.transactions;
CREATE POLICY "Users can create transactions for their goals" ON public.transactions
  FOR INSERT TO authenticated WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.goals
      WHERE goals.id = transactions.goal_id
        AND goals.user_id = (SELECT auth.uid())
    )
  );
CREATE POLICY "Users can view transactions for their goals" ON public.transactions
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.goals
      WHERE goals.id = transactions.goal_id
        AND goals.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "Users can create recurring plans" ON public.recurring_plans;
DROP POLICY IF EXISTS "Users can delete recurring plans" ON public.recurring_plans;
DROP POLICY IF EXISTS "Users can update recurring plans" ON public.recurring_plans;
DROP POLICY IF EXISTS "Users can view their recurring plans" ON public.recurring_plans;
CREATE POLICY "Users can create recurring plans" ON public.recurring_plans
  FOR INSERT TO authenticated WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.goals
      WHERE goals.id = recurring_plans.goal_id
        AND goals.user_id = (SELECT auth.uid())
    )
  );
CREATE POLICY "Users can delete recurring plans" ON public.recurring_plans
  FOR DELETE TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.goals
      WHERE goals.id = recurring_plans.goal_id
        AND goals.user_id = (SELECT auth.uid())
    )
  );
CREATE POLICY "Users can update recurring plans" ON public.recurring_plans
  FOR UPDATE TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.goals
      WHERE goals.id = recurring_plans.goal_id
        AND goals.user_id = (SELECT auth.uid())
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.goals
      WHERE goals.id = recurring_plans.goal_id
        AND goals.user_id = (SELECT auth.uid())
    )
  );
CREATE POLICY "Users can view their recurring plans" ON public.recurring_plans
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.goals
      WHERE goals.id = recurring_plans.goal_id
        AND goals.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can view their own profile" ON public.profiles;
CREATE POLICY "Users can update their own profile" ON public.profiles
  FOR UPDATE TO authenticated USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));
CREATE POLICY "Users can view their own profile" ON public.profiles
  FOR SELECT TO authenticated USING (id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Users can insert their own suitability profile" ON public.investment_suitability_profiles;
DROP POLICY IF EXISTS "Users can update their own suitability profile" ON public.investment_suitability_profiles;
DROP POLICY IF EXISTS "Users can view their own suitability profile" ON public.investment_suitability_profiles;
DROP POLICY IF EXISTS "Users can delete their own suitability profile" ON public.investment_suitability_profiles;
CREATE POLICY "Users can insert their own suitability profile" ON public.investment_suitability_profiles
  FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "Users can update their own suitability profile" ON public.investment_suitability_profiles
  FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "Users can view their own suitability profile" ON public.investment_suitability_profiles
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "Users can delete their own suitability profile" ON public.investment_suitability_profiles
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Users can create their own suitability assessments" ON public.investment_suitability_assessments;
DROP POLICY IF EXISTS "Users can update their own suitability assessments" ON public.investment_suitability_assessments;
DROP POLICY IF EXISTS "Users can view their own suitability assessments" ON public.investment_suitability_assessments;
CREATE POLICY "Users can create their own suitability assessments" ON public.investment_suitability_assessments
  FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "Users can view their own suitability assessments" ON public.investment_suitability_assessments
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

-- 3. Prevent goal deletion from cascading into the permanent transaction history.
ALTER TABLE public.transactions
  DROP CONSTRAINT IF EXISTS transactions_goal_id_fkey;
ALTER TABLE public.transactions
  ADD CONSTRAINT transactions_goal_id_fkey
  FOREIGN KEY (goal_id) REFERENCES public.goals(id) ON DELETE RESTRICT;

-- 4. Automatically create a profile row for every new Auth user.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  INSERT INTO public.profiles (id, name)
  VALUES (
    NEW.id,
    NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data ->> 'name'), '')
  )
  ON CONFLICT (id) DO UPDATE
    SET name = COALESCE(public.profiles.name, EXCLUDED.name);
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS on_auth_user_created_savewise_profile ON auth.users;
CREATE TRIGGER on_auth_user_created_savewise_profile
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 5. Save current suitability + append immutable history in one transaction.
CREATE UNIQUE INDEX IF NOT EXISTS investment_suitability_one_current_per_user
  ON public.investment_suitability_assessments (user_id)
  WHERE is_current = true;

CREATE OR REPLACE FUNCTION public.save_investment_suitability_assessment(
  p_profile jsonb,
  p_assessment jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_profile public.investment_suitability_profiles%ROWTYPE;
  v_history public.investment_suitability_assessments%ROWTYPE;
  v_next_version integer;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF pg_catalog.jsonb_typeof(p_profile) <> 'object'
     OR pg_catalog.jsonb_typeof(p_assessment) <> 'object' THEN
    RAISE EXCEPTION 'Valid profile and assessment objects are required';
  END IF;

  INSERT INTO public.investment_suitability_profiles (
    user_id, assessment_version, score, status, risk_profile,
    risk_capacity, risk_tolerance, horizon_score, liquidity_score,
    knowledge_score, experience_score, loss_capacity_score,
    monthly_surplus, emergency_months, net_worth, reasons, blockers,
    assessment_inputs
  ) VALUES (
    v_user_id,
    COALESCE(NULLIF(p_profile->>'assessment_version', ''), '1.0'),
    COALESCE(NULLIF(p_profile->>'score', '')::integer, 0),
    p_profile->>'status',
    p_profile->>'risk_profile',
    COALESCE(NULLIF(p_profile->>'risk_capacity', '')::integer, 0),
    COALESCE(NULLIF(p_profile->>'risk_tolerance', '')::integer, 0),
    COALESCE(NULLIF(p_profile->>'horizon_score', '')::integer, 0),
    COALESCE(NULLIF(p_profile->>'liquidity_score', '')::integer, 0),
    COALESCE(NULLIF(p_profile->>'knowledge_score', '')::integer, 0),
    COALESCE(NULLIF(p_profile->>'experience_score', '')::integer, 0),
    COALESCE(NULLIF(p_profile->>'loss_capacity_score', '')::integer, 0),
    COALESCE(NULLIF(p_profile->>'monthly_surplus', '')::numeric, 0),
    COALESCE(NULLIF(p_profile->>'emergency_months', '')::numeric, 0),
    COALESCE(NULLIF(p_profile->>'net_worth', '')::numeric, 0),
    COALESCE(p_profile->'reasons', '[]'::jsonb),
    COALESCE(p_profile->'blockers', '[]'::jsonb),
    COALESCE(p_profile->'assessment_inputs', '{}'::jsonb)
  )
  ON CONFLICT (user_id) DO UPDATE SET
    assessment_version = EXCLUDED.assessment_version,
    score = EXCLUDED.score,
    status = EXCLUDED.status,
    risk_profile = EXCLUDED.risk_profile,
    risk_capacity = EXCLUDED.risk_capacity,
    risk_tolerance = EXCLUDED.risk_tolerance,
    horizon_score = EXCLUDED.horizon_score,
    liquidity_score = EXCLUDED.liquidity_score,
    knowledge_score = EXCLUDED.knowledge_score,
    experience_score = EXCLUDED.experience_score,
    loss_capacity_score = EXCLUDED.loss_capacity_score,
    monthly_surplus = EXCLUDED.monthly_surplus,
    emergency_months = EXCLUDED.emergency_months,
    net_worth = EXCLUDED.net_worth,
    reasons = EXCLUDED.reasons,
    blockers = EXCLUDED.blockers,
    assessment_inputs = EXCLUDED.assessment_inputs,
    updated_at = pg_catalog.now()
  RETURNING * INTO v_profile;

  SELECT COALESCE(pg_catalog.max(assessment_version), 0) + 1
    INTO v_next_version
    FROM public.investment_suitability_assessments
    WHERE user_id = v_user_id;

  UPDATE public.investment_suitability_assessments
    SET is_current = false, status = 'superseded', updated_at = pg_catalog.now()
    WHERE user_id = v_user_id AND is_current = true;

  INSERT INTO public.investment_suitability_assessments (
    user_id, assessment_version, risk_profile, risk_capacity,
    risk_tolerance, horizon_score, knowledge_score, assessment_score,
    confidence, status, blockers, reasons, answers, completed_at,
    is_current, updated_at
  ) VALUES (
    v_user_id,
    v_next_version,
    COALESCE(p_assessment->>'risk_profile', p_profile->>'risk_profile', 'moderate'),
    COALESCE(NULLIF(p_assessment->>'risk_capacity', '')::integer, 0),
    COALESCE(NULLIF(p_assessment->>'risk_tolerance', '')::integer, 0),
    COALESCE(NULLIF(p_assessment->>'horizon_score', '')::integer, 0),
    COALESCE(NULLIF(p_assessment->>'knowledge_score', '')::integer, 0),
    COALESCE(NULLIF(p_assessment->>'assessment_score', '')::integer, 0),
    COALESCE(NULLIF(p_assessment->>'confidence', '')::integer, 0),
    'active',
    COALESCE(p_assessment->'blockers', '[]'::jsonb),
    COALESCE(p_assessment->'reasons', '[]'::jsonb),
    COALESCE(p_assessment->'answers', p_profile->'assessment_inputs', '{}'::jsonb),
    pg_catalog.now(),
    true,
    pg_catalog.now()
  )
  RETURNING * INTO v_history;

  RETURN pg_catalog.jsonb_build_object(
    'profile', pg_catalog.to_jsonb(v_profile),
    'history', pg_catalog.to_jsonb(v_history)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.save_investment_suitability_assessment(jsonb, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_investment_suitability_assessment(jsonb, jsonb)
  TO authenticated;

-- 6. The auto-RLS event-trigger helper must not be callable by API roles.
REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated, service_role;
