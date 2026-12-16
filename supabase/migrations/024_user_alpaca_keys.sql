CREATE TABLE IF NOT EXISTS public.user_alpaca_keys (
  id         bigserial   PRIMARY KEY,
  user_id    uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  api_key    text        NOT NULL,
  secret_key text        NOT NULL,
  base_url   text        NOT NULL DEFAULT 'https://paper-api.alpaca.markets',
  is_live    boolean     NOT NULL DEFAULT false,
  verified   boolean     NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_alpaca_keys_unique UNIQUE (user_id)
);
ALTER TABLE public.user_alpaca_keys ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own alpaca keys" ON public.user_alpaca_keys
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
