# QA checks

Plain SQL checks that run against the QA database inside a transaction that is
rolled back:

    begin; \i <migration>; \i <check>.sql; rollback;

Each raises an exception if any check fails. They read existing QA users, so
they are not pgTAP tests and are not run by `supabase test db` (which only runs
the pgTAP files in `supabase/tests/`).
