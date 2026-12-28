-- profiles
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX profiles_username_lower_idx ON public.profiles (lower(username));
GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Players read own profile" ON public.profiles FOR SELECT TO authenticated USING (id = (select auth.uid()));
CREATE POLICY "Players update own profile" ON public.profiles FOR UPDATE TO authenticated USING (id = (select auth.uid())) WITH CHECK (id = (select auth.uid()));

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  base text;
  candidate text;
  n int := 0;
BEGIN
  base := coalesce(
    nullif(trim(new.raw_user_meta_data->>'username'), ''),
    nullif(trim(new.raw_user_meta_data->>'user_name'), ''),
    nullif(trim(new.raw_user_meta_data->>'preferred_username'), ''),
    nullif(trim(new.raw_user_meta_data->>'name'), ''),
    nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
    'Jogador'
  );
  base := left(regexp_replace(base, '[^A-Za-z0-9_]', '', 'g'), 16);
  IF length(base) < 3 THEN base := 'Jogador'; END IF;
  candidate := base;
  LOOP
    BEGIN
      INSERT INTO public.profiles (id, username) VALUES (new.id, candidate);
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      n := n + 1;
      IF n > 20 THEN
        candidate := 'Jogador' || replace(left(new.id::text, 8), '-', '');
      ELSE
        candidate := left(base, 12) || floor(random() * 9000 + 1000)::int::text;
      END IF;
      IF n > 25 THEN EXIT; END IF;
    END;
  END LOOP;
  RETURN new;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM public, anon, authenticated;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- worlds
CREATE TABLE public.worlds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  name text NOT NULL,
  seed integer NOT NULL,
  mode text NOT NULL DEFAULT 'survival' CHECK (mode IN ('creative', 'survival')),
  code text NOT NULL UNIQUE DEFAULT upper(substr(md5(gen_random_uuid()::text), 1, 6)),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX worlds_owner_id_idx ON public.worlds (owner_id, created_at DESC);

CREATE TABLE public.world_members (
  user_id uuid NOT NULL,
  world_id uuid NOT NULL REFERENCES public.worlds(id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, world_id)
);
CREATE INDEX world_members_world_id_idx ON public.world_members (world_id);

CREATE OR REPLACE FUNCTION public.user_world_ids()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT world_id FROM public.world_members WHERE user_id = auth.uid();
$$;
REVOKE EXECUTE ON FUNCTION public.user_world_ids() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.user_world_ids() TO authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.worlds TO authenticated;
GRANT ALL ON public.worlds TO service_role;
ALTER TABLE public.worlds ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read worlds" ON public.worlds FOR SELECT TO authenticated
  USING (owner_id = (select auth.uid()) OR id IN (select public.user_world_ids()));
CREATE POLICY "Players create own worlds" ON public.worlds FOR INSERT TO authenticated
  WITH CHECK (owner_id = (select auth.uid()));
CREATE POLICY "Owners update worlds" ON public.worlds FOR UPDATE TO authenticated
  USING (owner_id = (select auth.uid())) WITH CHECK (owner_id = (select auth.uid()));
CREATE POLICY "Owners delete worlds" ON public.worlds FOR DELETE TO authenticated
  USING (owner_id = (select auth.uid()));

GRANT SELECT, DELETE ON public.world_members TO authenticated;
GRANT ALL ON public.world_members TO service_role;
ALTER TABLE public.world_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Players read own memberships" ON public.world_members FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));
CREATE POLICY "Players leave worlds" ON public.world_members FOR DELETE TO authenticated
  USING (user_id = (select auth.uid()));

CREATE OR REPLACE FUNCTION public.add_world_owner_member()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.world_members (user_id, world_id) VALUES (new.owner_id, new.id)
  ON CONFLICT DO NOTHING;
  RETURN new;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.add_world_owner_member() FROM public, anon, authenticated;
CREATE TRIGGER worlds_add_owner_member AFTER INSERT ON public.worlds
  FOR EACH ROW EXECUTE FUNCTION public.add_world_owner_member();

CREATE OR REPLACE FUNCTION public.join_world(p_code text)
RETURNS public.worlds LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  w public.worlds;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  SELECT * INTO w FROM public.worlds WHERE code = upper(trim(p_code));
  IF NOT FOUND THEN RAISE EXCEPTION 'world_not_found'; END IF;
  INSERT INTO public.world_members (user_id, world_id) VALUES (auth.uid(), w.id)
  ON CONFLICT DO NOTHING;
  RETURN w;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.join_world(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.join_world(text) TO authenticated, service_role;

-- block edits per chunk
CREATE TABLE public.world_chunks (
  world_id uuid NOT NULL REFERENCES public.worlds(id) ON DELETE CASCADE,
  cx integer NOT NULL,
  cz integer NOT NULL,
  edits jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, cx, cz)
);
GRANT SELECT ON public.world_chunks TO authenticated;
GRANT ALL ON public.world_chunks TO service_role;
ALTER TABLE public.world_chunks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read chunks" ON public.world_chunks FOR SELECT TO authenticated
  USING (world_id IN (select public.user_world_ids()));

CREATE OR REPLACE FUNCTION public.apply_world_edits(p_world uuid, p_chunks jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.world_members WHERE world_id = p_world AND user_id = auth.uid()) THEN
    RAISE EXCEPTION 'not_a_member';
  END IF;
  IF jsonb_typeof(p_chunks) <> 'array' OR jsonb_array_length(p_chunks) > 200 THEN
    RAISE EXCEPTION 'invalid_payload';
  END IF;
  FOR c IN SELECT * FROM jsonb_array_elements(p_chunks) LOOP
    IF jsonb_typeof(c->'edits') <> 'object' THEN RAISE EXCEPTION 'invalid_payload'; END IF;
    INSERT INTO public.world_chunks (world_id, cx, cz, edits)
    VALUES (p_world, (c->>'cx')::int, (c->>'cz')::int, c->'edits')
    ON CONFLICT (world_id, cx, cz)
    DO UPDATE SET edits = public.world_chunks.edits || excluded.edits, updated_at = now();
  END LOOP;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.apply_world_edits(uuid, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.apply_world_edits(uuid, jsonb) TO authenticated, service_role;

-- player progress per world
CREATE TABLE public.player_states (
  user_id uuid NOT NULL DEFAULT auth.uid(),
  world_id uuid NOT NULL REFERENCES public.worlds(id) ON DELETE CASCADE,
  x double precision NOT NULL DEFAULT 0,
  y double precision NOT NULL DEFAULT 0,
  z double precision NOT NULL DEFAULT 0,
  yaw real NOT NULL DEFAULT 0,
  pitch real NOT NULL DEFAULT 0,
  health real NOT NULL DEFAULT 20,
  hunger real NOT NULL DEFAULT 20,
  selected smallint NOT NULL DEFAULT 0,
  inventory jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, world_id)
);
CREATE INDEX player_states_world_id_idx ON public.player_states (world_id);
GRANT SELECT, INSERT, UPDATE ON public.player_states TO authenticated;
GRANT ALL ON public.player_states TO service_role;
ALTER TABLE public.player_states ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Players read own state" ON public.player_states FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));
CREATE POLICY "Players insert own state" ON public.player_states FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()) AND world_id IN (select public.user_world_ids()));
CREATE POLICY "Players update own state" ON public.player_states FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
