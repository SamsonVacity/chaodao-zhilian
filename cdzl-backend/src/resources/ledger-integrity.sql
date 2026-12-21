-- Apply after ledger.sql. The existing unique indexes arbitrate concurrent inserts.
-- No UPDATE or DELETE is required for settlement: both are new events.
CREATE OR REPLACE FUNCTION resource_check_event() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  held bigint;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'resource events are append-only' USING ERRCODE = '23514';
  END IF;
  IF NEW.state = 'reserved' THEN
    IF NEW.units <= 0 OR NEW.delta <> NEW.units THEN
      RAISE EXCEPTION 'invalid reservation' USING ERRCODE = '23514';
    END IF;
  ELSE
    SELECT units INTO held FROM resource_events
      WHERE owner_id = NEW.owner_id AND resource = NEW.resource
        AND operation_id = NEW.operation_id AND state = 'reserved' AND seq < NEW.seq;
    IF NOT FOUND OR NEW.units > held OR NEW.delta <> NEW.units - held
        OR (NEW.state = 'released' AND NEW.units <> 0) THEN
      RAISE EXCEPTION 'invalid terminal resource event' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER resource_event_integrity
  BEFORE INSERT OR UPDATE OR DELETE ON resource_events
  FOR EACH ROW EXECUTE FUNCTION resource_check_event();
