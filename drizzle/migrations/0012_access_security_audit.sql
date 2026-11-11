ALTER TABLE public.security_events ADD COLUMN target_user_id uuid, ADD COLUMN target_collaborator_id text, ADD COLUMN result text NOT NULL DEFAULT 'unknown', ADD COLUMN details jsonb NOT NULL DEFAULT '{}'::jsonb, ADD COLUMN source text NOT NULL DEFAULT 'legacy', ADD COLUMN session_key text;
ALTER TABLE public.security_events DROP CONSTRAINT security_events_event_check;
ALTER TABLE public.security_events ADD CONSTRAINT security_events_event_check CHECK (event IN ('role_granted','role_revoked','workspace_saved','collaborator_linked','collaborator_unlinked','admin_invited','admin_name_updated','mobile_access_created','mobile_password_generated','mobile_password_manual','session_verified','logout_requested'));
ALTER TABLE public.security_events ADD CONSTRAINT security_events_result_check CHECK(result IN ('success','failure','unknown','requested'));
CREATE INDEX security_events_page_idx ON public.security_events(created_at DESC,id DESC);
CREATE UNIQUE INDEX security_verified_session_idx ON public.security_events(actor_id,session_key) WHERE event='session_verified';
COMMENT ON COLUMN public.security_events.result IS 'Legacy outcomes are unknown; no historical authentication events are invented.';
CREATE OR REPLACE FUNCTION public.record_access_audit(_actor uuid,_event text,_target_user uuid DEFAULT NULL,_collaborator text DEFAULT NULL,_result text DEFAULT 'unknown',_details jsonb DEFAULT '{}'::jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF _event NOT IN ('admin_invited','admin_name_updated','mobile_access_created','mobile_password_generated','mobile_password_manual') OR _actor IS NULL OR NOT public.has_role(_actor,'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
 IF jsonb_typeof(_details) <> 'object' OR EXISTS (SELECT 1 FROM jsonb_object_keys(_details) k WHERE k NOT IN ('phase','access_ready','password_changed','rollback')) THEN RAISE EXCEPTION 'invalid_details'; END IF;
 INSERT INTO public.security_events(actor_id,event,target_user_id,target_collaborator_id,result,details,source) VALUES(_actor,_event,_target_user,_collaborator,_result,_details,'admin_service'); END $$;
REVOKE ALL ON FUNCTION public.record_access_audit(uuid,text,uuid,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_access_audit(uuid,text,uuid,text,text,jsonb) TO service_role;
CREATE OR REPLACE FUNCTION public.record_verified_access(_logout boolean DEFAULT false) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE sid text := auth.jwt()->>'session_id'; BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
 IF NOT public.has_role(auth.uid(),'admin') AND public.my_collaborator_id() IS NULL THEN RETURN; END IF;
 IF _logout THEN INSERT INTO public.security_events(actor_id,event,target_user_id,target_collaborator_id,result,source) VALUES(auth.uid(),'logout_requested',auth.uid(),public.my_collaborator_id(),'requested','verified_session');
 ELSIF sid IS NOT NULL THEN INSERT INTO public.security_events(actor_id,event,target_user_id,target_collaborator_id,result,source,session_key) VALUES(auth.uid(),'session_verified',auth.uid(),public.my_collaborator_id(),'success','verified_session',sid) ON CONFLICT DO NOTHING; END IF;
 END $$;
REVOKE ALL ON FUNCTION public.record_verified_access(boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.record_verified_access(boolean) TO authenticated;
CREATE OR REPLACE FUNCTION public.set_account_admin(_user_id uuid,_enabled boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF NOT public.is_operational_admin() OR _user_id=auth.uid() THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=_user_id) OR (_enabled AND EXISTS(SELECT 1 FROM public.collaborator_accounts WHERE user_id=_user_id)) THEN RAISE EXCEPTION 'Invalid account data'; END IF;
 IF _enabled THEN INSERT INTO public.user_roles(user_id,role) VALUES(_user_id,'admin') ON CONFLICT DO NOTHING; ELSE DELETE FROM public.user_roles WHERE user_id=_user_id AND role='admin'; END IF;
 INSERT INTO public.security_events(actor_id,event,target_user_id,result,source) VALUES(auth.uid(),CASE WHEN _enabled THEN 'role_granted' ELSE 'role_revoked' END,_user_id,'success','role_rpc'); END $$;
CREATE OR REPLACE FUNCTION public.admin_access_logs(_page integer DEFAULT 0,_search text DEFAULT '',_event text DEFAULT '',_result text DEFAULT '',_from timestamptz DEFAULT NULL,_to timestamptz DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE output jsonb; BEGIN
 IF NOT public.is_operational_admin() THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
 IF _page NOT BETWEEN 0 AND 100000 OR length(_search)>100 THEN RAISE EXCEPTION 'invalid_filter'; END IF;
 WITH rows AS (SELECT e.id,e.event,e.created_at,e.result,e.source,e.details,coalesce(a.display_name,a.username,'Autor não disponível') actor,coalesce(c.name,t.display_name,t.username,'Alvo não registrado') target,c.matricula FROM public.security_events e LEFT JOIN public.profiles a ON a.id=e.actor_id LEFT JOIN public.profiles t ON t.id=e.target_user_id LEFT JOIN public.collaborators c ON c.id=e.target_collaborator_id), filtered AS (SELECT * FROM rows WHERE (_event='' OR event=_event) AND (_result='' OR result=_result) AND (_from IS NULL OR created_at>=_from) AND (_to IS NULL OR created_at<_to) AND (_search='' OR concat_ws(' ',actor,target,matricula) ILIKE '%'||_search||'%')), paged AS (SELECT * FROM filtered ORDER BY created_at DESC,id DESC LIMIT 25 OFFSET _page*25) SELECT jsonb_build_object('total',(SELECT count(*) FROM filtered),'rows',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.created_at DESC,p.id DESC) FROM paged p),'[]'::jsonb)) INTO output;
 RETURN output; END $$;
REVOKE ALL ON FUNCTION public.admin_access_logs(integer,text,text,text,timestamptz,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_access_logs(integer,text,text,text,timestamptz,timestamptz) TO authenticated;
GRANT SELECT ON public.security_events TO authenticated;
GRANT ALL ON public.security_events TO service_role;