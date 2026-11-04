ALTER TABLE public.security_events
  DROP CONSTRAINT IF EXISTS security_events_event_check;

ALTER TABLE public.security_events
  ADD CONSTRAINT security_events_event_check
  CHECK (
    event IN (
      'role_granted',
      'role_revoked',
      'workspace_saved',
      'collaborator_linked',
      'collaborator_unlinked'
    )
  );
