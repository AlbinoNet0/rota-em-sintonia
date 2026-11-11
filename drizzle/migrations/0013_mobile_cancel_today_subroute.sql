-- Cancela exclusivamente a execução de sub-rota atribuída para a data corrente.
-- A senha é conferida pelo Auth, que emite nova sessão; somente o ID da
-- nova sessão é recebido pela RPC para provar uma reautenticação recente.
-- Não toca no modelo de recorrência nem nas execuções de outros dias.
CREATE OR REPLACE FUNCTION public.mobile_cancel_today_subroute(
    _route_id text,
    _reason text,
    _password_session uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    collaborator text := public.my_collaborator_id();
    execution public.routes;
    today date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
    IF auth.uid() IS NULL OR collaborator IS NULL THEN
        RAISE EXCEPTION 'Conta sem acesso móvel ativo'
            USING ERRCODE = '42501';
    END IF;

    IF _reason IS NULL OR char_length(trim(_reason)) NOT BETWEEN 5 AND 300 THEN
        RAISE EXCEPTION 'Informe um motivo de 5 a 300 caracteres'
            USING ERRCODE = '22023';
    END IF;

    -- Reautenticação por senha emite uma NOVA sessão Auth; não aceitamos
    -- a sessão que já estava em uso como prova da confirmação adicional.
    IF _password_session IS NULL
        OR _password_session::text = coalesce(auth.jwt()->>'session_id', '')
        OR NOT EXISTS (
            SELECT 1 FROM auth.sessions verified
            WHERE verified.id = _password_session
              AND verified.user_id = auth.uid()
              AND verified.created_at BETWEEN now() - interval '3 minutes'
                                          AND now() + interval '1 minute'
        )
    THEN
        RAISE EXCEPTION 'Confirme novamente a senha para cancelar esta execução'
            USING ERRCODE = '42501';
    END IF;

    SELECT * INTO execution
    FROM public.routes
    WHERE id = _route_id
    FOR UPDATE;

    IF execution.id IS NULL
        OR execution.collaborator_id IS DISTINCT FROM collaborator
        OR execution.subroute_id IS NULL
    THEN
        RAISE EXCEPTION 'Sub-rota não atribuída a este colaborador'
            USING ERRCODE = '42501';
    END IF;

    IF execution.scheduled_for IS DISTINCT FROM today THEN
        RAISE EXCEPTION 'Apenas a execução da data atual pode ser cancelada'
            USING ERRCODE = '22023';
    END IF;

    IF execution.status <> 'atribuida'
        OR EXISTS (SELECT 1 FROM public.route_events e WHERE e.route_id = execution.id)
    THEN
        RAISE EXCEPTION 'Execução já iniciada ou encerrada não pode ser cancelada'
            USING ERRCODE = '55000';
    END IF;

    INSERT INTO public.route_events (
        id, route_id, collaborator_id, event_type, note, category,
        occurred_at, device_id, submitted_by
    )
    VALUES (
        gen_random_uuid(),
        execution.id, collaborator, 'ocorrencia',
        left(
            'Cancelamento da execução de ' ||
            to_char(execution.scheduled_for, 'DD/MM/YYYY') ||
            '. Motivo: ' || trim(_reason), 1000
        ),
        'Cancelamento de sub-rota',
        now(), 'android', auth.uid()
    );

    UPDATE public.routes
    SET status = 'incompleta', finished_at = now(), updated_at = now()
    WHERE id = execution.id;

    RETURN jsonb_build_object(
        'status', 'cancelada',
        'route_id', execution.id,
        'scheduled_for', execution.scheduled_for
    );
END;
$$;

REVOKE ALL ON FUNCTION public.mobile_cancel_today_subroute(text,text,uuid)
    FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mobile_cancel_today_subroute(text,text,uuid)
    TO authenticated;
