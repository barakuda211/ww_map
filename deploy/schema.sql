CREATE TABLE IF NOT EXISTS public.world_state (
    id smallint PRIMARY KEY CHECK (id = 1),
    payload bytea NOT NULL,
    saved_at timestamptz NOT NULL DEFAULT now()
);

-- The application role is provisioned separately.
GRANT SELECT, INSERT, UPDATE ON public.world_state TO nodewar;
