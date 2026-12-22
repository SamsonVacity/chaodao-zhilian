-- Apply after ledger.sql. The existing unique indexes arbitrate concurrent inserts.
ALTER TABLE resource_events DROP CONSTRAINT IF EXISTS resource_events_state_check;
ALTER TABLE resource_events ADD COLUMN IF NOT EXISTS reference_operation text;
ALTER TABLE resource_events ADD CONSTRAINT resource_events_state_check
  CHECK (state IN ('reserved','settled','released','refunded'));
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
  ELSIF NEW.state = 'refunded' THEN
    IF NEW.units <= 0 OR NEW.delta <> -NEW.units::bigint OR NEW.reference_operation IS NULL OR NOT EXISTS (
      SELECT 1 FROM resource_events source WHERE source.owner_id=NEW.owner_id
        AND source.resource='storage_bytes' AND source.operation_id=NEW.reference_operation
        AND source.state='settled' AND source.units=NEW.units AND EXISTS (
          SELECT 1 FROM resource_events reservation WHERE reservation.owner_id=source.owner_id
            AND reservation.resource=source.resource AND reservation.operation_id=source.operation_id
            AND reservation.state='reserved' AND source.delta=source.units-reservation.units
        ) AND COALESCE((SELECT SUM(prior.units) FROM resource_events prior WHERE prior.owner_id=NEW.owner_id
          AND prior.resource='storage_bytes' AND prior.operation_id=NEW.operation_id AND prior.state='refunded'),0)
          + NEW.units <= source.units
    ) THEN
      RAISE EXCEPTION 'invalid storage refund reference' USING ERRCODE = '23514';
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
