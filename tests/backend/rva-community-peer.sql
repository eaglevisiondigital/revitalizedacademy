-- Run on the disposable C-2 local platform fixture after the foundation migration.
BEGIN;

INSERT INTO public.rva_community_terms_acceptances (user_id, version)
VALUES ('00000000-0000-0000-0000-000000000004', '2026-11-30'),
       ('00000000-0000-0000-0000-000000000005', '2026-11-30'),
       ('00000000-0000-0000-0000-000000000006', '2026-11-30')
ON CONFLICT DO NOTHING;

SET LOCAL ROLE authenticated;
DO $test$
DECLARE
  client_a constant uuid := '00000000-0000-0000-0000-000000000004';
  client_b constant uuid := '00000000-0000-0000-0000-000000000005';
  family_c constant uuid := '00000000-0000-0000-0000-000000000006';
  family_thread uuid;
  peer_thread uuid;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', client_a::text, true);
  IF public.community_peer_opt_in() IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Expected default-off peer preference for client A';
  END IF;
  family_thread := public.community_open_household();
  IF family_thread IS NULL THEN
    RAISE EXCEPTION 'Expected active client A to open their own family space';
  END IF;
  PERFORM public.community_set_peer_opt_in(true);
  IF EXISTS (SELECT 1 FROM public.community_peer_recipients()) THEN
    RAISE EXCEPTION 'An opted-out client appeared in peer discovery';
  END IF;
  RAISE NOTICE 'ok 1 - peer discovery is default-off and requires matching opt-in';

  PERFORM set_config('request.jwt.claim.sub', client_b::text, true);
  IF public.community_peer_opt_in() IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Expected default-off peer preference for client B';
  END IF;
  PERFORM public.community_set_peer_opt_in(true);
  IF (SELECT array_agg(user_id) FROM public.community_peer_recipients()) IS DISTINCT FROM ARRAY[client_a] THEN
    RAISE EXCEPTION 'Expected only the eligible opted-in client A in client B discovery';
  END IF;
  peer_thread := public.community_open_peer(client_a);
  IF peer_thread IS NULL THEN
    RAISE EXCEPTION 'Expected both opted-in clients to be able to open a private thread';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', client_a::text, true);
  IF public.community_open_peer(client_b) IS DISTINCT FROM peer_thread THEN
    RAISE EXCEPTION 'Expected both peer participants to open the same thread';
  END IF;
  RAISE NOTICE 'ok 2 - bilateral opt-in opens the same private peer thread for both participants';

  PERFORM set_config('request.jwt.claim.sub', family_c::text, true);
  IF public.community_open_household() IS DISTINCT FROM family_thread THEN
    RAISE EXCEPTION 'Expected both active members of one household to open the same family space';
  END IF;
  PERFORM set_config('rva_c4.family_thread', family_thread::text, true);
  PERFORM set_config('rva_c4.peer_thread', peer_thread::text, true);
  RAISE NOTICE 'ok 3 - both members of one household open the same family space';
END
$test$;

-- Seed private message rows using the harness connection so read-policy tests
-- run with just the foundation migration and independently from the C-5 send hook.
RESET ROLE;
INSERT INTO public.rva_community_messages (conversation_id, sender_id, body, request_id)
VALUES (current_setting('rva_c4.family_thread')::uuid, '00000000-0000-0000-0000-000000000004',
        'Local household isolation fixture', '00000000-0000-0000-0000-000000004001'),
       (current_setting('rva_c4.peer_thread')::uuid, '00000000-0000-0000-0000-000000000004',
        'Local peer isolation fixture', '00000000-0000-0000-0000-000000004002');

SET LOCAL ROLE authenticated;
DO $test$
DECLARE
  client_a constant uuid := '00000000-0000-0000-0000-000000000004';
  client_b constant uuid := '00000000-0000-0000-0000-000000000005';
  family_c constant uuid := '00000000-0000-0000-0000-000000000006';
  family_thread constant uuid := current_setting('rva_c4.family_thread')::uuid;
  peer_thread constant uuid := current_setting('rva_c4.peer_thread')::uuid;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', family_c::text, true);
  IF NOT EXISTS (SELECT 1 FROM public.rva_community_conversations WHERE id = family_thread)
     OR NOT EXISTS (SELECT 1 FROM public.rva_community_household_spaces WHERE conversation_id = family_thread)
     OR NOT EXISTS (SELECT 1 FROM public.rva_community_messages WHERE conversation_id = family_thread)
     OR NOT EXISTS (SELECT 1 FROM public.community_list_messages(family_thread, NULL, 50))
     OR NOT EXISTS (SELECT 1 FROM public.community_list_threads() WHERE id = family_thread) THEN
    RAISE EXCEPTION 'Expected the family member to see the household thread and its message';
  END IF;
  IF EXISTS (SELECT 1 FROM public.rva_community_conversations WHERE id = peer_thread)
     OR EXISTS (SELECT 1 FROM public.rva_community_messages WHERE conversation_id = peer_thread)
     OR EXISTS (SELECT 1 FROM public.community_list_threads() WHERE id = peer_thread) THEN
    RAISE EXCEPTION 'A client who is not a peer participant saw its thread or message';
  END IF;
  BEGIN
    PERFORM 1 FROM public.community_list_messages(peer_thread, NULL, 50);
    RAISE EXCEPTION 'Expected peer message history RPC to deny a non-participant';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
  RAISE NOTICE 'ok 4 - a non-participant cannot see a peer thread or its message';

  PERFORM set_config('request.jwt.claim.sub', client_b::text, true);
  IF NOT EXISTS (SELECT 1 FROM public.rva_community_conversations WHERE id = peer_thread)
     OR NOT EXISTS (SELECT 1 FROM public.rva_community_messages WHERE conversation_id = peer_thread)
     OR NOT EXISTS (SELECT 1 FROM public.community_list_messages(peer_thread, NULL, 50))
     OR NOT EXISTS (SELECT 1 FROM public.community_list_threads() WHERE id = peer_thread) THEN
    RAISE EXCEPTION 'Expected the recipient to see the peer thread and its message';
  END IF;
  IF EXISTS (SELECT 1 FROM public.rva_community_conversations WHERE id = family_thread)
     OR EXISTS (SELECT 1 FROM public.rva_community_household_spaces WHERE conversation_id = family_thread)
     OR EXISTS (SELECT 1 FROM public.rva_community_messages WHERE conversation_id = family_thread)
     OR EXISTS (SELECT 1 FROM public.community_list_threads() WHERE id = family_thread)
     OR public.community_open_household() IS NOT DISTINCT FROM family_thread THEN
    RAISE EXCEPTION 'A client from another household reached the private family space';
  END IF;
  BEGIN
    PERFORM 1 FROM public.community_list_messages(family_thread, NULL, 50);
    RAISE EXCEPTION 'Expected family message history RPC to deny a different household';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
  RAISE NOTICE 'ok 5 - a client from another household cannot reach the family space or its message';

  PERFORM set_config('request.jwt.claim.sub', client_a::text, true);
  PERFORM public.community_set_peer_opt_in(false);
  IF EXISTS (SELECT 1 FROM public.rva_community_conversations WHERE id = peer_thread)
     OR EXISTS (SELECT 1 FROM public.rva_community_messages WHERE conversation_id = peer_thread) THEN
    RAISE EXCEPTION 'Opt-out must hide prior peer history for the opting-out client';
  END IF;
  PERFORM set_config('request.jwt.claim.sub', client_b::text, true);
  IF EXISTS (SELECT 1 FROM public.rva_community_conversations WHERE id = peer_thread)
     OR EXISTS (SELECT 1 FROM public.rva_community_messages WHERE conversation_id = peer_thread)
     OR EXISTS (SELECT 1 FROM public.community_peer_recipients() WHERE user_id = client_a) THEN
    RAISE EXCEPTION 'Opt-out must hide peer history and discovery for the other participant too';
  END IF;
  RAISE NOTICE 'ok 6 - opt-out hides peer history and discovery in both directions';
END
$test$;

RESET ROLE;
DELETE FROM public.rva_community_terms_acceptances
WHERE user_id = '00000000-0000-0000-0000-000000000005' AND version = '2026-11-30';

SET LOCAL ROLE authenticated;
DO $test$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000005', true);
  IF public.community_peer_opt_in() IS DISTINCT FROM true
     OR EXISTS (SELECT 1 FROM public.community_peer_recipients()) THEN
    RAISE EXCEPTION 'Expected to keep access to the peer preference and lose discovery after terms lapse';
  END IF;
  PERFORM public.community_set_peer_opt_in(false);
  IF public.community_peer_opt_in() IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Expected opt-out to work without the current terms';
  END IF;
  RAISE NOTICE 'ok 7 - current terms gate discovery while opt-out remains available';
END
$test$;

ROLLBACK;
